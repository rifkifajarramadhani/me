# Performance baseline

Measured 2026-12-06 at commit `d6b9aba` with k6 2.4.0 on the perf stack
(`perf/compose.yml`). The whole stack was pinned to 2 logical CPUs (one
i7-12700 P-core, both hyperthreads) and k6 ran on other cores. The blog had
30 seeded posts (~1,340 words each) unless noted. Rerun the same commands
after each improvement and compare.

## Summary

- **CPU and memory are not the limit at realistic traffic.** A spike of
  20 visits/s (about a Hacker News front page) used 15 % of the two vCPUs, and
  no container passed 130 MiB.
- **Bandwidth is the limit.** One first visit downloads 3.83 MiB in 19
  requests, mostly unoptimized PNG screenshots. 20 visits/s needs about
  390 Mbit/s of uplink.
- **The blog index is O(posts) on every request.** It saturates at ~310 req/s
  with 30 posts and ~45 req/s with 200. The single-threaded CMS is the
  bottleneck.
- **nginx gzips every response on the fly.** That costs about one core per
  1,000 HTML req/s, against ~5 % of a core without compression.
- **The contributions endpoint answers 503.** This is a correctness bug, not
  load: GitHub's `totalContributions` (3,239) no longer equals the sum of the
  daily counts (3,222), and `summarizeCalendar` rejects the mismatch.

## Capacity per route

Saturation is where throughput stops tracking the arrival rate. The SLO column
is the highest tested rate that met the tier's p95 target. VPS vCPUs are
usually slower than this desktop, so expect about half.

| Route                       | Saturates at     | Meets SLO up to | p95 at SLO rate | Limited by                 |
| --------------------------- | ---------------- | --------------- | --------------- | -------------------------- |
| `/` HTML only               | ~1,435 req/s     | 1,000 req/s     | 5.6 ms          | nginx gzip CPU             |
| Full first visit (19 reqs)  | 100–200 visits/s | 100 visits/s    | 3.0 ms          | CPU locally; uplink on VPS |
| `/blog/` (30 posts)         | ~310 req/s       | 200 req/s       | 8.9 ms          | CMS CPU (1 core)           |
| `/blog/` (200 posts)        | ~45 req/s        | 25 req/s        | 28.7 ms         | CMS CPU (1 core)           |
| `/blog/<slug>/`             | ~1,830 req/s     | 1,600 req/s     | 8.8 ms          | All CPU in use             |
| `/api/github/contributions` | n/a (always 503) | n/a             | n/a             | Validation bug             |

Mixed load, `RATE=20 DURATION=3m` (60 % home visits, 30 % posts, 10 % index):

| Tier   | req/s (all tiers) | p50    | p95    | p99     | Errors |
| ------ | ----------------- | ------ | ------ | ------- | ------ |
| static | 236               | 0.8 ms | 2.9 ms | 4.3 ms  | 0 %    |
| blog   |                   | 2.3 ms | 8.7 ms | 10.3 ms | 0 %    |
| api    |                   | 0.2 ms | 1.1 ms | 2.3 ms  | 100 %  |

Output: 46 MiB/s (~390 Mbit/s). Stack CPU: 15 % average, 20 % peak, of 200 %.

### Uplink-bound visit rate

At 3.83 MiB per first visit:

| Uplink     | First visits/s |
| ---------- | -------------- |
| 100 Mbit/s | ~3             |
| 300 Mbit/s | ~9             |
| 1 Gbit/s   | ~31            |

### Where blog index time goes

Measured in the CMS container with 200 posts, per request:

| Step                                          | Time    |
| --------------------------------------------- | ------- |
| `SELECT *`, including content JSON and HTML   | 5.45 ms |
| `JSON.parse` of every post's content          | 3.04 ms |
| ProseMirror rebuild and excerpt for each post | 9.11 ms |
| `SELECT` of summary columns only              | 0.76 ms |

## Improvement plan

In priority order. Each step names how to verify it.

1. **Fix the contributions validation.** Stop requiring
   `totalContributions` to equal the sum of daily counts. Report the
   calendar's own total, or the summed total, and keep the shape checks.
   Separately, retry generic refresh failures after minutes, not the hour used
   for rate limits. Verify: `bun run perf smoke` passes.
2. **Shrink the screenshots.** Serve the project images through
   `astro:assets` `<Picture>` as AVIF/WebP, sized for their slot, with
   `srcset`. The target is under 400 KiB per first visit, about 10× fewer bytes
   and 10× more visits per uplink. Verify: `capacity home-visit` MiB/s per
   visit.
3. **Cache hashed assets forever.** Send
   `Cache-Control: public, max-age=31536000, immutable` for `/_astro/` in
   `web/docker/nginx/me.conf`, and a day for other images. Returning visitors
   then send one request instead of 19.
4. **Precompress at build time.** Write `.gz` files next to the built text
   assets and turn on `gzip_static on` in nginx, keeping `gzip on` as a
   fallback. This removes the per-request compression cost. Verify:
   `capacity home` should reach the CPU limit at several times today's rate.
5. **Make the blog index O(1) per post.** Derive the excerpt once, when a post
   is saved (`renderPostContent` already returns the text). Store it, and have
   `PostsRepository.public()` select only summary columns. The measured cost
   drops from ~18 ms to under 1 ms at 200 posts. Verify:
   `capacity blog-index` after reseeding with `SEED_POSTS=200`.
6. **Compress blog responses.** Astro sends blog HTML uncompressed in
   production too: the index is 39 KB with 30 posts and 192 KB with 200. Add
   Traefik's `compress` middleware to the `me-blog` router.
7. **Paginate the blog index** when it passes about 50 posts. Not needed yet.

Not recommended at this scale: an API response cache, Redis, more CMS
replicas, or a CDN purely for capacity. Steps 2–5 address the bottlenecks
measured here at a fraction of that cost. Reconsider a CDN if real traffic
approaches the uplink numbers above.

# Performance tests

k6 scenarios for the public site, run against a local stack that matches the
production VPS (2 vCPU, 4 GB).

## Requirements

- Docker with Compose
- [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) 2.x, `jq`, and
  `taskset` (util-linux)
- `GITHUB_CONTRIBUTIONS_TOKEN` in `.env`, so the contributions endpoint serves
  real data instead of a 503

## Stack

`perf/compose.yml` builds the production image targets (`static`, `server`, and
the CMS `production`). It pins every container to the same two logical CPUs
(`PERF_CPUSET`, default `0,1`), so nginx, the blog server, and the CMS compete
for CPU as they do on the VPS. An nginx `edge` container copies the Traefik
routers from `docker-compose.yml` and serves everything on one origin,
`http://127.0.0.1:8080`. It has no TLS and no rate limit, so the tests measure
the origin itself.

```sh
bun run perf:up     # build, start, seed 30 published posts
bun run perf:down   # stop and delete the perf volume
```

Reseed with a different blog size:

```sh
docker compose -f perf/compose.yml exec -e SEED_POSTS=200 api bun perf-seed.ts
```

## Scenarios

| Scenario   | What it answers                                        | Command                                    |
| ---------- | ------------------------------------------------------ | ------------------------------------------ |
| `smoke`    | Do all public routes work and meet the SLOs at 1 VU?   | `bun run perf smoke`                       |
| `load`     | Does a traffic spike of `RATE` visits/s meet the SLOs? | `RATE=20 DURATION=3m bun run perf load`    |
| `capacity` | Where does one route saturate? Steps through rates.    | `bun run perf capacity blog-index [rate…]` |

Capacity targets: `home` (HTML only), `home-visit` (HTML, every asset and
screenshot, and the calendar), `blog-index`, `blog-post`, and `contributions`.
The ladder stops at the first step that misses its SLO.

A **home visit** is a first-time visitor who scrolls the whole page: the HTML,
CSS, JS, icons, lazy project screenshots, and the contributions call. Traffic
is an open model (`constant-arrival-rate`): visitors keep arriving when the
server slows down, as real ones do.

SLOs live in `perf/lib/config.js`:

| Tier     | Routes                      | p95    | p99    | Errors  |
| -------- | --------------------------- | ------ | ------ | ------- |
| `static` | nginx pages and assets      | 100 ms | 250 ms | < 0.1 % |
| `blog`   | `/blog/`, `/blog/<slug>/`   | 400 ms | 800 ms | < 0.5 % |
| `api`    | `/api/github/contributions` | 150 ms | 300 ms | < 0.5 % |

## Results

Each run writes `perf/results/<time>-<name>/` (ignored by git), with
`summary.json`, the k6 log, and `stats.csv`, which holds per-container CPU and
memory sampled during the run. CPU is per core, so 200 % means both vCPUs are
busy. k6 runs on `K6_CPUSET` (default `4-15`) so it does not steal CPU from
the stack.

Baseline numbers and the improvement plan are in [BASELINE.md](BASELINE.md).

## Caveats

- Desktop cores are faster than most VPS vCPUs. Treat local throughput as an
  upper bound and expect roughly half of it on the VPS.
- Loopback has no bandwidth limit. On the VPS, bytes per visit times visits per
  second must fit the uplink; `MiB/s` in the output is what to compare.
- TLS termination and Traefik are not in the path. They add CPU per request on
  the VPS.

## Against a deployed site

`BASE_URL` points the scenarios anywhere, and `SLUGS` names real posts. Never
load-test production unannounced. The per-IP Traefik limit (100 req/s,
burst 200) answers 429 beyond that rate, and the VPS has other tenants. Use
`smoke`, or `load` at a low `RATE`:

```sh
BASE_URL=https://rifkiramadhani.my.id SLUGS=my-post bun run perf smoke
```

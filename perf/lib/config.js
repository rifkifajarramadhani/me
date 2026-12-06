// Shared settings for every k6 scenario. Override with `k6 run -e NAME=value`.
export const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:8080').replace(
  /\/$/,
  '',
)

// Slugs the blog post requests pick from. Defaults match perf/seed.ts.
export const SLUGS = __ENV.SLUGS
  ? __ENV.SLUGS.split(',')
  : Array.from(
      { length: Number(__ENV.POST_COUNT || 30) },
      (_, i) => `perf-post-${String(i + 1).padStart(3, '0')}`,
    )

// Service level objectives per tier. Static files come straight from nginx,
// blog pages render on demand, and the API serves an in-memory snapshot.
export const SLO = {
  static: { p95: 100, p99: 250, errors: 0.001 },
  blog: { p95: 400, p99: 800, errors: 0.005 },
  api: { p95: 150, p99: 300, errors: 0.005 },
}

export function sloThresholds(tiers = Object.keys(SLO)) {
  const thresholds = {}
  for (const tier of tiers) {
    const { p95, p99, errors } = SLO[tier]
    thresholds[`http_req_duration{tier:${tier}}`] = [
      `p(95)<${p95}`,
      `p(99)<${p99}`,
    ]
    thresholds[`http_req_failed{tier:${tier}}`] = [`rate<${errors}`]
  }
  return thresholds
}

export const SUMMARY_TREND_STATS = [
  'avg',
  'med',
  'p(90)',
  'p(95)',
  'p(99)',
  'max',
]

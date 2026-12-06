// One route at one constant arrival rate. perf/run.sh steps RATE up a ladder
// to find each tier's saturation point.
//
//   TARGET    home | home-visit | blog-index | blog-post | contributions
//   RATE      iterations per second (default 50)
//   DURATION  per step (default 30s)
import { SLO } from '../lib/config.js'
import {
  blogIndex,
  blogPost,
  contributions,
  discoverHomeAssets,
  homePage,
  homeVisit,
} from '../lib/routes.js'

const TARGETS = {
  home: { tier: 'static', run: () => homePage() },
  'home-visit': { tier: 'static', run: ({ assets }) => homeVisit(assets) },
  'blog-index': { tier: 'blog', run: () => blogIndex() },
  'blog-post': { tier: 'blog', run: () => blogPost() },
  contributions: { tier: 'api', run: () => contributions() },
}

const TARGET = __ENV.TARGET || 'blog-index'
const target = TARGETS[TARGET]
if (!target) throw new Error(`Unknown TARGET ${TARGET}`)
const RATE = Number(__ENV.RATE || 50)

export const options = {
  discardResponseBodies: true,
  scenarios: {
    [TARGET]: {
      executor: 'constant-arrival-rate',
      rate: RATE,
      timeUnit: '1s',
      duration: __ENV.DURATION || '30s',
      preAllocatedVUs: Math.max(10, RATE),
      // Caps in-flight requests so an overloaded server shows up as dropped
      // iterations and latency, not as unbounded client concurrency.
      maxVUs: Math.max(50, RATE * 4),
    },
  },
  thresholds: {
    // Fail the step when it misses the tier's SLO; the ladder stops one step later.
    [`http_req_duration{tier:${target.tier}}`]: [
      `p(95)<${SLO[target.tier].p95}`,
      // Stop wasting time once the server is clearly past saturation.
      { threshold: 'p(95)<3000', abortOnFail: true, delayAbortEval: '10s' },
    ],
    [`http_req_failed{tier:${target.tier}}`]: [
      `rate<${SLO[target.tier].errors}`,
    ],
    dropped_iterations: ['count<1'],
  },
}

export function setup() {
  return TARGET === 'home-visit' ? { assets: discoverHomeAssets() } : {}
}

export default (data) => target.run(data)

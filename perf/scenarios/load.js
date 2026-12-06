// Mixed traffic at an open arrival rate (new visitors arrive whether or not
// the server keeps up), sized for a front-page-of-Hacker-News spike.
//
//   RATE      visits per second across all journeys (default 20)
//   DURATION  how long to hold it (default 3m)
import { sloThresholds } from '../lib/config.js'
import {
  blogIndex,
  blogPost,
  discoverHomeAssets,
  homeVisit,
} from '../lib/routes.js'

const RATE = Number(__ENV.RATE || 20)
const DURATION = __ENV.DURATION || '3m'

// Share of visits per journey. Most traffic lands on the home page.
const MIX = { home: 0.6, blogPost: 0.3, blogIndex: 0.1 }

function journey(exec, share) {
  const rate = Math.max(1, Math.round(RATE * share))
  return {
    executor: 'constant-arrival-rate',
    exec,
    rate,
    timeUnit: '1s',
    duration: DURATION,
    preAllocatedVUs: Math.max(5, rate * 2),
    maxVUs: Math.max(50, rate * 20),
  }
}

export const options = {
  discardResponseBodies: true,
  scenarios: {
    home: journey('home', MIX.home),
    blog_post: journey('post', MIX.blogPost),
    blog_index: journey('index', MIX.blogIndex),
  },
  thresholds: sloThresholds(),
}

export function setup() {
  return { assets: discoverHomeAssets() }
}

export const home = ({ assets }) => homeVisit(assets)
export const post = () => blogPost()
export const index = () => blogIndex()

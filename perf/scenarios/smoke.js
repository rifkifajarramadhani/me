// One visitor walks every public route once per iteration for 30 seconds.
// Proves the stack and scripts work before any load is applied.
import { sleep } from 'k6'
import { sloThresholds } from '../lib/config.js'
import {
  blogIndex,
  blogPost,
  discoverHomeAssets,
  homeVisit,
} from '../lib/routes.js'

export const options = {
  vus: 1,
  duration: __ENV.DURATION || '30s',
  thresholds: {
    ...sloThresholds(),
    checks: ['rate==1'],
  },
}

export const setup = () => ({ assets: discoverHomeAssets() })

export default function ({ assets }) {
  homeVisit(assets)
  blogIndex()
  blogPost()
  sleep(1)
}

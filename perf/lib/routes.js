import http from 'k6/http'
import { check } from 'k6'
import { BASE_URL, SLUGS } from './config.js'

// Browsers always negotiate compression; k6 does not unless asked.
const HEADERS = { 'Accept-Encoding': 'gzip, deflate, br' }
const ASSET =
  /(?:href|src)="(\/(?:_astro\/[^"]+|[^"]+\.(?:png|svg|ico|webp|avif)))"/g

function get(path, name, tier) {
  return http.get(`${BASE_URL}${path}`, {
    headers: HEADERS,
    tags: { name, tier },
  })
}

const ok = (name) => ({ [`${name} is 200`]: (r) => r.status === 200 })

/**
 * Same-origin files the home page references: CSS, JS, icons, and the lazy
 * project screenshots a visitor loads by scrolling. Call from `setup()`.
 */
export function discoverHomeAssets() {
  // Scenarios discard bodies by default; this one request needs it.
  const html =
    http.get(`${BASE_URL}/`, { headers: HEADERS, responseType: 'text' }).body ||
    ''
  const paths = new Set()
  for (const [, path] of html.matchAll(ASSET)) paths.add(path)
  if (paths.size === 0) throw new Error(`No assets found on ${BASE_URL}/`)
  return [...paths]
}

/** A first-time visitor: page, every asset (cold cache), then the calendar. */
export function homeVisit(assets) {
  check(get('/', 'home', 'static'), ok('home'))
  const responses = http.batch(
    assets.map((path) => [
      'GET',
      `${BASE_URL}${path}`,
      null,
      { headers: HEADERS, tags: { name: 'asset', tier: 'static' } },
    ]),
  )
  check(responses, {
    'assets are 200': (all) => all.every((r) => r.status === 200),
  })
  contributions()
}

export function contributions() {
  return check(
    get('/api/github/contributions', 'contributions', 'api'),
    ok('contributions'),
  )
}

export function blogIndex() {
  return check(get('/blog/', 'blog-index', 'blog'), ok('blog index'))
}

export function blogPost() {
  const slug = SLUGS[Math.floor(Math.random() * SLUGS.length)]
  return check(get(`/blog/${slug}/`, 'blog-post', 'blog'), ok('blog post'))
}

/** The home page alone, to isolate nginx from the asset fan-out. */
export function homePage() {
  return check(get('/', 'home', 'static'), ok('home'))
}

import { DEFAULT_SITE_THEME, SITE_THEMES } from '../themes'

type Fetch = (input: string, init?: RequestInit) => Promise<Response>

/** nginx keeps its copy for as long, see web/docker/nginx/me.conf. */
const CACHE_TIME = 5_000
const TIMEOUT = 1_000

/** Where a theme's own copy of the site lives, whichever theme is live. */
export function themePath(id: string, path = '/') {
  return `/themes/${id}${path}`
}

/**
 * The address a page is published at, without the `/themes/<id>` prefix that
 * serving or previewing a theme adds. Themes use it instead of
 * `Astro.url.pathname` for canonical links and navigation state.
 */
export function publishedPathname(pathname: string) {
  return pathname.replace(/^\/themes\/[^/]+(?=\/|$)/, '') || '/'
}

/**
 * Reads the live theme from the CMS, at most once per `CACHE_TIME`. While the
 * CMS is unreachable the last known theme stays, so an outage never changes
 * the design.
 */
export function createLiveSiteTheme(
  themes: readonly string[] = SITE_THEMES.map(({ id }) => id),
  fetchImpl: Fetch = fetch,
) {
  let live = DEFAULT_SITE_THEME
  let expires = 0

  return async function liveSiteTheme() {
    if (Date.now() < expires) return live
    try {
      const base = process.env.CMS_API_TARGET ?? 'http://127.0.0.1:3000'
      const response = await fetchImpl(new URL('/api/site-theme', base).href, {
        signal: AbortSignal.timeout(TIMEOUT),
      })
      if (!response.ok) throw new Error(`CMS answered ${response.status}.`)
      const { theme } = (await response.json()) as { theme: string | null }
      live = theme && themes.includes(theme) ? theme : DEFAULT_SITE_THEME
    } catch {
      // Keep the last known theme.
    }
    expires = Date.now() + CACHE_TIME
    return live
  }
}

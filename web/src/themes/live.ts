import type { APIRoute } from 'astro'
import { createLiveSiteTheme, themePath } from '@/lib/site-theme'

const liveSiteTheme = createLiveSiteTheme()

/**
 * Answers a public address with the live theme's page. It rewrites to a
 * separate route per theme because Astro bundles CSS by route: importing two
 * themes into one page would load both stylesheets.
 */
export const GET: APIRoute = async ({ rewrite, url }) =>
  rewrite(themePath(await liveSiteTheme(), url.pathname))

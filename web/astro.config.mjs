import { defineConfig } from 'astro/config'
import tailwindcss from '@tailwindcss/vite'
import sitemap from '@astrojs/sitemap'
import node from '@astrojs/node'
import { createSitePublishing } from './src/lib/site-publishing'
import { themePath } from './src/lib/site-theme'
import { DEFAULT_SITE_THEME, SITE_THEMES } from './src/themes'

const publishing = createSitePublishing()

const adminRoutes = [
  { pattern: '/admin', entrypoint: './src/admin/Admin.astro' },
  { pattern: '/admin/login', entrypoint: './src/admin/Login.astro' },
  { pattern: '/admin/posts', entrypoint: './src/admin/posts/Posts.astro' },
  {
    pattern: '/admin/posts/edit',
    entrypoint: './src/admin/posts/Editor.astro',
  },
  {
    pattern: '/admin/appearance',
    entrypoint: './src/admin/appearance/Appearance.astro',
  },
]

// The admin CSP allows only same-origin script files, so Astro must never
// inline an admin page's script. Other scripts keep Vite's default limit.
const adminScript = new RegExp(
  `^_astro/(?:${adminRoutes
    .map(({ entrypoint }) => entrypoint.match(/(\w+)\.astro$/)[1])
    .join('|')})\\.astro_astro_type_script_`,
)
const assetsInlineLimit = (path) => (adminScript.test(path) ? false : undefined)

const cms = {
  name: 'cms-admin',
  hooks: {
    'astro:config:setup': ({ command, injectRoute, updateConfig }) => {
      // Astro checks trailing slashes before Vite can proxy the API paths.
      if (command === 'dev') updateConfig({ trailingSlash: 'ignore' })

      adminRoutes.forEach((route) => injectRoute(route))
    },
  },
}

const themePage = (id, page) => `./src/themes/${id}/${page}.astro`

const siteThemes = {
  name: 'site-themes',
  hooks: {
    'astro:config:setup': ({ command, injectRoute }) => {
      const live = './src/themes/live.ts'
      const dev = command === 'dev'

      // Static hosts serve one file per address, so these hold the default
      // theme. In production nginx swaps in the live theme's copy.
      injectRoute({
        pattern: '/404',
        entrypoint: themePage(DEFAULT_SITE_THEME, 'NotFound'),
      })
      injectRoute(
        dev && publishing.hasBlog
          ? { pattern: '/', entrypoint: live, prerender: false }
          : { pattern: '/', entrypoint: themePage(DEFAULT_SITE_THEME, 'Home') },
      )
      // Switching themes needs the CMS, which only the apex site has.
      if (!publishing.hasBlog) return

      for (const { id } of SITE_THEMES) {
        // Astro cannot rewrite an on-demand address to a prerendered page, so
        // the dev server renders the home page on demand too.
        injectRoute({
          pattern: themePath(id),
          entrypoint: themePage(id, 'Home'),
          prerender: !dev,
        })
        injectRoute({
          pattern: themePath(id, '/404'),
          entrypoint: themePage(id, 'NotFound'),
        })
        injectRoute({
          pattern: themePath(id, '/blog'),
          entrypoint: themePage(id, 'BlogIndex'),
          prerender: false,
        })
        injectRoute({
          pattern: themePath(id, '/blog/[slug]'),
          entrypoint: themePage(id, 'BlogPost'),
          prerender: false,
        })
      }
      // Published posts render on demand so publishing needs no rebuild.
      injectRoute({ pattern: '/blog', entrypoint: live, prerender: false })
      injectRoute({ pattern: '/blog/[slug]', entrypoint: live, prerender: false })
    },
  },
}

export default defineConfig({
  ...publishing.astro,
  // Astro 7 defaults to JSX whitespace rules, which drop the spaces our
  // inline markup relies on; keep the lossless HTML-aware compression.
  compressHTML: true,
  // Everything stays prerendered; the adapter serves only the /blog routes.
  adapter: publishing.hasBlog ? node({ mode: 'standalone' }) : undefined,
  integrations: [
    sitemap(publishing.sitemap),
    siteThemes,
    ...(publishing.hasBlog ? [cms] : []),
  ],
  vite: {
    plugins: [tailwindcss()],
    build: { assetsInlineLimit },
    server: {
      proxy:
        publishing.profile === 'apex'
          ? {
              '^/admin/(?:auth/github(?:/callback)?|session|logout)(?:\\?|$)':
                process.env.CMS_API_TARGET ?? 'http://127.0.0.1:3000',
              '^/admin/api/': process.env.CMS_API_TARGET ?? 'http://127.0.0.1:3000',
              '^/api/github/contributions(?:\\?|$)':
                process.env.CMS_API_TARGET ?? 'http://127.0.0.1:3000',
            }
          : undefined,
    },
  },
})

import { afterEach, describe, expect, setSystemTime, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SITE_THEME, SITE_THEMES } from '../themes'
import { createLiveSiteTheme, publishedPathname, themePath } from './site-theme'

afterEach(() => setSystemTime())

test('every registered theme has a valid id and all of its pages', () => {
  const ids = SITE_THEMES.map(({ id }) => id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(ids).toContain(DEFAULT_SITE_THEME)
  for (const id of ids) {
    // The CMS accepts the same pattern, see site-theme.controller.ts.
    expect(id).toMatch(/^(?=.{1,40}$)[a-z0-9]+(?:-[a-z0-9]+)*$/)
    for (const page of ['Home', 'NotFound', 'BlogIndex', 'BlogPost']) {
      const file = join(import.meta.dir, '../themes', id, `${page}.astro`)
      expect(existsSync(file)).toBe(true)
    }
  }
})

test('maps theme paths back to published addresses', () => {
  for (const path of ['/', '/404/', '/blog/', '/blog/hello/']) {
    expect(publishedPathname(themePath('terminal', path))).toBe(path)
    expect(publishedPathname(path)).toBe(path)
  }
  expect(publishedPathname('/themes/terminal')).toBe('/')
  expect(publishedPathname('/me/')).toBe('/me/')
})

describe('live theme', () => {
  const themes = [DEFAULT_SITE_THEME, 'redesign']
  function setup() {
    let answer = (): Response => Response.json({ theme: 'redesign' })
    let calls = 0
    const live = createLiveSiteTheme(themes, async () => {
      calls++
      return answer()
    })
    const start = Date.now()
    setSystemTime(start)
    return {
      live,
      calls: () => calls,
      answerWith: (next: () => Response) => (answer = next),
      after: (ms: number) => setSystemTime(start + ms),
    }
  }

  test('caches the CMS answer briefly, then follows a switch', async () => {
    const { live, calls, answerWith, after } = setup()
    expect(await live()).toBe('redesign')
    answerWith(() => Response.json({ theme: DEFAULT_SITE_THEME }))
    expect(await live()).toBe('redesign')
    expect(calls()).toBe(1)
    after(5_000)
    expect(await live()).toBe(DEFAULT_SITE_THEME)
  })

  test('keeps the last known theme while the CMS is down', async () => {
    const { live, answerWith, after } = setup()
    await live()
    after(5_000)
    answerWith(() => new Response(null, { status: 503 }))
    expect(await live()).toBe('redesign')
    after(10_000)
    answerWith(() => {
      throw new TypeError('fetch failed')
    })
    expect(await live()).toBe('redesign')
  })

  test('uses the default for an unset or unknown theme', async () => {
    const { live, answerWith, after } = setup()
    answerWith(() => Response.json({ theme: null }))
    expect(await live()).toBe(DEFAULT_SITE_THEME)
    after(5_000)
    answerWith(() => Response.json({ theme: 'removed' }))
    expect(await live()).toBe(DEFAULT_SITE_THEME)
  })
})

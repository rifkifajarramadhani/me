const assert = require('node:assert/strict')
const { after, before, test } = require('node:test')
const { origin, startCms } = require('./owner-session.cjs')

let cms

before(async () => {
  cms = await startCms()
})

after(async () => {
  await cms?.app.close()
})

test('the owner switches the live theme and back', async (t) => {
  const cookie = await cms.signIn(t)
  const put = (json) =>
    cms.request('/admin/api/site-theme', {
      cookie,
      method: 'PUT',
      json,
      refererOrigin: origin,
    })

  const unset = await cms.request('/api/site-theme')
  assert.equal(unset.status, 200)
  assert.equal(unset.headers.get('x-site-theme'), null)
  assert.deepEqual(await unset.json(), { theme: null })

  for (const theme of ['redesign-2027', 'terminal']) {
    const saved = await put({ theme })
    assert.equal(saved.status, 200)
    const body = await saved.json()
    assert.equal(body.theme, theme)
    assert.ok(Date.parse(body.updatedAt))

    const live = await cms.request('/api/site-theme')
    assert.equal(live.headers.get('x-site-theme'), theme)
    assert.equal(live.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await live.json(), { theme })
    const read = await cms.request('/admin/api/site-theme', { cookie })
    assert.deepEqual(await read.json(), body)
  }

  // nginx puts the value in a file path.
  for (const theme of ['../admin', 'a/b', 'A', 'a b', '', 7, 'x'.repeat(41)]) {
    assert.equal((await put({ theme })).status, 400, String(theme))
  }
  assert.equal((await put([])).status, 400)
  const kept = await (await cms.request('/api/site-theme')).json()
  assert.deepEqual(kept, { theme: 'terminal' })
})

test('only the owner may change the theme, from the site itself', async (t) => {
  const write = (options) =>
    cms.request('/admin/api/site-theme', {
      method: 'PUT',
      json: { theme: 'terminal' },
      ...options,
    })
  assert.equal((await write({ refererOrigin: origin })).status, 401)
  assert.equal((await cms.request('/admin/api/site-theme')).status, 401)

  const cookie = await cms.signIn(t)
  const refererOrigin = 'https://other.example.test'
  assert.equal((await write({ cookie, refererOrigin })).status, 403)
})

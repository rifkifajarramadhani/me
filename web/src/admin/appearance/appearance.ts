import { adminFetch, byId, mountAdminShell } from '../admin-shell'

const endpoint = '/admin/api/site-theme'
const loading = byId('theme-loading')
const error = byId('theme-error')
const retry = byId<HTMLButtonElement>('theme-retry')
const results = byId('theme-results')
const missing = byId('theme-missing')
const status = byId('theme-status')
const saveError = byId('theme-save-error')

const rows = [
  ...document.querySelectorAll<HTMLElement>('[data-theme-id]'),
].map((element) => ({
  element,
  id: element.dataset.themeId!,
  name: element.dataset.themeName!,
  heading: element.querySelector('h2')!,
  live: element.querySelector<HTMLElement>('.theme-live')!,
  activate: element.querySelector<HTMLButtonElement>('.theme-activate')!,
}))

let saving = false

function show(panel: HTMLElement) {
  for (const element of [loading, error, results]) {
    element.hidden = element !== panel
  }
}

/** Marks what visitors actually see, which is the default for an unknown id. */
function render(saved: string | null) {
  const known = rows.some(({ id }) => id === saved)
  const live = known ? saved : results.dataset.defaultTheme
  for (const row of rows) {
    const isLive = row.id === live
    row.element.toggleAttribute('data-live', isLive)
    row.live.hidden = !isLive
    row.activate.hidden = isLive
  }
  missing.hidden = saved === null || known
  byId('theme-missing-id').textContent = saved
}

async function readTheme(response: Response) {
  if (!response.ok) throw new Error('Theme request failed')
  return ((await response.json()) as { theme: string | null }).theme
}

async function load() {
  const restoreFocus = document.activeElement === retry
  status.textContent = ''
  saveError.hidden = true
  show(loading)
  try {
    render(await readTheme(await adminFetch(endpoint)))
    show(results)
    if (restoreFocus) rows[0].heading.focus()
  } catch {
    show(error)
    if (restoreFocus) retry.focus()
  }
}

async function activate({ id, name, heading, activate: button }: (typeof rows)[number]) {
  // aria-disabled rather than disabled: the button keeps keyboard focus.
  if (saving) return
  saving = true
  saveError.hidden = true
  status.textContent = ''
  button.textContent = 'Switching…'
  for (const row of rows) row.activate.setAttribute('aria-disabled', 'true')
  try {
    const response = await adminFetch(endpoint, {
      method: 'PUT',
      body: JSON.stringify({ theme: id }),
    })
    render(await readTheme(response))
    status.textContent = `${name} is live. Visitors get it on their next page load; blog pages can take a minute.`
    heading.focus()
  } catch {
    saveError.textContent = `Could not confirm the switch to ${name}. Check your connection and try again.`
    saveError.hidden = false
  } finally {
    saving = false
    button.textContent = 'Make live'
    for (const row of rows) row.activate.removeAttribute('aria-disabled')
  }
}

for (const row of rows) {
  row.activate.addEventListener('click', () => activate(row))
}
retry.addEventListener('click', load)

mountAdminShell({ onReady: load })

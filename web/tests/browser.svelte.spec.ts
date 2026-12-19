import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { mount, unmount, createRawSnippet, tick } from 'svelte'
import { createSessionState } from '../../src/flight/session-state.ts'
import { positions } from '../../src/world/ephemeris.ts'
import { layout } from '../src/lib/system-map'
import { starNames, suggestStar } from '../src/lib/star-names'
import Admin from '../src/routes/admin/+page.svelte'
import Picker from '../src/routes/systems/+page.svelte'
import Landing from '../src/routes/+page.svelte'
import Layout from '../src/routes/+layout.svelte'
import { select, create, rename, setTheme, friendList, manageFriend } from '../../src/hosted/api.ts'

const mock = vi.hoisted(() => ({
  query: vi.fn(),
  mutation: vi.fn(),
  action: vi.fn(),
  disconnect: vi.fn(),
  connection: vi.fn(),
  auth: vi.fn(),
  setup: vi.fn(),
  report: vi.fn(),
}))
vi.mock('../../src/hosted/browser-reports.ts', () => ({ report: mock.report }))
vi.mock('convex-svelte', () => ({
  useQuery: mock.query,
  useConvexClient: () => ({
    onUpdate: () => () => {},
    query: async () => 'Ari',
    connectionState: () => ({ isWebSocketConnected: true }),
    subscribeToConnectionState: mock.connection,
    mutation: mock.mutation,
    action: mock.action,
  }),
  setupConvex: vi.fn(),
  useAuth: mock.auth,
  setupAuth: mock.setup,
}))
const system = { id: '1', name: 'Ares', mode: 'career', selected: true, systemTime: 1 }
const pilot = { id: 'jo', displayName: 'Jo', role: 'admin', theme: 'cobalt' }
let instance: ReturnType<typeof mount>
beforeEach(() => {
  vi.resetAllMocks()
  mock.connection.mockReturnValue(mock.disconnect)
  mock.auth.mockReturnValue({ isLoading: false, isAuthenticated: true })
  mock.query.mockReturnValue({ data: { pilot: 'Jo', systems: [] } })
})
afterEach(async () => {
  await unmount(instance)
  sessionStorage.removeItem('apogee-ready')
  vi.unstubAllGlobals()
})

test('the name hint picks an unused star once per form, even when the catalog changes', async () => {
  const systems = $state(
    starNames.slice(1).map((star) => ({
      ...system,
      id: star,
      selected: false,
      name: ' ' + star.toUpperCase() + ' ',
    })),
  )
  mock.query.mockReturnValue({ data: { systems } })
  instance = mount(Picker, { target: document.body })
  const open = page.getByRole('button', { name: 'New solar system' })
  const field = page.getByLabelText('Solar system name')
  await open.click()
  await expect.element(field).toHaveValue('')
  await expect.element(field).toHaveAttribute('placeholder', 'e.g. ' + starNames[0])
  systems[0] = { ...systems[0], name: starNames[0] }
  await page.getByLabelText('Sandbox').click()
  await expect.element(field).toHaveAttribute('placeholder', 'e.g. ' + starNames[0])
  await page.getByRole('button', { name: 'Solar systems', exact: true }).click()
  await open.click()
  await expect.element(field).toHaveAttribute('placeholder', 'e.g. ' + starNames[1])
})

test('all star names are eligible again when every suggestion is in use', () => {
  const systems = starNames.map((name) => ({ name }))
  expect(starNames).toContain(suggestStar(systems))
})

test('a declined or unconfirmed creation preserves the draft and a successful retry clears it', async () => {
  mock.mutation.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(true)
  instance = mount(Picker, { target: document.body })
  await page.getByRole('button', { name: 'New solar system' }).click()
  const field = page.getByLabelText('Solar system name')
  const submit = page.getByRole('button', { name: 'Create solar system' })
  await expect.element(submit).toBeDisabled()
  await field.fill(' Ares ')
  await expect.element(submit).toBeDisabled()
  const colors = page.getByRole('group', { name: 'System color' })
  const order = colors.element().textContent
  await page.getByRole('radio', { name: 'green' }).click()
  await page.getByRole('radio', { name: 'red' }).click()
  expect(colors.element().textContent).toBe(order)
  await page.getByLabelText('Sandbox').click()
  await submit.click()
  await expect.poll(() => page.getByRole('alert').element().textContent).toContain('declined')
  await submit.click()
  await expect.poll(() => page.getByRole('alert').element().textContent).toContain('Could not confirm')
  await expect.element(field).toHaveValue(' Ares ')
  await submit.click()
  expect(mock.mutation).toHaveBeenLastCalledWith(create, {
    name: 'Ares',
    mode: 'sandbox',
    primaryColor: 'red',
  })
  expect(mock.report.mock.calls).toEqual([['convex', 'systems:create', expect.any(Error)]])
  await expect.element(field).not.toBeInTheDocument()
  await expect.element(page.getByText('Create your first solar system', { exact: false })).toBeVisible()
})

test('the enlarged preview preserves flight bearings for every planet and moon at system time', () => {
  const epoch = Date.parse('2026-12-17T20:25:13Z') / 1000
  const { bodies } = createSessionState({ epoch })
  for (const elapsed of [0, 91234.5]) {
    const flight = positions(bodies, elapsed)
    const { camera, nodes, orbits } = layout(epoch + elapsed, 680, 360)
    expect((Math.asin(camera.position.clone().normalize().z) * 180) / Math.PI).toBeCloseTo(16)
    expect(nodes).toHaveLength(bodies.length)
    expect(orbits).toHaveLength(bodies.length - 1)
    for (const { body, center } of nodes) {
      if (body.parent === null) continue
      const parent = nodes.find((node) => node.id === body.parent)
      const ring = orbits.find((orbit) => orbit.id === body.id)
      expect(ring?.center).toEqual(parent?.center)
      const p = flight[body.parent]
      const b = flight[body.id]
      if (!parent) throw Error('Missing parent')
      const offset = center.clone().sub(parent.center)
      expect(offset.length()).toBeCloseTo(ring?.radius ?? 0, 9)
      expect(offset.x / offset.length()).toBeCloseTo((b.x - p.x) / body.D, 8)
      expect(offset.y / offset.length()).toBeCloseTo((b.y - p.y) / body.D, 8)
    }
  }
})

test('the unlabeled map redraws for system time and ignores rocket trim', async () => {
  const selected = $state({ ...system, primaryColor: 'green', systemTime: 100 })
  mock.query.mockReturnValue({ data: { systems: [selected] } })
  instance = mount(Picker, { target: document.body })
  const map = page
    .getByRole('img', { name: /System map/ })
    .element()
    .querySelector('canvas')
  if (!map) throw Error('Expected a map canvas')
  expect(document.querySelector('.selection select')).toBeNull()
  // The isolated picker has no full-height host to size its flex layout.
  map.style.width = '480px'
  map.style.height = '240px'
  await expect.poll(() => map.width).toBe(Math.round(480 * Math.min(devicePixelRatio, 2)))
  // Below the outer orbit the page's planet should show through without a second star field.
  const strip = map
    .getContext('2d')
    ?.getImageData(0, Math.floor(map.height * 0.9), map.width, Math.floor(map.height * 0.1))
  expect(strip?.data.some((value) => value !== 0)).toBe(false)
  const first = map.toDataURL()
  selected.primaryColor = 'blue'
  await tick()
  expect(map.toDataURL()).toBe(first)
  selected.systemTime = 100000
  await tick()
  expect(map.toDataURL()).not.toBe(first)
})

test('switching systems matches the selected outline, mode and Play button to the system color', async () => {
  const systems = $state(
    ['red', 'green', 'blue', null].map((primaryColor, i) => ({
      ...system,
      id: String(i),
      name: 'System ' + i,
      primaryColor,
      selected: false,
    })),
  )
  mock.query.mockReturnValue({ data: { systems } })
  instance = mount(Picker, { target: document.body })
  const map = page.getByRole('img', { name: /System map/ }).element()
  const rows = systems.map(({ name }) => page.getByRole('button', { name: new RegExp(name) }).element())
  const inactive = getComputedStyle(rows[0]).borderColor
  for (const [index, theme] of ['coral', 'mint', 'cobalt', null].entries()) {
    systems.forEach((row, i) => (row.selected = i === index))
    await tick()
    const play = page.getByRole('link', { name: 'Play ' + systems[index].name }).element()
    const accent = getComputedStyle(play).backgroundColor
    expect(play.closest('[data-theme]')?.getAttribute('data-theme') ?? null).toBe(theme)
    expect(getComputedStyle(page.getByText('career / Personal').element()).color).toBe(accent)
    expect(getComputedStyle(rows[index]).boxShadow).toContain(accent)
    rows.forEach((row, i) => {
      expect(row.getAttribute('data-theme')).toBe(i === index ? theme : null)
      expect(getComputedStyle(row).borderColor).toBe(i === index ? accent : inactive)
    })
    expect(map.closest('[data-theme]')).toBeNull()
  }
})

test('selection waits for Convex and disconnected controls cannot write', async () => {
  mock.query.mockReturnValue({
    data: {
      pilot: 'Jo',
      systems: [system, { ...system, id: '2', name: 'Selene', selected: false, mode: 'sandbox' }],
    },
  })
  mock.mutation.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(true)
  let status: (connected: boolean) => void = () => {}
  mock.connection.mockImplementation((notify: (state: { isWebSocketConnected: boolean }) => void) => {
    status = (connected) => notify({ isWebSocketConnected: connected })
    return mock.disconnect
  })
  instance = mount(Picker, { target: document.body })
  const old = page.getByRole('button', { name: /Ares/ })
  const next = page.getByRole('button', { name: /Selene/ })
  await expect
    .poll(() => document.querySelector('.selection a + footer time')?.textContent)
    .toContain('1970-01-01 00:00:01 UTC')
  await old.click()
  expect(mock.mutation).not.toHaveBeenCalled()
  expect(document.body.textContent).not.toContain('Ships and designs stay on this device.')
  await next.click()
  await expect.poll(() => page.getByRole('alert').element().textContent).toContain('unavailable')
  await next.click()
  await expect.poll(() => page.getByRole('alert').element().textContent).toContain('Could not confirm')
  await next.click()
  expect(mock.mutation).toHaveBeenLastCalledWith(select, { id: '2' })
  expect(mock.report.mock.calls).toEqual([['convex', 'systems:select', expect.any(Error)]])
  await expect.element(old).toHaveAttribute('aria-pressed', 'true')
  status(false)
  await expect.element(next).toBeDisabled()
  await expect.poll(() => page.getByRole('status').element().textContent).toContain('Reconnecting')
  status(true)
  await expect.element(next).toBeEnabled()
})

test.each([
  [{ isLoading: true }, 'Loading…'],
  [{ error: true }, 'Could not load your solar systems.'],
  [{ data: null }, 'This account has no access.'],
])('no private rows before authorization: %j', async (result, text) => {
  mock.query.mockReturnValue(result)
  instance = mount(Picker, { target: document.body })
  await expect.element(page.getByText(text)).toBeVisible()
  expect(document.querySelector('.workspace')).toBeNull()
  expect(mock.report).toHaveBeenCalledTimes('error' in result ? 1 : 0)
})

test('the pilot can change the interface theme or retry a failed update', async () => {
  mock.query.mockReturnValue({ data: pilot })
  mock.mutation.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(true)
  await openPreferences()
  await expect.element(page.getByRole('button', { name: 'cobalt' })).toHaveAttribute('aria-pressed', 'true')
  const choose = page.getByRole('button', { name: 'mint' })
  await choose.click()
  await expect.element(page.getByRole('alert')).toBeVisible()
  await choose.click()
  await expect.element(page.getByRole('alert')).toBeVisible()
  await choose.click()
  await expect.element(page.getByRole('alert')).not.toBeInTheDocument()
  expect(mock.mutation).toHaveBeenLastCalledWith(setTheme, { theme: 'mint' })
  expect(mock.report.mock.calls).toEqual([['convex', 'players:setTheme', expect.any(Error)]])
})

test('the preview rotates and resets without setting a system color', async () => {
  instance = mount(Picker, { target: document.body })
  await page.getByRole('button', { name: 'New solar system' }).click()
  const rocket = page.getByRole('button', { name: /Rotate rocket/ })
  await expect.element(rocket).toBeEnabled()
  const canvas = page.getByRole('region', { name: 'Rocket preview' }).element().querySelector('canvas')
  const image = () => canvas?.toDataURL()
  const start = image()
  await rocket.click()
  await userEvent.keyboard('{ArrowLeft}{ArrowUp}{ArrowDown}{ArrowRight}{Home}a')
  const button = rocket.element()
  const capture = vi.spyOn(button, 'setPointerCapture').mockImplementation(() => {})
  const drag = (type: string, pointerId: number, x: number) =>
    button.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX: x, clientY: x }))
  drag('pointerdown', 1, 20)
  drag('pointerdown', 2, 30)
  drag('pointermove', 2, 40)
  drag('pointermove', 1, 50)
  drag('lostpointercapture', 1, 50)
  expect(capture).toHaveBeenCalledOnce()
  capture.mockRestore()
  await tick()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'Zoom out' }).click()
  await page.getByRole('button', { name: 'Reset view' }).click()
  expect(image()).toBe(start)
  await expect.element(page.getByRole('button', { name: 'Create solar system' })).toBeDisabled()
  await page.getByRole('button', { name: 'Solar systems', exact: true }).click()
  await expect.element(rocket).not.toBeInTheDocument()
})

async function openPreferences() {
  openSession()
  await page.getByRole('button', { name: /Pilot menu/ }).click()
  await page.getByRole('button', { name: 'Account & preferences' }).click()
}

test('preferences close in place without replacing the current screen', async () => {
  mock.query.mockReturnValue({ data: pilot })
  await openPreferences()
  await expect.element(page.getByText('Private content')).toBeVisible()
  await page.getByRole('button', { name: 'Close preferences' }).click()
  await expect.element(page.getByRole('button', { name: /Pilot menu/ })).toBeVisible()
  await expect.element(page.getByText('Private content')).toBeVisible()
  await expect.element(page.getByLabelText('Display name')).not.toBeInTheDocument()
})

test('a profile edit survives a failed save', async () => {
  mock.query.mockReturnValue({ data: pilot })
  mock.mutation.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(pilot)
  await openPreferences()
  const input = page.getByLabelText('Display name')
  await expect.element(input).toHaveValue('Jo')
  await input.fill(' Kit ')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect.element(input).toHaveValue(' Kit ')
  expect(mock.report).not.toHaveBeenCalled()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect.poll(() => mock.report.mock.calls).toEqual([['convex', 'players:rename', expect.any(Error)]])
  await expect.element(input).toHaveValue(' Kit ')
  await page.getByRole('button', { name: 'Save' }).click()
  expect(mock.mutation).toHaveBeenLastCalledWith(rename, { displayName: 'Kit' })
  await expect.poll(() => page.getByRole('status').element().textContent).toContain('saved')
})

test('signed out landing page starts the WorkOS flow', async () => {
  instance = mount(Landing, { target: document.body })
  await expect.element(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
})

const children = createRawSnippet(() => ({ render: () => '<div>Private content</div>' }))
function openSession(ready = true) {
  if (ready) sessionStorage.setItem('apogee-ready', 'first')
  instance = mount(Layout, {
    target: document.body,
    props: {
      params: {},
      children,
      data: { session: { view: 'first', url: 'https://example.convex.cloud' } },
    },
  })
}
test('the welcome screen waits for game assets and can retry a failed download', async () => {
  mock.query.mockReturnValue({ data: pilot })
  const asset = Promise.withResolvers<Response>()
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response('/sky.png'))
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(new Response('/sky.png'))
    .mockReturnValueOnce(asset.promise)
  vi.stubGlobal('fetch', request)
  openSession(false)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect.element(page.getByText('Welcome, Jo')).toBeVisible()
  await expect.element(page.getByRole('progressbar')).toBeVisible()
  expect(document.body.textContent).not.toContain('Private content')
  expect(sessionStorage.getItem('apogee-ready')).toBeNull()
  asset.resolve(new Response('sky'))
  await expect.element(page.getByText('Private content')).toBeVisible()
  expect(sessionStorage.getItem('apogee-ready')).toBe('first')
})

test('token refresh is bound to this page and a stale login removes the private UI', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response('token'))
    .mockResolvedValueOnce(new Response('', { status: 403 }))
  vi.stubGlobal('fetch', request)
  let token: (params: { forceRefreshToken: boolean }) => Promise<string | null> = async () => null
  mock.setup.mockImplementation((provider: () => { fetchAccessToken: typeof token }) => {
    token = provider().fetchAccessToken
  })
  mock.query.mockReturnValue({ data: pilot })
  openSession()
  await expect.element(page.getByText('Private content')).toBeVisible()
  await page.getByRole('button', { name: /Pilot menu/ }).click()
  await expect.element(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
  await expect
    .element(page.getByRole('link', { name: /Solar systems|Open local saves/ }))
    .not.toBeInTheDocument()
  expect(await token({ forceRefreshToken: true })).toBe('token')
  expect(request).toHaveBeenCalledWith('/token', {
    method: 'POST',
    headers: { 'X-Apogee-View': 'first', 'X-Apogee-Refresh': 'true' },
  })
  expect(await token({ forceRefreshToken: false })).toBeNull()
  await tick()
  expect(document.body.textContent).not.toContain('Private content')
})
test.each([
  [{ isLoading: true }, 'Loading pilot…'],
  [{ error: true }, 'Cannot reach flight control'],
  [{ data: null }, 'Session ended'],
])('private layout waits for admission: %j', async (result, message) => {
  mock.query.mockReturnValue(result)
  openSession()
  await expect.element(page.getByText(message)).toBeVisible()
  expect(mock.report).toHaveBeenCalledTimes('error' in result ? 1 : 0)
})
test('private layout waits for authentication', async () => {
  mock.auth.mockReturnValue({ isLoading: true, isAuthenticated: false })
  openSession()
  await expect.poll(() => page.getByRole('status').element().textContent).toContain('Connecting')
})

test('a public page makes no Convex connection', async () => {
  const welcome = createRawSnippet(() => ({ render: () => '<div>Welcome</div>' }))
  instance = mount(Layout, {
    target: document.body,
    props: { params: {}, children: welcome, data: { session: null } },
  })
  await expect.element(page.getByText('Welcome')).toBeVisible()
  expect(mock.setup).not.toHaveBeenCalled()
  expect(mock.query).not.toHaveBeenCalled()
})

test('Personal requests never leak into a Shared system or change the selected game mode', async () => {
  mock.query.mockReturnValue({ data: { pilot: 'Jo', systems: [], hosting: true } })
  mock.mutation.mockResolvedValue(true)
  instance = mount(Picker, { target: document.body })
  await page.getByRole('button', { name: 'New solar system' }).click()
  await expect.element(page.getByLabelText('Career')).toBeChecked()
  await expect.element(page.getByLabelText('Personal')).toBeChecked()
  const allow = page.getByLabelText('Allow join requests')
  await expect.element(allow).not.toBeInTheDocument()
  await expect.element(page.getByText(/Allow join requests anytime in Friends/)).toBeVisible()
  await page.getByLabelText('Shared').click()
  await expect.element(allow).not.toBeInTheDocument()
  await page.getByLabelText('Solar system name').fill('Vega')
  await page.getByRole('radio', { name: 'blue' }).click()
  await page.getByRole('button', { name: 'Create solar system' }).click()
  expect(mock.mutation).toHaveBeenCalledWith(create, {
    name: 'Vega',
    mode: 'career',
    shared: true,
    primaryColor: 'blue',
  })
})
test('Friends previews a code before sending a request and keeps the picker open', async () => {
  mock.query.mockImplementation((fn: unknown) => ({
    data: fn === friendList ? { code: '12345678ABCD', people: [] } : pilot,
  }))
  mock.mutation.mockResolvedValue(true)
  openSession()
  await page.getByRole('button', { name: 'Friends', exact: true }).click()
  await page.getByRole('button', { name: 'Add friend' }).click()
  const field = page.getByLabelText('Friend code', { exact: true })
  const send = page.getByRole('button', { name: 'Send request' })
  await expect.element(send).toBeDisabled()
  await field.fill('ABCD-1234-5678')
  await expect.element(page.getByText('Ari', { exact: true })).toBeVisible()
  await send.click()
  expect(mock.mutation).toHaveBeenCalledWith(manageFriend, {
    action: { type: 'add', code: 'ABCD-1234-5678' },
  })
  await expect.element(field).not.toBeInTheDocument()
  await expect.element(page.getByText('Private content')).toBeVisible()
})

test('admin directory displays users, counts and current invitations and handles a retry', async () => {
  const email = 'ari@example.org'
  mock.query.mockReturnValue({
    data: {
      configured: true,
      users: [
        { ...pilot, email: 'jo@example.org', systems: 3 },
        { id: 'kit', displayName: 'Kit', role: 'player', systems: 0 },
      ],
      invitations: [
        { email: 'pending@example.org', expires: Date.now() + 86400000, sent: true },
        { email: 'expired@example.org', expires: 1, sent: true },
      ],
    },
  })
  instance = mount(Admin, { target: document.body })
  await expect.element(page.getByRole('row', { name: /Jo.*Admin.*3/ })).toBeVisible()
  await expect.element(page.getByRole('row', { name: /Kit.*Player.*0/ })).toBeVisible()
  expect(page.getByRole('listitem').element().textContent).toContain('pending@example.org')
  expect(document.body.textContent).not.toContain('expired@example.org')
  const field = page.getByLabelText('Email address')
  const send = page.getByRole('button', { name: 'Send invitation' })
  await expect.element(send).toBeDisabled()
  await field.fill(email)
  mock.action
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce('pending')
    .mockResolvedValueOnce('sent')
  await send.click()
  await expect.element(page.getByText(/Could not confirm delivery/)).toBeVisible()
  await send.click()
  await expect.element(page.getByText(/already pending/)).toBeVisible()
  await send.click()
  await expect.element(page.getByText('Invitation sent to ' + email + '.')).toBeVisible()
  await expect.element(send).toBeDisabled()
  expect(mock.action).toHaveBeenCalledWith(expect.anything(), { email })
})

test.each([
  [{ data: null }, 'Admin access required.'],
  [{ error: true }, 'Could not load users.'],
  [{}, 'Loading users…'],
  [
    { data: { users: [], invitations: [], configured: false } },
    'Email invitations are unavailable in this environment.',
  ],
] as const)(
  'user management handles unavailable access, loading and missing provider',
  async (query, text) => {
    mock.query.mockReturnValue(query)
    instance = mount(Admin, { target: document.body })
    await expect.element(page.getByText(text)).toBeVisible()
    expect(mock.action).not.toHaveBeenCalled()
  },
)

test('long addresses and invitation errors fit a narrow directory without hiding counts', async () => {
  const email = 'a.very.long.address.for.a.new.pilot@example.org'
  mock.query.mockReturnValue({
    data: {
      configured: true,
      users: [{ ...pilot, displayName: 'InterplanetarySpaceflightDivision', email, systems: 123 }],
      invitations: [{ email, expires: Date.now() + 86400000, sent: true }],
    },
  })
  mock.action.mockResolvedValue('pending')
  const previous = [innerWidth, innerHeight] as const
  try {
    await page.viewport(320, 760)
    instance = mount(Admin, { target: document.body })
    await page.getByLabelText('Email address').fill(email)
    await page.getByRole('button', { name: 'Send invitation' }).click()
    await expect.element(page.getByRole('alert')).toBeVisible()
    for (const section of document.querySelectorAll('.directory section')) {
      expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth)
    }
    expect(
      page.getByRole('cell', { name: '123' }).element().getBoundingClientRect().right,
    ).toBeLessThanOrEqual(innerWidth)
  } finally {
    await page.viewport(...previous)
  }
})

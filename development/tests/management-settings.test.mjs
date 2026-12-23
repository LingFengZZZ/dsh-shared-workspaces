import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// Exercise the real invitation-settings component with a tiny synchronous hook runner. The host
// form is mocked, so the assertions cover only what the plugin sends to DSH's native editor.
const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
const marker = "    return {\n      inject: ['slots', 'locale', 'layout', 'configForms'],"
assert.ok(source.includes(marker), 'client plugin return marker must exist')
const handles = [
  'SETTINGS_AUTOSAVE_DELAY_MS',
  'invitationSettingsDraft', 'invitationSettingsValid', 'formatInvitationDuration',
  'invitationSettingsChanges', 'InvitationSettingsPage', 'InvitationSettingsSummary',
  'InvitationSettingsView',
].join(', ')
const instrumented = source.replace(marker, `    globalThis.__managementSettings = { ${handles} }\n${marker}`)

const Fragment = Symbol('Fragment')
const hookRuntime = { current: null }
const fakeReact = {
  Fragment,
  createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
  useState(initial) { return hookRuntime.current.useState(initial) },
  useRef(value) { return hookRuntime.current.useRef(value) },
  useEffect(fn, deps) { return hookRuntime.current.useEffect(fn, deps) },
  useCallback(fn, deps) { return hookRuntime.current.useCallback(fn, deps) },
  useMemo(fn) { return fn() },
  useLayoutEffect() {},
  useSyncExternalStore(subscribe, get) { return hookRuntime.current.useSyncExternalStore(subscribe, get) },
}
const sandbox = {
  console, performance, AbortController, URL, URLSearchParams, setTimeout, clearTimeout,
  crypto: globalThis.crypto,
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  document: { visibilityState: 'visible', hidden: false, addEventListener() {}, removeEventListener() {} },
  navigator: { locks: undefined }, location: { origin: 'http://localhost', href: 'http://localhost/' },
  fetch: async () => ({ ok: true, json: async () => ({ ok: true, data: { readMarks: [] } }) }),
}
sandbox.window = sandbox
sandbox.globalThis = sandbox
sandbox.setInterval = () => 1
sandbox.clearInterval = () => {}
sandbox.addEventListener = () => {}
sandbox.removeEventListener = () => {}
sandbox.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
let loaded
sandbox.window.__ModuleLoader__ = { load(definition) { loaded = definition } }
vm.runInNewContext(instrumented, sandbox, { filename: 'client.js' })
const fakeRequire = specifier => specifier === 'react'
  ? fakeReact : specifier === '@deepseek-ai/dsh-client-ui-primitives'
    ? { Button: 'NativeButton', Input: 'Input', Modal: 'Modal', Switch: 'NativeSwitch', Tooltip: 'NativeTooltip' } : {}
loaded.factory(fakeRequire)
const ui = sandbox.__managementSettings

function sameDeps(left, right) {
  return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, index) => Object.is(item, right[index]))
}

function mount(type, props) {
  const instance = {
    cells: [], cursor: 0, dirty: false, unmounted: false,
    useState(initial) {
      const index = this.cursor++
      let cell = this.cells[index]
      if (!cell) {
        cell = { value: typeof initial === 'function' ? initial() : initial }
        cell.set = next => {
          if (instance.unmounted) throw new Error('state changed after unmount')
          const value = typeof next === 'function' ? next(cell.value) : next
          if (!Object.is(value, cell.value)) { cell.value = value; instance.dirty = true }
        }
        this.cells[index] = cell
      }
      return [cell.value, cell.set]
    },
    useRef(value) {
      const index = this.cursor++
      return this.cells[index] ??= { current: value }
    },
    useEffect(fn, deps) {
      const index = this.cursor++
      const previous = this.cells[index]
      if (!previous || !sameDeps(previous.deps, deps)) {
        previous?.cleanup?.()
        this.cells[index] = { fn, deps, pending: true }
      }
    },
    useCallback(fn, deps) {
      const index = this.cursor++
      const previous = this.cells[index]
      if (previous && sameDeps(previous.deps, deps)) return previous.fn
      this.cells[index] = { fn, deps }
      return fn
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      const index = this.cursor++
      let cell = this.cells[index]
      if (!cell) {
        cell = { listener: () => { if (!instance.unmounted) instance.dirty = true } }
        this.cells[index] = cell
      }
      if (cell.subscribe !== subscribe) {
        cell.cleanup?.()
        cell.subscribe = subscribe
        cell.cleanup = subscribe(cell.listener)
      }
      cell.getSnapshot = getSnapshot
      return getSnapshot()
    },
  }
  function renderNode(node) {
    if (node === null || node === undefined || typeof node === 'boolean') return null
    if (typeof node === 'string' || typeof node === 'number') return node
    if (Array.isArray(node)) return node.map(renderNode).flat(Infinity).filter(item => item !== null)
    if (node.type === Fragment) return renderNode(node.children)
    if (typeof node.type === 'function') return renderNode(node.type({ ...node.props, children: node.children }))
    return { type: node.type, props: node.props, children: renderNode(node.children) }
  }
  function render() {
    instance.cursor = 0
    instance.dirty = false
    hookRuntime.current = instance
    try {
      const tree = renderNode(type({ ...props }))
      for (const cell of instance.cells) {
        if (cell?.pending) {
          cell.pending = false
          const cleanup = cell.fn()
          if (typeof cleanup === 'function') cell.cleanup = cleanup
        }
      }
      return tree
    } finally { hookRuntime.current = null }
  }
  render()
  return {
    render,
    dirty: () => instance.dirty,
    unmount() {
      instance.unmounted = true
      for (const cell of instance.cells) cell?.cleanup?.()
    },
  }
}

function hosts(tree, type) {
  if (!tree || typeof tree !== 'object') return []
  if (Array.isArray(tree)) return tree.flatMap(item => hosts(item, type))
  return [...(tree.type === type ? [tree] : []), ...hosts(tree.children, type)]
}

function visibleText(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(visibleText).join('')
  if (!node || typeof node !== 'object') return ''
  return (node.children ?? []).map(visibleText).join('')
}

async function flush() {
  for (let index = 0; index < 6; index += 1) await Promise.resolve()
}

test('settings draft and validation follow the host schema defaults and bounds', () => {
  assert.deepEqual({ ...ui.invitationSettingsDraft({}) }, { inviteTtlMinutes: '0', singleUseInvite: false, pendingLimit: '8', clearPendingOnRotateOrDisable: true, autoReconnect: false })
  assert.equal({ ...ui.invitationSettingsDraft({ clearPendingOnRotateOrDisable: false }) }.clearPendingOnRotateOrDisable, false)
  assert.equal({ ...ui.invitationSettingsDraft({ autoReconnect: true }) }.autoReconnect, true)
  const valid = draft => ui.invitationSettingsValid({ inviteTtlMinutes: '0', singleUseInvite: false, pendingLimit: '8', autoReconnect: false, ...draft })
  assert.equal(valid({}), true)
  assert.equal(valid({ inviteTtlMinutes: '43200', pendingLimit: '32' }), true)
  assert.equal(valid({ inviteTtlMinutes: '-1' }), false)
  assert.equal(valid({ inviteTtlMinutes: '43201' }), false)
  assert.equal(valid({ inviteTtlMinutes: '1.5' }), false)
  assert.equal(valid({ pendingLimit: '0' }), false)
  assert.equal(valid({ pendingLimit: '33' }), false)
  assert.equal(valid({ pendingLimit: '' }), false)
  const dictionary = { settingsForever: '永久', settingsDays: 'days', settingsHours: 'hours', settingsMinutes: 'minutes' }
  const translate = key => dictionary[key]
  assert.equal(ui.formatInvitationDuration(translate, 0), '永久')
  assert.equal(ui.formatInvitationDuration(translate, 2880), 'days')
  assert.equal(ui.formatInvitationDuration(translate, 120), 'hours')
  assert.equal(ui.formatInvitationDuration(translate, 7), 'minutes')
})

test('only edited settings are sent to the native form', () => {
  const baseline = { inviteTtlMinutes: 0, singleUseInvite: false, pendingLimit: 8, clearPendingOnRotateOrDisable: true, autoReconnect: false }
  const plain = value => JSON.parse(JSON.stringify(value))
  assert.deepEqual(plain(ui.invitationSettingsChanges({ inviteTtlMinutes: '0', singleUseInvite: false, pendingLimit: '8', clearPendingOnRotateOrDisable: true, autoReconnect: false }, baseline)), [])
  assert.deepEqual(plain(ui.invitationSettingsChanges({ inviteTtlMinutes: '60', singleUseInvite: false, pendingLimit: '8', clearPendingOnRotateOrDisable: true, autoReconnect: false }, baseline)),
    [{ op: 'set', path: ['inviteTtlMinutes'], value: 60 }])
  assert.deepEqual(plain(ui.invitationSettingsChanges({ inviteTtlMinutes: '0', singleUseInvite: true, pendingLimit: '12', clearPendingOnRotateOrDisable: false, autoReconnect: true }, baseline)), [
    { op: 'set', path: ['singleUseInvite'], value: true },
    { op: 'set', path: ['pendingLimit'], value: 12 },
    { op: 'set', path: ['clearPendingOnRotateOrDisable'], value: false },
    { op: 'set', path: ['autoReconnect'], value: true },
  ])
})

test('the native page autosaves valid changes, avoids invalid writes, and offers only reset', async () => {
  const calls = []
  const form = {
    state: { status: 'ready', writable: true, revision: 4, value: { inviteTtlMinutes: 0, singleUseInvite: false, pendingLimit: 8, clearPendingOnRotateOrDisable: true, autoReconnect: false } },
    async mutate(operations, revision) {
      calls.push({ operations, revision })
      for (const operation of operations) this.state.value[operation.path[0]] = operation.value
      this.state.revision += 1
      return true
    },
  }
  const view = mount(ui.InvitationSettingsPage, { t: key => key, form })
  let tree = view.render()
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
  const autosave = async () => {
    await delay(ui.SETTINGS_AUTOSAVE_DELAY_MS + 30)
    await flush()
    tree = view.render()
  }
  assert.equal(hosts(tree, 'NativeButton').length, 1)
  assert.match(visibleText(hosts(tree, 'NativeButton')[0]), /settingsRestoreDefaults/)
  assert.equal(hosts(tree, 'NativeButton')[0].props.disabled, true)
  const input = hosts(tree, 'Input')[0]
  input.props.onChange({ target: { value: '43201' } })
  tree = view.render()
  assert.match(visibleText(tree), /settingsInvalid/)
  await autosave()
  assert.equal(calls.length, 0)
  hosts(tree, 'Input')[0].props.onChange({ target: { value: '60' } })
  tree = view.render()
  hosts(tree, 'NativeSwitch')[0].props.onChange(true)
  tree = view.render()
  assert.equal(hosts(tree, 'NativeButton')[0].props.disabled, false)
  await autosave()
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ operations: [
    { op: 'set', path: ['inviteTtlMinutes'], value: 60 },
    { op: 'set', path: ['singleUseInvite'], value: true },
  ] }])
  assert.equal(calls[0].revision, undefined, 'the native form owns conflict detection and uses its latest revision')
  assert.match(visibleText(tree), /settingsSaved/)
  assert.equal(hosts(tree, 'NativeButton')[0].props.disabled, false)
  const settled = calls.length
  await autosave()
  assert.equal(calls.length, settled, 'a completed save does not schedule another write')
  view.unmount()
})

test('the standalone settings page reads and writes through the live native ConfigForm', async () => {
  let snapshot = {
    status: 'ready', writable: true, revision: 9, base: {}, user: {},
    value: { inviteTtlMinutes: 0, singleUseInvite: false, pendingLimit: 8, clearPendingOnRotateOrDisable: true, autoReconnect: false },
  }
  const calls = { subscribe: 0, unsubscribe: 0, getSnapshot: 0, mutate: [] }
  let listener
  const form = {
    getSnapshot() { calls.getSnapshot += 1; return snapshot },
    subscribe(next) {
      calls.subscribe += 1
      listener = next
      return () => { calls.unsubscribe += 1 }
    },
    async mutate(operations, revision) {
      calls.mutate.push({ operations, revision })
      const value = { ...snapshot.value }
      for (const operation of operations) value[operation.path[0]] = operation.value
      snapshot = { ...snapshot, revision: snapshot.revision + 1, value }
      listener?.()
      return true
    },
  }
  const view = mount(ui.InvitationSettingsPage, { t: key => key, form })
  let tree = view.render()
  assert.ok(calls.getSnapshot > 0, 'native snapshot replaces the plugin-manager state adapter')
  hosts(tree, 'NativeSwitch')[0].props.onChange(true)
  tree = view.render()
  await new Promise(resolve => setTimeout(resolve, ui.SETTINGS_AUTOSAVE_DELAY_MS + 30))
  await flush()
  assert.deepEqual(JSON.parse(JSON.stringify(calls.mutate)), [{ operations: [
    { op: 'set', path: ['singleUseInvite'], value: true },
  ] }])
  tree = view.render()
  assert.match(visibleText(tree), /settingsSaved/)
  assert.equal(hosts(tree, 'NativeButton')[0].props.disabled, false)
  view.unmount()
  assert.equal(calls.subscribe, 1)
  assert.ok(calls.unsubscribe > 0)
})

test('a rejected save reloads the latest native values instead of overwriting them', async () => {
  let writes = 0
  const form = {
    state: { status: 'ready', writable: true, revision: 2, value: { inviteTtlMinutes: 0, singleUseInvite: false, pendingLimit: 8, clearPendingOnRotateOrDisable: true, autoReconnect: false } },
    getSnapshot() { return this.state },
    async mutate() {
      writes += 1
      this.state = { ...this.state, revision: 5, value: { ...this.state.value, pendingLimit: 12 } }
      return false
    },
  }
  const view = mount(ui.InvitationSettingsPage, { t: key => key, form })
  let tree = view.render()
  hosts(tree, 'NativeSwitch')[0].props.onChange(true)
  tree = view.render()
  await new Promise(resolve => setTimeout(resolve, ui.SETTINGS_AUTOSAVE_DELAY_MS + 30))
  await flush()
  tree = view.render()
  assert.match(visibleText(tree), /settingsRejected/)
  assert.equal(hosts(tree, 'NativeSwitch')[0].props.checked, false)
  assert.deepEqual(hosts(tree, 'Input').map(node => node.props.value), ['0', '12'])
  assert.equal(hosts(tree, 'NativeButton')[0].props.disabled, false)
  assert.equal(writes, 1)
  await new Promise(resolve => setTimeout(resolve, ui.SETTINGS_AUTOSAVE_DELAY_MS + 30))
  await flush()
  assert.equal(writes, 1, 'a rejected value is not sent again in a loop')
  view.unmount()
})

test('restore defaults immediately restores every value and autosaves them', async () => {
  const calls = []
  const form = {
    state: { status: 'ready', writable: true, revision: 6, value: { inviteTtlMinutes: 60, singleUseInvite: true, pendingLimit: 5, clearPendingOnRotateOrDisable: false, autoReconnect: true } },
    async mutate(operations, revision) {
      calls.push({ operations, revision })
      for (const operation of operations) this.state.value[operation.path[0]] = operation.value
      this.state.revision += 1
      return true
    },
  }
  const button = (tree, key) => hosts(tree, 'NativeButton').find(node => visibleText(node).includes(key))
  const view = mount(ui.InvitationSettingsPage, { t: key => key, form })
  let tree = view.render()
  assert.ok(button(tree, 'settingsRestoreDefaults'))
  assert.equal(button(tree, 'settingsRestoreDefaults').props.disabled, false)
  button(tree, 'settingsRestoreDefaults').props.onClick()
  tree = view.render()
  assert.deepEqual(hosts(tree, 'Input').map(node => node.props.value), ['0', '8'])
  assert.deepEqual(hosts(tree, 'NativeSwitch').map(node => node.props.checked), [false, true, false])
  assert.equal(calls.length, 0)
  assert.equal(button(tree, 'settingsRestoreDefaults').props.disabled, true)
  await new Promise(resolve => setTimeout(resolve, ui.SETTINGS_AUTOSAVE_DELAY_MS + 30))
  await flush()
  tree = view.render()
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ operations: [
    { op: 'set', path: ['inviteTtlMinutes'], value: 0 },
    { op: 'set', path: ['singleUseInvite'], value: false },
    { op: 'set', path: ['pendingLimit'], value: 8 },
    { op: 'set', path: ['clearPendingOnRotateOrDisable'], value: true },
    { op: 'set', path: ['autoReconnect'], value: false },
  ] }])
  assert.match(visibleText(tree), /settingsSaved/)
  assert.equal(button(tree, 'settingsRestoreDefaults').props.disabled, true)
  view.unmount()
})

test('automatic reconnect is an explicit opt-in on the native settings page', async () => {
  const calls = []
  const form = {
    state: { status: 'ready', writable: true, revision: 3, value: { inviteTtlMinutes: 0, singleUseInvite: false, pendingLimit: 8, clearPendingOnRotateOrDisable: true, autoReconnect: false } },
    async mutate(operations, revision) {
      calls.push({ operations, revision })
      for (const operation of operations) this.state.value[operation.path[0]] = operation.value
      this.state.revision += 1
      return true
    },
  }
  const view = mount(ui.InvitationSettingsPage, { t: key => key, form })
  let tree = view.render()
  assert.equal(hosts(tree, 'NativeSwitch').length, 3)
  assert.equal(hosts(tree, 'NativeSwitch')[2].props.checked, false)
  assert.ok(visibleText(tree).includes('settingsAutoReconnect'))
  assert.equal(hosts(tree, 'NativeTooltip')[4].props.label, 'settingsAutoReconnectHint')
  assert.ok(!visibleText(tree).includes('settingsAutoReconnectHint'))
  hosts(tree, 'NativeSwitch')[2].props.onChange(true)
  tree = view.render()
  await new Promise(resolve => setTimeout(resolve, ui.SETTINGS_AUTOSAVE_DELAY_MS + 30))
  await flush()
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ operations: [
    { op: 'set', path: ['autoReconnect'], value: true },
  ] }])
  tree = view.render()
  assert.match(visibleText(tree), /settingsSaved/)
  view.unmount()
})

test('leaving the settings page saves a pending valid edit instead of dropping it', async () => {
  const calls = []
  const form = {
    state: { status: 'ready', writable: true, revision: 1, value: { inviteTtlMinutes: 0, singleUseInvite: false, pendingLimit: 8, clearPendingOnRotateOrDisable: true, autoReconnect: false } },
    async mutate(operations) { calls.push(JSON.parse(JSON.stringify(operations))); return true },
  }
  const view = mount(ui.InvitationSettingsPage, { t: key => key, form })
  let tree = view.render()
  hosts(tree, 'NativeSwitch')[2].props.onChange(true)
  tree = view.render()
  view.unmount()
  await flush()
  assert.deepEqual(calls, [[{ op: 'set', path: ['autoReconnect'], value: true }]])
})

test('each setting has its own rounded card, prominent title and delayed native tooltip', () => {
  const form = { state: { status: 'ready', writable: true, revision: 1, value: { inviteTtlMinutes: 0, singleUseInvite: false, pendingLimit: 8, clearPendingOnRotateOrDisable: true, autoReconnect: false } } }
  const view = mount(ui.InvitationSettingsPage, { t: key => key, form })
  const tree = view.render()
  const cards = hosts(tree, 'div').filter(node => node.props['data-settings-card'])
  const fields = [
    ['inviteTtlMinutes', 'settingsExpiryLabel', 'settingsExpiryHint'],
    ['singleUseInvite', 'settingsSingleUse', 'settingsSingleUseHint'],
    ['pendingLimit', 'settingsPendingLimit', 'settingsPendingLimitHint'],
    ['clearPendingOnRotateOrDisable', 'settingsClearPending', 'settingsClearPendingHint'],
    ['autoReconnect', 'settingsAutoReconnect', 'settingsAutoReconnectHint'],
  ]
  assert.equal(cards.length, 5)
  assert.deepEqual(cards.map(card => card.props['data-settings-card']), fields.map(field => field[0]))
  for (const [index, [key, title, hint]] of fields.entries()) {
    const card = cards[index]
    assert.equal(card.props.role, 'group')
    assert.equal(card.props['aria-label'], title)
    assert.equal(card.props.style.borderRadius, 14)
    assert.equal(card.props.style.padding, '16px 18px')
    assert.equal(card.props.style.border, '1px solid var(--dsw-alias-border-l2)')
    assert.equal(card.props.style.background, 'var(--dsw-alias-bg-layer-1)')
    const heading = hosts(card, 'h3')[0]
    assert.equal(visibleText(heading), title)
    assert.equal(heading.props.style.fontSize, 16)
    assert.equal(heading.props.style.fontWeight, '700')
    const [tooltip] = hosts(card, 'NativeTooltip')
    assert.equal(tooltip.props.label, hint)
    assert.equal(tooltip.props.delayMs, 200)
    assert.equal(tooltip.props.portal, true)
    assert.equal(tooltip.props.openOnClick, true)
    const help = hosts(tooltip, 'button')[0]
    assert.equal(help.props.type, 'button')
    assert.equal(help.props['aria-label'], 'settingsHelp')
    assert.equal(visibleText(help), '?')
    assert.equal(help.props.style.borderRadius, '50%')
    assert.equal(help.props.style.cursor, 'help')
    assert.equal(visibleText(card), `${title}?`, 'help copy belongs in the tooltip, not the card body')
    const header = card.children[0]
    assert.equal(header.props.style.display, 'flex')
    assert.equal(header.props.style.justifyContent, 'space-between')
    assert.equal(header.props.style.alignItems, 'center')
    if ([0, 2].includes(index)) {
      assert.equal(header.children.some(child => child.type === 'NativeSwitch'), false)
      assert.equal(card.children[1].type, 'Input')
    } else {
      assert.equal(header.children.some(child => child.type === 'NativeSwitch'), true, `${key} switch shares the title row`)
    }
  }
  assert.equal(hosts(tree, 'NativeButton').length, 1)
  view.unmount()
})

test('numeric settings keep only the native input frame', () => {
  const form = { state: { status: 'ready', writable: true, revision: 1, value: { inviteTtlMinutes: 0, singleUseInvite: false, pendingLimit: 8, clearPendingOnRotateOrDisable: true, autoReconnect: false } } }
  const view = mount(ui.InvitationSettingsPage, { t: key => key, form })
  const inputs = hosts(view.render(), 'Input')
  assert.equal(inputs.length, 2)
  for (const input of inputs) {
    assert.equal(input.props.type, 'number')
    assert.equal(Object.hasOwn(input.props, 'style'), false, 'custom styles must not draw a second frame inside the native input')
  }
  view.unmount()
})

test('management uses a shell drawer and settings uses the native row-config page slot', () => {
  assert.match(source, /name: 'shell\.overlay',\s+id: `\$\{PANEL_ID\}:management-drawer`/)
  assert.match(source, /name: 'plugins\.row\.config',\s+key: `\$\{PANEL_ID\}#\$\{PANEL_ID}`/)
  assert.match(source, /inject: \['slots', 'locale', 'layout', 'configForms'\]/)
  assert.match(source, /const settingsForm = ctx\.configForms\.get\(PANEL_ID\)/)
  assert.match(source, /name: 'settings\.section',\s+id: `\$\{PANEL_ID\}:settings`,\s+order: 30,\s+label: \(\) => t\('settingsTitle'\),/)
  assert.match(source, /h\(InvitationSettingsPage, \{ t, form: settingsForm \}\)/)
  assert.match(source, /justifyContent: 'flex-end'/)
  assert.match(source, /onClick: event => \{\s+if \(event\.target === event\.currentTarget\) setManagementDrawer\(false\)/)
  assert.match(source, /event\.key === 'Escape'/)
  assert.match(source, /document\.body\.style\.overflow = 'hidden'/)
  assert.match(source, /if \(previous instanceof HTMLElement && previous\.isConnected\) previous\.focus/)
  assert.match(source, /setManagementDrawer\(true, mode => \{\s+setListenerMode\(mode\);\s+setDialog\('listener'\)/)
  assert.doesNotMatch(source, /\[tab, setTab\]|renderManageTab|setTab\('manage'\)/)
})

test('management drawer starts below the Windows titlebar and scrolls only its content', () => {
  const backdrop = /drawerBackdrop: \{([^\n]+)\}/.exec(source)?.[1]
  const panel = /drawerPanel: \{([^\n]+)\}/.exec(source)?.[1]
  const body = /drawerBody: \{([^\n]+)\}/.exec(source)?.[1]
  assert.ok(backdrop && panel && body, 'drawer layout styles must exist')
  assert.match(backdrop, /position: 'fixed'/)
  assert.match(backdrop, /top: 'var\(--dsh-frame-chrome-top, var\(--dsh-frame-overlay-top, 0px\)\)'/)
  assert.match(backdrop, /bottom: 0/)
  assert.doesNotMatch(backdrop, /\binset: 0\b/)
  assert.match(panel, /height: '100%'/)
  assert.match(panel, /overflow: 'hidden'/)
  assert.match(body, /minHeight: 0/)
  assert.match(body, /overflowY: 'auto'/)
})

test('an automatic restore failure is visible in both the room list and the open room', () => {
  const rooms = /function RoomList\(\{[\s\S]+?\n    \}\n\n    \/\/ DSH mounts/.exec(source)?.[0]
  assert.ok(rooms, 'room list component must exist')
  assert.match(rooms, /owner && room\.paused && room\.autoReconnectError/)
  assert.match(rooms, /t\('autoReconnectFailed', \{ error: room\.autoReconnectError \}\)/)
  assert.match(source, /owner && paused && activeShare\.autoReconnectError \? h\('div', \{ style: styles\.error, role: 'alert' \},\s+t\('autoReconnectFailed', \{ error: activeShare\.autoReconnectError \}\)\)/)
  assert.equal((source.match(/t\('autoReconnectFailed', \{ error:/g) || []).length, 2)
  assert.match(source, /settingsAutoReconnect: '退出后自动重连'/)
  assert.match(source, /settingsAutoReconnectHint: '默认关闭，[^']*下次完整重启 DSH 才生效[^']*只恢复退出前仍在共享的房间[^']*重连后为只读[^']*手动暂停共享或暂停监听不会自动恢复[^']*恢复失败[^']*保持暂停并显示原因[^']*可手动恢复。'/)
  assert.match(source, /settingsAutoReconnect: 'Reconnect after DSH exits'/)
  assert.match(source, /autoReconnectFailed: 'Automatic restore did not finish: \{error\}/)
})

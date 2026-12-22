import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// Exercise the real invitation-settings component with a tiny synchronous hook runner. The host
// form is mocked, so the assertions cover only what the plugin sends to DSH's native editor.
const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
const marker = "    return {\n      inject: ['slots', 'locale', 'layout'],"
assert.ok(source.includes(marker), 'client plugin return marker must exist')
const handles = [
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
  useSyncExternalStore(_subscribe, get) { return get() },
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
    ? { Button: 'NativeButton', Input: 'Input', Modal: 'Modal', Switch: 'NativeSwitch' } : {}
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
      if (!previous || !sameDeps(previous.deps, deps)) this.cells[index] = { fn, deps, pending: true, cleanup: previous?.cleanup }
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
  return { render, dirty: () => instance.dirty, unmount() { instance.unmounted = true } }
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
  assert.deepEqual({ ...ui.invitationSettingsDraft({}) }, { inviteTtlMinutes: '0', singleUseInvite: false, pendingLimit: '8', clearPendingOnRotateOrDisable: true })
  assert.equal({ ...ui.invitationSettingsDraft({ clearPendingOnRotateOrDisable: false }) }.clearPendingOnRotateOrDisable, false)
  const valid = draft => ui.invitationSettingsValid({ inviteTtlMinutes: '0', singleUseInvite: false, pendingLimit: '8', ...draft })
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
  const baseline = { inviteTtlMinutes: 0, singleUseInvite: false, pendingLimit: 8, clearPendingOnRotateOrDisable: true }
  const plain = value => JSON.parse(JSON.stringify(value))
  assert.deepEqual(plain(ui.invitationSettingsChanges({ inviteTtlMinutes: '0', singleUseInvite: false, pendingLimit: '8', clearPendingOnRotateOrDisable: true }, baseline)), [])
  assert.deepEqual(plain(ui.invitationSettingsChanges({ inviteTtlMinutes: '60', singleUseInvite: false, pendingLimit: '8', clearPendingOnRotateOrDisable: true }, baseline)),
    [{ op: 'set', path: ['inviteTtlMinutes'], value: 60 }])
  assert.deepEqual(plain(ui.invitationSettingsChanges({ inviteTtlMinutes: '0', singleUseInvite: true, pendingLimit: '12', clearPendingOnRotateOrDisable: false }, baseline)), [
    { op: 'set', path: ['singleUseInvite'], value: true },
    { op: 'set', path: ['pendingLimit'], value: 12 },
    { op: 'set', path: ['clearPendingOnRotateOrDisable'], value: false },
  ])
})

test('the native page saves changed fields, shows success, and disables invalid input', async () => {
  const calls = []
  const form = {
    state: { status: 'ready', writable: true, revision: 4, value: { inviteTtlMinutes: 0, singleUseInvite: false, pendingLimit: 8, clearPendingOnRotateOrDisable: true } },
    async mutate(operations, revision) {
      calls.push({ operations, revision })
      for (const operation of operations) this.state.value[operation.path[0]] = operation.value
      this.state.revision += 1
      return true
    },
  }
  const view = mount(ui.InvitationSettingsPage, { t: key => key, form })
  let tree = view.render()
  assert.equal(hosts(tree, 'NativeButton')[0].props.disabled, true)
  const input = hosts(tree, 'Input')[0]
  input.props.onChange({ target: { value: '43201' } })
  tree = view.render()
  assert.equal(hosts(tree, 'NativeButton')[0].props.disabled, true)
  assert.match(visibleText(tree), /settingsInvalid/)
  hosts(tree, 'Input')[0].props.onChange({ target: { value: '60' } })
  tree = view.render()
  hosts(tree, 'NativeSwitch')[0].props.onChange(true)
  tree = view.render()
  assert.equal(hosts(tree, 'NativeButton')[0].props.disabled, false)
  await hosts(tree, 'NativeButton')[0].props.onClick()
  await flush()
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ revision: 4, operations: [
    { op: 'set', path: ['inviteTtlMinutes'], value: 60 },
    { op: 'set', path: ['singleUseInvite'], value: true },
  ] }])
  tree = view.render()
  assert.match(visibleText(tree), /settingsSaved/)
  assert.equal(hosts(tree, 'NativeButton')[0].props.disabled, true)
  // A saved non-default configuration can still be reset to defaults.
  assert.equal(hosts(tree, 'NativeButton')[1].props.disabled, false)
  assert.equal(hosts(tree, 'NativeButton')[2].props.disabled, true)
  view.unmount()
})

test('a conflicting save keeps the edits for review', async () => {
  const form = {
    state: { status: 'ready', writable: true, revision: 2, value: { inviteTtlMinutes: 0, singleUseInvite: false, pendingLimit: 8, clearPendingOnRotateOrDisable: true } },
    async mutate() { return false },
  }
  const view = mount(ui.InvitationSettingsPage, { t: key => key, form })
  let tree = view.render()
  hosts(tree, 'NativeSwitch')[0].props.onChange(true)
  tree = view.render()
  await hosts(tree, 'NativeButton')[0].props.onClick()
  await flush()
  tree = view.render()
  assert.match(visibleText(tree), /settingsRejected/)
  assert.equal(hosts(tree, 'NativeSwitch')[0].props.checked, true)
  assert.equal(hosts(tree, 'NativeButton')[0].props.disabled, false)
  view.unmount()
})

test('restore defaults stages every default and saves only after confirmation', async () => {
  const calls = []
  const form = {
    state: { status: 'ready', writable: true, revision: 6, value: { inviteTtlMinutes: 60, singleUseInvite: true, pendingLimit: 5, clearPendingOnRotateOrDisable: false } },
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
  await button(tree, 'settingsRestoreDefaults').props.onClick()
  await flush()
  tree = view.render()
  assert.deepEqual(hosts(tree, 'Input').map(node => node.props.value), ['0', '8'])
  assert.deepEqual(hosts(tree, 'NativeSwitch').map(node => node.props.checked), [false, true])
  assert.match(visibleText(tree), /settingsDefaultsStaged/)
  assert.equal(calls.length, 0)
  assert.equal(button(tree, 'settingsSave').props.disabled, false)
  await button(tree, 'settingsSave').props.onClick()
  await flush()
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ revision: 6, operations: [
    { op: 'set', path: ['inviteTtlMinutes'], value: 0 },
    { op: 'set', path: ['singleUseInvite'], value: false },
    { op: 'set', path: ['pendingLimit'], value: 8 },
    { op: 'set', path: ['clearPendingOnRotateOrDisable'], value: true },
  ] }])
  tree = view.render()
  assert.match(visibleText(tree), /settingsSaved/)
  assert.equal(button(tree, 'settingsRestoreDefaults').props.disabled, true)
  view.unmount()
})

test('management uses a shell drawer and settings uses the native row-config page slot', () => {
  assert.match(source, /name: 'shell\.overlay',\s+id: `\$\{PANEL_ID\}:management-drawer`/)
  assert.match(source, /name: 'plugins\.row\.config',\s+key: `\$\{PANEL_ID\}#\$\{PANEL_ID}`/)
  assert.match(source, /justifyContent: 'flex-end'/)
  assert.match(source, /onClick: event => \{\s+if \(event\.target === event\.currentTarget\) setManagementDrawer\(false\)/)
  assert.match(source, /event\.key === 'Escape'/)
  assert.match(source, /document\.body\.style\.overflow = 'hidden'/)
  assert.match(source, /if \(previous instanceof HTMLElement && previous\.isConnected\) previous\.focus/)
  assert.match(source, /setManagementDrawer\(true, mode => \{\s+setListenerMode\(mode\);\s+setDialog\('listener'\)/)
  assert.doesNotMatch(source, /\[tab, setTab\]|renderManageTab|setTab\('manage'\)/)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// DSH 0.3 no longer ships registerExternalSession and is packed inside app.asar. These tests load the
// real client bundle with a small DSH 0.3 service fixture to prove the runtime adapter still gives
// the native conversation UI an external event source, model picker, workspace selection and a
// read-only composer block.
const clientSource = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')

function createStore(initial) {
  let state = initial
  const listeners = new Set()
  return {
    getSnapshot: () => state,
    subscribe: listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(next) {
      state = next
      for (const listener of [...listeners]) listener()
    },
    update(fn) {
      const next = { ...state }
      fn(next)
      this.set(next)
    },
  }
}

function loadHarness() {
  let loaded
  const sandbox = {
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    performance,
    crypto: globalThis.crypto,
    AbortController, AbortSignal, URL, URLSearchParams,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: {
      addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', hidden: false,
      body: { appendChild() {}, removeChild() {} },
      createElement: () => ({
        style: {}, setAttribute() {}, select() {}, setSelectionRange() {}, remove() {}, focus() {},
      }),
      execCommand: () => true,
      baseURI: 'http://localhost/',
    },
    navigator: { locks: undefined, clipboard: undefined },
    fetch: async () => ({
      ok: true,
      json: async () => ({
        ok: true,
        data: { listening: null, hosted: [], joined: [], requests: [], devices: [], prompts: [], readMarks: [] },
      }),
    }),
    location: { origin: 'http://localhost', href: 'http://localhost/' },
  }
  sandbox.window = sandbox
  sandbox.globalThis = sandbox
  sandbox.window.__ModuleLoader__ = { load(def) { loaded = def } }
  sandbox.window.crypto = globalThis.crypto
  sandbox.window.setInterval = () => 1
  sandbox.window.clearInterval = () => {}
  sandbox.window.setTimeout = setTimeout
  sandbox.window.clearTimeout = clearTimeout
  sandbox.window.addEventListener = () => {}
  sandbox.window.removeEventListener = () => {}
  sandbox.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  vm.runInNewContext(clientSource, sandbox, { filename: 'client.js' })
  assert.ok(loaded, 'client module must register with the DSH module loader')

  const fakeReact = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    Fragment: Symbol('Fragment'),
    useEffect() {}, useLayoutEffect() {}, useMemo: fn => fn(), useRef: value => ({ current: value }),
    useState: value => [value, () => {}],
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  }
  const blocks = new Map()
  const conversation = {
    blocks: {
      set(id, block) {
        if (block === undefined) blocks.delete(id)
        else blocks.set(id, block)
      },
    },
  }
  const runtime = {
    createScope(_rootCtx, id) {
      const scopeCtx = {
        __sessionId: id,
        get(name) { return name === 'conversation' ? conversation : undefined },
        effect(cb) { return cb() },
      }
      return { fiber: { dispose: () => Promise.resolve() }, ctx: scopeCtx }
    },
    scopeOf(ctx) { return ctx?.__sessionId },
  }
  const fakeRequire = specifier => {
    if (specifier === 'react') return fakeReact
    if (specifier === '@deepseek-ai/dsh-client-ui-primitives') {
      return { Button: () => null, Input: () => null, Modal: () => null, Switch: () => null }
    }
    if (specifier === '@deepseek-ai/cordis') return { symbols: { original: Symbol.for('dsh.original') } }
    if (specifier === '@deepseek-ai/dsh-api-session-controller') return runtime
    return {}
  }

  const list = createStore({ ids: [], byId: {}, phase: 'ready', projectionsBySession: {} })
  let listNotifications = 0
  list.subscribe(() => { listNotifications += 1 })
  const sessions = {
    closed: false,
    rootCtx: {},
    list,
    manager: { sessions: new Map() },
    retain() { throw new Error('host retain fallback') },
    retainInfo() {
      return { getSnapshot: () => ({ referenceCount: 0, retainedBy: {} }), subscribe: () => () => {} }
    },
    binding() { return undefined },
    scope() { return undefined },
    sessionOf() { return undefined },
    subagentAddress() { return undefined },
    refreshProjections() { return Promise.resolve() },
    fork() { return Promise.resolve({ ok: true }) },
  }
  const selection = createStore({})
  let panelSelections = 0
  const workspace = {
    lifetime: new AbortController(),
    mainReference: undefined,
    selection,
    ctx: { layout: { selectPanel() { panelSelections += 1 } } },
    openSession(target) { workspace.fallbackOpened = target },
  }
  const modelDirectories = { directoryFor(id) { return { fallback: id } } }
  const remoteAccess = {
    source() { return { getSnapshot: () => true, subscribe: () => () => {} } },
    whenResourceAccess(_kind, _id, _action, callback) { callback(); return () => {} },
  }
  const services = {
    sessions, uiWorkspace: workspace, modelDirectories, remoteAccess,
    layout: { selectPanel() {} },
  }
  const ctx = {
    locale: {
      bind: () => key => key === 'sharedReadOnlyReason' ? '只读共享对话' : key,
      register: () => () => {},
      subscribe: () => () => {},
      resolveText: value => value,
    },
    effect(cb) { return cb() },
    get(name) { return services[name] },
    inject(_deps, cb) { return cb(ctx) },
    slots: { inject(_name, cb) { cb(); return () => {} }, register() { return () => {} } },
    layout: { selectPanel() {}, beginNavigation() { return new AbortController().signal } },
  }
  const plugin = loaded.factory(fakeRequire)
  plugin.apply(ctx)
  return {
    sessions, workspace, modelDirectories, remoteAccess, blocks,
    listNotifications: () => listNotifications,
    panelSelections: () => panelSelections,
  }
}

function externalSource(id, overrides = {}) {
  const watchQueue = []
  let watchWake
  const calls = { prompts: [] }
  const source = {
    sessionId: id,
    title: overrides.title ?? 'Test room',
    owner: 'room-1',
    readOnly: false,
    async open() {
      return {
        entries: [{
          type: 'event',
          event: {
            type: 'user/message', seq: 1, time: 1, surfaceOp: 'append',
            data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'hi' }] },
          },
        }],
        hasMore: false,
        nextCursor: null,
      }
    },
    async loadOlder() { return { entries: [], hasMore: false, nextCursor: null } },
    mergePages: (older, current) => [...older, ...current],
    async *watch(signal) {
      while (!signal.aborted) {
        if (watchQueue.length === 0) await new Promise(resolve => { watchWake = resolve })
        while (watchQueue.length) yield watchQueue.shift()
      }
    },
    async models() {
      return {
        groups: [{ id: 'p', name: 'P', models: [{ id: 'm', name: 'M' }] }],
        current: { provider: 'p', model: 'm' },
      }
    },
    async selectModel(selection) {
      return {
        groups: [{ id: 'p', name: 'P', models: [{ id: 'm2', name: 'M2' }] }],
        current: selection,
      }
    },
    async prompt(text, requestId) {
      calls.prompts.push({ text, requestId })
      return { ok: true, value: { accepted: true } }
    },
    ...overrides,
  }
  return {
    source,
    calls,
    push(update) { watchQueue.push(update); watchWake?.() },
  }
}

test('DSH 0.3 adapter registers an external session, streams and settles it, and removes it', async () => {
  const harness = loadHarness()
  const { sessions, listNotifications } = harness
  const fixture = externalSource('shared:test')
  const registration = sessions.registerExternalSession(fixture.source)
  assert.equal(listNotifications() > 0, true, 'pre-existing list subscribers must be notified')
  assert.equal(sessions.list.getSnapshot().byId['shared:test'].external, true)

  const reference = sessions.retain('shared:test', { source: 'mainView', facets: { conversation: true } })
  await reference.ready
  assert.equal(sessions.retainInfo('shared:test').getSnapshot().retainedBy.mainView, 1)
  const binding = sessions.binding('shared:test')
  assert.equal(binding.session.sessionId, 'shared:test')
  assert.equal(sessions.scope('shared:test').__sessionId, 'shared:test')
  assert.equal(binding.eventSource.getSnapshot().entries.length, 1)

  let accepted = 0
  const submission = binding.session.beginSubmission({
    mode: 'queue', text: 'hello', attachments: [], onAccept: () => { accepted += 1 },
  })
  const result = await binding.session.prompt([{ type: 'text', text: 'hello' }], 'queue', undefined, submission.requestId)
  assert.equal(result.ok, true)
  assert.equal(accepted, 1)
  assert.equal(fixture.calls.prompts[0].text, 'hello')

  fixture.push({ kind: 'stream', frame: { type: 'start', attemptId: 'a1', startedAfterSeq: 1, turn: 1, step: 1 } })
  fixture.push({ kind: 'stream', frame: { type: 'chunk', attemptId: 'a1', time: 5, chunk: { type: 'text-delta', text: 'partial' } } })
  await new Promise(resolve => setTimeout(resolve, 10))
  let entries = binding.eventSource.getSnapshot().entries
  assert.equal(entries.some(entry => entry.type === 'transient' && entry.event.data.chunk.text === 'partial'), true)

  fixture.push({
    kind: 'append',
    entries: [{
      type: 'event',
      event: {
        type: 'assistant/message', seq: 2, time: 6, surfaceOp: 'append',
        data: { turn: 1, step: 1, message: { role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: 'final' }] }, stream: [] },
      },
    }],
    running: false,
  })
  await new Promise(resolve => setTimeout(resolve, 10))
  entries = binding.eventSource.getSnapshot().entries
  assert.equal(entries.some(entry => entry.type === 'transient'), false)
  assert.equal(entries.some(entry => entry.type === 'event' && entry.event.type === 'assistant/message'), true)

  reference.release()
  registration.unregister()
  assert.equal(sessions.list.getSnapshot().byId['shared:test'], undefined)
})

test('DSH 0.3 adapter connects workspace, model directory, and access controls', async () => {
  const harness = loadHarness()
  const { sessions, workspace, modelDirectories, remoteAccess, panelSelections, blocks } = harness
  const fixture = externalSource('shared:test')
  const registration = sessions.registerExternalSession(fixture.source)
  const reference = sessions.retain('shared:test', { source: 'mainView', facets: { conversation: true } })
  await reference.ready

  workspace.openSession('shared:test')
  assert.equal(workspace.mainReference.sessionId, 'shared:test')
  assert.equal(panelSelections(), 1)
  assert.deepEqual(workspace.selection.getSnapshot(), {}, 'external ids must not persist into the local selection')

  const directory = modelDirectories.directoryFor('shared:test')
  assert.equal(directory.fallback, undefined)
  await directory.load()
  assert.equal(directory.store.getSnapshot().current.model, 'm')
  const selected = await directory.select({ provider: 'p', model: 'm2' })
  assert.equal(selected.ok, true)
  assert.equal(directory.store.getSnapshot().current.model, 'm2')

  assert.equal(remoteAccess.source('session', 'shared:test', 'session/prompt').getSnapshot(), true)
  assert.equal(remoteAccess.source('session', 'shared:test', 'session/fork').getSnapshot(), false)
  assert.equal(blocks.has('shared:test'), false)

  workspace.closeSession('shared:test')
  reference.release()
  registration.unregister()
})

test('DSH 0.3 adapter blocks the composer and preserves read-only access', async () => {
  const harness = loadHarness()
  const { sessions, remoteAccess, blocks } = harness
  const fixture = externalSource('shared:readonly', {
    title: 'Read only',
    readOnly: true,
    async *watch(signal) {
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    },
  })
  const registration = sessions.registerExternalSession(fixture.source)
  const reference = sessions.retain('shared:readonly', { source: 'mainView', facets: { conversation: true } })
  await reference.ready
  assert.equal(blocks.get('shared:readonly')?.reason, '只读共享对话')
  assert.equal(remoteAccess.source('session', 'shared:readonly', 'session/prompt').getSnapshot(), false)
  const binding = sessions.binding('shared:readonly')
  assert.throws(() => binding.session.beginSubmission({ mode: 'queue', text: 'x', attachments: [] }))

  reference.release()
  registration.unregister()
  assert.equal(blocks.has('shared:readonly'), false)
})

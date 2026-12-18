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
  // Mirror UiWorkspaceService's native replaceMain/recentViews protocol. The adapter must
  // let this flow run instead of keeping its own mainReference-only version.
  const recentViews = {
    current: undefined,
    order: [],
    held: new Map(),
    syncing: false,
    requests: 0,
    start() {
      this.stop = list.subscribe(() => this.sync())
      return this.stop
    },
    show(sessionId) {
      const previous = this.current
      if (previous !== undefined && previous !== sessionId) {
        this.order = [previous, ...this.order.filter(id => id !== previous)]
      }
      if (sessionId !== undefined) this.order = this.order.filter(id => id !== sessionId)
      this.current = sessionId
      this.sync()
    },
    sync() {
      this.requests += 1
      if (this.syncing) return
      this.syncing = true
      try {
        let handled
        do {
          handled = this.requests
          const { byId } = sessions.list.getSnapshot()
          const wanted = new Set(this.order.filter(id => id !== this.current && byId[id] !== undefined && byId[id].blank !== true))
          for (const sessionId of wanted) {
            if (this.held.has(sessionId)) continue
            try {
              this.held.set(sessionId, sessions.retain(sessionId, { source: 'recentViews' }))
            } catch {
              this.order = this.order.filter(id => id !== sessionId)
              this.requests += 1
            }
          }
          for (const [sessionId, reference] of [...this.held]) {
            if (wanted.has(sessionId)) continue
            this.held.delete(sessionId)
            reference.release()
          }
        } while (this.requests !== handled)
      } finally {
        this.syncing = false
      }
    },
  }
  recentViews.start()
  const workspace = {
    lifetime: new AbortController(),
    mainReference: undefined,
    sessions,
    selection,
    recentViews,
    ctx: { layout: { selectPanel() { panelSelections += 1 } } },
    openSession(target) { this.replaceMain(target, this.lifetime.signal, 'reveal') },
    clearMain() {
      const previous = this.mainReference
      this.mainReference = undefined
      this.selection.set({})
      this.recentViews.show(undefined)
      previous?.release()
      this.ctx.layout.selectPanel(null)
    },
    replaceMain(target, signal, panel, beforeOpen) {
      signal.throwIfAborted()
      const reference = this.sessions.retain(target, { source: 'mainView', facets: { conversation: true } })
      try {
        signal.throwIfAborted()
        beforeOpen?.(reference.sessionId)
        if (signal.aborted) { reference.release(); return }
        const subagentAddress = typeof target === 'string' ? this.sessions.subagentAddress(reference.sessionId) : target
        this.selection.set({
          sessionId: reference.sessionId,
          ...(subagentAddress === undefined ? {} : { subagentAddress }),
        })
      } catch (error) {
        reference.release()
        throw error
      }
      const previous = this.mainReference
      this.mainReference = reference
      this.recentViews.show(reference.sessionId)
      previous?.release()
      if (panel === 'reveal') this.ctx.layout.selectPanel(null)
    },
  }
  const modelDirectories = { directoryFor(id) { return { fallback: id } } }
  const commandCalls = { ensureReady: [], warm: [], refresh: [] }
  const commandUi = {
    directory: {
      ensureReady(sessionId) {
        commandCalls.ensureReady.push(sessionId)
        return Promise.resolve([{ name: 'compact' }])
      },
      warm(sessionId) { commandCalls.warm.push(sessionId) },
      refresh(sessionId) { commandCalls.refresh.push(sessionId) },
    },
  }
  const whenCalls = []
  const remoteAccess = {
    source() { return { getSnapshot: () => true, subscribe: () => () => {} } },
    whenResourceAccess(kind, id, action, callback) {
      whenCalls.push({ kind, id, action })
      callback()
      return () => {}
    },
  }
  const services = {
    sessions, uiWorkspace: workspace, modelDirectories, remoteAccess, commandUi,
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
    sessions, workspace, recentViews, modelDirectories, remoteAccess, commandUi, commandCalls, whenCalls, blocks,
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
  assert.equal(sessions.list.getSnapshot().ids.includes('shared:test'), true)

  const reference = sessions.retain('shared:test', { source: 'mainView', facets: { conversation: true } })
  await reference.ready
  assert.equal(sessions.retainInfo('shared:test').getSnapshot().retainedBy.mainView, 1)
  const binding = sessions.binding('shared:test')
  assert.equal(binding.session.sessionId, 'shared:test')
  assert.equal(sessions.scope('shared:test').__sessionId, 'shared:test')
  assert.equal(binding.eventSource.getSnapshot().entries.length, 1)
  assert.equal(JSON.stringify(binding.session.projections.faceOf('modelSelection').getSnapshot()), JSON.stringify({ lastUsed: null, next: null }))
  assert.equal(JSON.stringify(binding.session.projections.faceOf('inbox').getSnapshot()), JSON.stringify({ 'next-turn': [], 'next-step': [] }))

  let accepted = 0
  let retired = []
  const submission = binding.session.beginSubmission({
    mode: 'queue', text: 'hello', attachments: [],
    onAccept: () => { accepted += 1 },
    onRetire: settlement => { retired.push(settlement) },
  })
  const result = await binding.session.prompt([{ type: 'text', text: 'hello' }], 'queue', undefined, submission.requestId)
  assert.equal(result.ok, true)
  assert.equal(accepted, 1)
  assert.equal(fixture.calls.prompts[0].text, 'hello')
  assert.equal(retired.length, 0)
  const abandoned = binding.session.beginSubmission({
    mode: 'queue', text: 'discard', attachments: [],
    onAccept: () => { throw new Error('an abandoned submission must not be accepted') },
    onRetire: settlement => { retired.push(settlement) },
  })
  abandoned.abandon()
  assert.equal(retired.length, 1)
  assert.equal(retired[0].reason, 'failed')
  const originalPrompt = fixture.source.prompt
  fixture.source.prompt = async () => ({ ok: false, error: { code: 'shared/denied', message: 'no' } })
  const failedRetired = []
  const failedSubmission = binding.session.beginSubmission({
    mode: 'queue', text: 'reject', attachments: [],
    onAccept: () => { throw new Error('a failed submission must not be accepted') },
    onRetire: settlement => { failedRetired.push(settlement) },
  })
  const failedResult = await binding.session.prompt(
    [{ type: 'text', text: 'reject' }], 'queue', undefined, failedSubmission.requestId,
  )
  fixture.source.prompt = originalPrompt
  assert.equal(failedResult.ok, false)
  assert.equal(failedRetired.length, 1)
  assert.equal(failedRetired[0].reason, 'failed')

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
  assert.equal(sessions.list.getSnapshot().ids.includes('shared:test'), false)
})

test('DSH 0.3 adapter connects workspace, model directory, and access controls', async () => {
  const harness = loadHarness()
  const { sessions, workspace, recentViews, modelDirectories, remoteAccess, commandUi, commandCalls, whenCalls,
    panelSelections, blocks } = harness
  const fixture = externalSource('shared:test')
  const registration = sessions.registerExternalSession(fixture.source)
  const localRow = { id: 'local:1', title: 'Local', displayTitle: 'Local', running: false, retainedBy: {}, blank: false, updatedAt: 1 }
  // A host list refresh carrying both a native and a stale external id must keep the
  // native id and let the overlay rebuild the external row from its own registry.
  sessions.list.set({
    ids: ['local:1', 'shared:test'],
    byId: { 'local:1': localRow, 'shared:test': { id: 'shared:test', title: 'stale' } },
    phase: 'ready',
    projectionsBySession: {},
  })
  assert.equal([...sessions.list.getSnapshot().ids].join(','), 'local:1,shared:test')
  assert.equal(sessions.list.getSnapshot().byId['shared:test'].external, true)
  assert.equal(sessions.list.getSnapshot().byId['shared:test'].title, 'Test room')
  workspace.openSession('shared:test')
  assert.equal(workspace.mainReference.sessionId, 'shared:test')
  await workspace.mainReference.ready
  assert.equal(panelSelections(), 1)
  assert.deepEqual(workspace.selection.getSnapshot(), { sessionId: 'shared:test' })

  const directory = modelDirectories.directoryFor('shared:test')
  assert.equal(directory.fallback, undefined)
  await directory.load()
  assert.equal(directory.store.getSnapshot().current.model, 'm')
  const selected = await directory.select({ provider: 'p', model: 'm2' })
  assert.equal(selected.ok, true)
  assert.equal(directory.store.getSnapshot().current.model, 'm2')
  assert.equal(JSON.stringify(sessions.binding('shared:test').session.projections.faceOf('modelSelection').getSnapshot()), JSON.stringify({
    lastUsed: { provider: 'p', model: 'm2' },
    next: { provider: 'p', model: 'm2' },
  }))

  assert.equal(remoteAccess.source('session', 'shared:test', 'session/prompt').getSnapshot(), true)
  assert.equal(remoteAccess.source('session', 'shared:test', 'session/fork').getSnapshot(), false)
  let allowedRuns = 0
  let deniedRuns = 0
  remoteAccess.whenResourceAccess('session', 'shared:test', 'session/prompt', () => { allowedRuns += 1 })
  remoteAccess.whenResourceAccess('session', 'shared:test', 'session/fork', () => { deniedRuns += 1 })
  assert.equal(allowedRuns, 1)
  assert.equal(deniedRuns, 0)
  assert.deepEqual(whenCalls, [], 'external access decisions must not wait for a local host grant')

  assert.equal((await commandUi.directory.ensureReady('shared:test')).length, 0)
  commandUi.directory.warm('shared:test')
  commandUi.directory.refresh('shared:test')
  assert.deepEqual(commandCalls.ensureReady, [], 'external command lookups must not hit the local host')
  assert.deepEqual(commandCalls.warm, [], 'external command warmups must not hit the local host')
  assert.deepEqual(commandCalls.refresh, [], 'external command refreshes must not hit the local host')
  assert.equal((await commandUi.directory.ensureReady('local:1'))[0].name, 'compact')
  commandUi.directory.warm('local:1')
  assert.deepEqual(commandCalls.warm, ['local:1'])
  assert.equal(blocks.has('shared:test'), false)

  registration.unregister()
  assert.deepEqual(workspace.selection.getSnapshot(), {})
  assert.equal(workspace.mainReference, undefined)
  assert.equal(recentViews.held.size, 0)
  assert.equal(sessions.retainInfo('shared:test').getSnapshot().referenceCount, 0)
})

test('DSH native workspace switches external conversations back and forth without stale state', async () => {
  const harness = loadHarness()
  const { sessions, workspace, recentViews } = harness
  const a = externalSource('shared:a', { title: 'Room A' })
  const b = externalSource('shared:b', { title: 'Room B' })
  const registrationA = sessions.registerExternalSession(a.source)
  const registrationB = sessions.registerExternalSession(b.source)
  // Keep the external retention observables: once an id is unregistered, the public
  // lookup correctly falls back to the native controller, which never knew this id.
  const retainedA = sessions.retainInfo('shared:a')
  const retainedB = sessions.retainInfo('shared:b')
  const snapshot = id => (id === 'shared:a' ? retainedA : retainedB).getSnapshot()

  workspace.openSession('shared:a')
  await workspace.mainReference.ready
  assert.equal(workspace.mainReference.sessionId, 'shared:a')
  assert.deepEqual(workspace.selection.getSnapshot(), { sessionId: 'shared:a' })
  assert.equal(snapshot('shared:a').retainedBy.mainView, 1)
  assert.equal(snapshot('shared:a').retainedFacets.conversation, 1)
  assert.equal(recentViews.current, 'shared:a')
  assert.equal(recentViews.held.size, 0)

  workspace.openSession('shared:b')
  await workspace.mainReference.ready
  assert.equal(workspace.mainReference.sessionId, 'shared:b')
  assert.deepEqual(workspace.selection.getSnapshot(), { sessionId: 'shared:b' })
  assert.equal(snapshot('shared:b').retainedBy.mainView, 1)
  assert.equal(snapshot('shared:b').retainedFacets.conversation, 1)
  assert.equal(snapshot('shared:a').retainedBy.mainView ?? 0, 0)
  assert.equal(snapshot('shared:a').retainedBy.recentViews, 1)
  assert.equal(recentViews.current, 'shared:b')
  assert.deepEqual([...recentViews.held.keys()], ['shared:a'])

  // Returning must promote A back to the main view and move B to the recent history.
  // Releasing A before it is retained by recentViews would dispose its scope.
  workspace.openSession('shared:a')
  await workspace.mainReference.ready
  assert.equal(workspace.mainReference.sessionId, 'shared:a')
  assert.deepEqual(workspace.selection.getSnapshot(), { sessionId: 'shared:a' })
  assert.equal(snapshot('shared:a').retainedBy.mainView, 1)
  assert.equal(snapshot('shared:a').retainedBy.recentViews ?? 0, 0)
  assert.equal(snapshot('shared:a').retainedFacets.conversation, 1)
  assert.equal(snapshot('shared:b').retainedBy.mainView ?? 0, 0)
  assert.equal(snapshot('shared:b').retainedBy.recentViews, 1)
  assert.equal(sessions.binding('shared:a').eventSource.getSnapshot().entries.length, 1)
  assert.equal(sessions.binding('shared:b').eventSource.getSnapshot().entries.length, 1)
  assert.equal(recentViews.current, 'shared:a')
  assert.deepEqual([...recentViews.held.keys()], ['shared:b'])

  // Leaving the shared workspace removes its row and releases both the main view
  // and the temporary recent-view entry DSH created while switching away.
  registrationA.unregister()
  assert.equal(workspace.mainReference, undefined)
  assert.deepEqual(workspace.selection.getSnapshot(), {})
  assert.equal(recentViews.current, undefined)
  assert.deepEqual([...recentViews.held.keys()], ['shared:b'], 'unregistering A must not close B')
  assert.equal(snapshot('shared:a').referenceCount, 0)
  assert.equal(snapshot('shared:b').referenceCount, 1)
  assert.equal(snapshot('shared:b').retainedBy.recentViews, 1)
  assert.equal(sessions.list.getSnapshot().byId['shared:a'], undefined)
  assert.equal(sessions.binding('shared:a'), undefined)
  assert.equal(sessions.list.getSnapshot().byId['shared:b']?.external, true)
  registrationB.unregister()
  assert.equal(recentViews.held.size, 0)
  assert.equal(snapshot('shared:b').referenceCount, 0)
  assert.equal(sessions.list.getSnapshot().byId['shared:b'], undefined)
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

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
    btoa: value => Buffer.from(value, 'binary').toString('base64'),
    atob: value => Buffer.from(value, 'base64').toString('binary'),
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
  const triggerSources = []
  const slotRegistrations = []
  const inputTriggers = {
    registerSource(source) { triggerSources.push(source); return () => triggerSources.splice(triggerSources.indexOf(source), 1) },
  }
  const remoteAccess = {
    source() { return { getSnapshot: () => true, subscribe: () => () => {} } },
    whenResourceAccess(kind, id, action, callback) {
      whenCalls.push({ kind, id, action })
      callback()
      return () => {}
    },
  }
  // DSH 0.4's composer stages ordinary image drafts through ctx.fileUpload before prompting.
  // Local sessions must still reach the real uploader; shared external sessions must not.
  const fileUploadCalls = { uploadImage: [], upload: [] }
  const fileUpload = {
    async uploadImage(sessionId, data, mediaType, name) {
      fileUploadCalls.uploadImage.push({ sessionId, mediaType, name, bytes: data.size })
      return { ok: true, value: { receiptId: 'local-image-receipt' } }
    },
    async upload(sessionId, data, name) {
      fileUploadCalls.upload.push({ sessionId, name, bytes: data.size ?? data.byteLength ?? 0 })
      return { ok: true, value: { receiptId: 'local-file-receipt' } }
    },
  }
  const services = {
    sessions, uiWorkspace: workspace, modelDirectories, remoteAccess, commandUi, inputTriggers,
    fileUpload,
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
    slots: {
      inject(_name, cb) { cb(); return () => {} },
      register(definition, render) { slotRegistrations.push({ definition, render }); return () => {} },
    },
    layout: { selectPanel() {}, beginNavigation() { return new AbortController().signal } },
    configForms: { get() { return { native: true } } },
  }
  const plugin = loaded.factory(fakeRequire)
  plugin.apply(ctx)
  return {
    sessions, workspace, recentViews, modelDirectories, remoteAccess, commandUi, commandCalls, whenCalls, blocks, triggerSources, slotRegistrations,
    fileUpload, fileUploadCalls,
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
  assert.equal(JSON.stringify(binding.session.getSnapshot().pendingSubmissions), '[]', 'older hosts must keep the original silent submission behavior')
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

test('DSH native queue candidates appear after acceptance, yield to the real row, and never flash on failure', async () => {
  const harness = loadHarness()
  const plain = value => JSON.parse(JSON.stringify(value))
  const operations = []
  let shouldFail = false
  const fixture = externalSource('shared:queue', {
    async open() { return { entries: [], hasMore: false, nextCursor: null, running: true } },
    async updateQueue(itemId, action) {
      operations.push({ itemId, action })
      if (shouldFail) return { ok: false, error: { code: 'shared/queue-failed', message: 'This waiting message is no longer available.' } }
      return { ok: true, value: { accepted: true } }
    },
  })
  const registration = harness.sessions.registerExternalSession(fixture.source)
  const reference = harness.sessions.retain('shared:queue', { source: 'mainView', facets: { conversation: true } })
  try {
    await reference.ready
    const session = harness.sessions.binding('shared:queue').session
    const inbox = () => session.projections.faceOf('inbox').getSnapshot()
    assert.deepEqual(plain(inbox()), { 'next-turn': [], 'next-step': [] })
    assert.deepEqual(plain(session.getSnapshot().pendingSubmissions), [])

    let accepted = 0
    const retired = []
    const submission = session.beginSubmission({
      mode: 'queue', text: '先等一下', attachments: [], time: 10,
      onAccept: () => { accepted += 1 },
      onRetire: value => { retired.push(value) },
    })
    assert.equal(submission.requestId.length > 0, true)
    assert.deepEqual(plain(session.getSnapshot().pendingSubmissions), [], 'there must be no visual flash before the host accepts the text')
    const result = await session.prompt([{ type: 'text', text: '先等一下' }], 'queue', undefined, submission.requestId)
    assert.equal(result.ok, true)
    assert.equal(accepted, 1)
    assert.deepEqual(plain(session.getSnapshot().pendingSubmissions.map(item => ({
      requestId: item.requestId, placement: item.placement, text: item.text, attachments: item.attachments,
    }))), [{ requestId: submission.requestId, placement: 'queued', text: '先等一下', attachments: [] }])
    assert.equal(retired.length, 0)
    assert.deepEqual(plain(inbox()), { 'next-turn': [], 'next-step': [] })

    fixture.push({
      kind: 'native-projection',
      running: true,
      inbox: {
        'next-turn': [{ id: 'queued-row', time: 10, source: { kind: 'user', rpcId: submission.requestId }, content: [{ type: 'text', text: '先等一下' }] }],
        'next-step': [],
      },
    })
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.equal(inbox()['next-turn'][0].id, 'queued-row', 'the host durable row must replace the temporary candidate')
    assert.deepEqual(plain(session.getSnapshot().pendingSubmissions), [], 'the temporary candidate must retire after the real row is projected')
    assert.equal(retired.length, 1)
    assert.equal(retired[0].reason, 'observed')

    const edited = { kind: 'edit', content: [{ type: 'text', text: '改好的内容' }] }
    assert.deepEqual(plain(await session.updateQueue('queued-row', edited)), { ok: true, value: { accepted: true } })
    assert.deepEqual(operations.at(-1), { itemId: 'queued-row', action: edited })

    let failedAccepted = 0
    const failedRetired = []
    const originalPrompt = fixture.source.prompt
    fixture.source.prompt = async () => ({ ok: false, error: { code: 'shared/denied', message: 'no' } })
    const failed = session.beginSubmission({
      mode: 'queue', text: '不会发出去', attachments: [],
      onAccept: () => { failedAccepted += 1 },
      onRetire: value => { failedRetired.push(value) },
    })
    const failedResult = await session.prompt([{ type: 'text', text: '不会发出去' }], 'queue', undefined, failed.requestId)
    fixture.source.prompt = originalPrompt
    assert.equal(failedResult.ok, false)
    assert.equal(failedAccepted, 0)
    assert.deepEqual(plain(session.getSnapshot().pendingSubmissions), [])
    assert.deepEqual(failedRetired.map(item => item.reason), ['failed'])

    shouldFail = true
    assert.equal((await session.updateQueue('gone', { kind: 'remove' })).ok, false)
    assert.deepEqual(operations.at(-1), { itemId: 'gone', action: { kind: 'remove' } })
    assert.deepEqual(retired.map(item => item.reason), ['observed'])
  } finally {
    reference.release()
    registration.unregister()
  }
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

test('the native slash menu receives a separate workspace-skill source without replacing local skills', async () => {
  const harness = loadHarness()
  const source = harness.triggerSources.find(item => item.name === 'shared-workspace-skills')
  assert.ok(source, 'shared DSH must register the host skills with inputTriggers')
  assert.equal(source.trigger, '/')
  assert.equal(harness.triggerSources.some(item => item.name === 'skill'), false, 'the host registers built-in/local sources')
  assert.deepEqual(Array.from(await source.candidates({ sessionId: 'shared:test' }, { query: '' })), [])
  assert.deepEqual(Array.from(source.lexicon({ sessionId: 'shared:test' })), [])
  assert.equal(source.onPick({ candidate: { name: 'writing' } }).text, '/writing ')
  const stop = source.subscribeLexicon({ sessionId: 'shared:test' }, () => {})
  assert.equal(typeof stop, 'function')
  stop()
  source.warm({ sessionId: 'shared:test' })
})

function nativeSourceFixture(id) {
  const updates = []
  let wake
  let starts = 0
  let closes = 0
  const { source } = externalSource(id, {
    async *watch(signal) {
      starts += 1
      const stopped = new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
      try {
        while (!signal.aborted) {
          if (updates.length === 0) await Promise.race([new Promise(resolve => { wake = resolve }), stopped])
          while (updates.length > 0 && !signal.aborted) yield updates.shift()
        }
      } finally {
        closes += 1
      }
    },
  })
  return {
    source,
    push(update) { updates.push(update); wake?.() },
    state: () => ({ starts, closes }),
  }
}

async function waitFor(check, label) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  assert.fail(`timed out waiting for ${label}`)
}

test('DSH native assistant stream keeps tool events, streams live chunks and settles the durable reply', async () => {
  const harness = loadHarness()
  const { sessions } = harness
  const fixture = nativeSourceFixture('shared:native')
  const registration = sessions.registerExternalSession(fixture.source)
  const reference = sessions.retain('shared:native', { source: 'mainView', facets: { conversation: true } })
  await reference.ready
  await waitFor(() => fixture.state().starts === 1, 'native watch to start')
  const event = (seq, type, data = {}, extra = {}) => ({
    type: 'event', event: { type, seq, time: seq, surfaceOp: 'append', data, ...extra },
  })
  const opening = {
    type: 'snapshot', cursor: 10, hasMore: false, running: true,
    records: [
      event(9, 'user/message', { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '运行脚本' }] }),
      event(10, 'tool/call', { name: 'run_code', callId: 'call-1', input: { code: 'print(1)' } }),
    ],
    assistantStream: {
      revision: 4,
      activeAttempt: {
        attemptId: 'a1', startedAfterSeq: 10, turn: 1, step: 2, nextIndex: 2,
        stream: [
          { type: 'chunk', time: 101, chunk: { type: 'text-delta', index: 0, text: '你' } },
          { type: 'chunk', time: 102, chunk: { type: 'text-delta', index: 0, text: '好' } },
        ],
      },
    },
  }
  fixture.push({ kind: 'native-replace', opening })
  const binding = sessions.binding('shared:native')
  await waitFor(() => binding.eventSource.getSnapshot().entries.length === 4, 'native opening snapshot')
  let snapshot = binding.eventSource.getSnapshot()
  assert.equal(snapshot.entries.find(entry => entry.type === 'event' && entry.event.type === 'tool/call').event.data.name, 'run_code')
  assert.deepEqual(
    Array.from(snapshot.entries, entry => entry.type === 'transient' ? entry.event.data.chunk.text : null).filter(Boolean),
    ['你', '好'],
  )
  assert.equal(binding.session.getSnapshot().running, true)

  fixture.push({
    kind: 'native-frame', running: true,
    frame: { type: 'chunk', attemptId: 'a1', revision: 5, index: 2, time: 103, chunk: { type: 'text-delta', index: 0, text: '！' } },
  })
  await waitFor(() => binding.eventSource.getSnapshot().entries.length === 5, 'third live chunk')
  assert.equal(binding.eventSource.getSnapshot().entries.filter(entry => entry.type === 'transient').length, 3)

  // The durable reply is held until its matching end marker arrives.
  const reply = event(11, 'assistant/message', {
    turn: 1, step: 2,
    message: { role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: '你好！' }] },
    stream: [],
  })
  fixture.push({ kind: 'native-event', entry: reply, running: true })
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(binding.eventSource.getSnapshot().entries.some(entry => entry.event?.seq === 11), false)
  fixture.push({
    kind: 'native-frame', running: true,
    frame: { type: 'end', attemptId: 'a1', revision: 6, index: 3, outcome: { kind: 'committed', eventType: 'assistant/message', seq: 11 } },
  })
  await waitFor(() => binding.eventSource.getSnapshot().entries.some(entry => entry.event?.seq === 11), 'committed reply')
  assert.equal(binding.eventSource.getSnapshot().entries.filter(entry => entry.type === 'transient').length, 3)

  fixture.push({ kind: 'native-event', entry: event(12, 'step/end', { turn: 1, step: 2 }), running: false })
  await waitFor(() => binding.eventSource.getSnapshot().entries.every(entry => entry.type !== 'transient'), 'assistant settlement')
  snapshot = binding.eventSource.getSnapshot()
  assert.deepEqual(Array.from(snapshot.entries, entry => entry.event.type), ['user/message', 'tool/call', 'assistant/message', 'step/end'])
  assert.equal(snapshot.entries[2].event.data.message.content[0].text, '你好！')
  assert.equal(binding.session.getSnapshot().running, false)

  // Ordinary durable tool events are never reduced to a tool-name placeholder.
  fixture.push({ kind: 'native-event', entry: event(13, 'tool/result', { callId: 'call-1', output: 'done' }), running: true })
  await waitFor(() => binding.eventSource.getSnapshot().entries.length === 5, 'durable tool result')
  assert.equal(JSON.stringify(binding.eventSource.getSnapshot().entries.at(-1).event.data), JSON.stringify({ callId: 'call-1', output: 'done' }))
  reference.release()
  registration.unregister()
})

test('DSH native stream reconnects with a fresh snapshot after an out-of-order live frame', async () => {
  const harness = loadHarness()
  const { sessions } = harness
  const fixture = nativeSourceFixture('shared:native-reconnect')
  const registration = sessions.registerExternalSession(fixture.source)
  const reference = sessions.retain('shared:native-reconnect', { source: 'mainView', facets: { conversation: true } })
  await reference.ready
  await waitFor(() => fixture.state().starts === 1, 'first watch')
  const event = (seq, type, data = {}) => ({
    type: 'event', event: { type, seq, time: seq, surfaceOp: 'append', data },
  })
  const opening = activeAttempt => ({
    type: 'snapshot', cursor: 20, hasMore: false, running: true,
    records: [event(20, 'user/message', { role: 'user', content: [{ type: 'text', text: '开始' }] })],
    ...(activeAttempt === undefined ? {} : { assistantStream: {
      revision: 1,
      activeAttempt: { attemptId: 'old', startedAfterSeq: 20, turn: 1, step: 1, nextIndex: 0, stream: [] },
    } }),
  })
  fixture.push({ kind: 'native-replace', opening: opening(true) })
  const binding = sessions.binding('shared:native-reconnect')
  await waitFor(() => binding.eventSource.getSnapshot().entries.length === 1, 'first baseline')
  fixture.push({
    kind: 'native-frame', running: true,
    frame: { type: 'chunk', attemptId: 'old', revision: 2, index: 0, time: 1, chunk: { type: 'text-delta', index: 0, text: '旧内容' } },
  })
  await waitFor(() => binding.eventSource.getSnapshot().entries.some(entry => entry.type === 'transient'), 'old live text')

  // A fresh start while an attempt is active is the native signal to discard local state and rebaseline.
  fixture.push({
    kind: 'native-frame', running: true,
    frame: { type: 'start', attemptId: 'new', revision: 3, startedAfterSeq: 20, turn: 1, step: 1 },
  })
  await waitFor(() => fixture.state().closes === 1 && fixture.state().starts === 2, 'native watch resubscription')
  fixture.push({
    kind: 'native-replace', running: true,
    opening: {
      type: 'snapshot', cursor: 22, hasMore: false, running: true,
      records: [
        event(20, 'user/message', { role: 'user', content: [{ type: 'text', text: '开始' }] }),
        event(21, 'tool/call', { name: 'run_code', input: { code: '1 + 1' } }),
        event(22, 'assistant/message', { turn: 1, step: 1, message: { role: 'assistant', content: [{ type: 'text', text: '结果是 2' }] } }),
      ],
    },
  })
  await waitFor(() => binding.eventSource.getSnapshot().entries.length === 3, 'fresh baseline')
  let snapshot = binding.eventSource.getSnapshot()
  assert.equal(snapshot.entries.some(entry => entry.type === 'transient'), false)
  assert.deepEqual(Array.from(snapshot.entries, entry => entry.event.type), ['user/message', 'tool/call', 'assistant/message'])
  assert.equal(snapshot.entries[1].event.data.input.code, '1 + 1')

  // The new subscription accepts live frames for the fresh attempt and drops the old attempt's stream.
  fixture.push({
    kind: 'native-frame', running: true,
    frame: { type: 'start', attemptId: 'new', revision: 1, startedAfterSeq: 22, turn: 2, step: 1 },
  })
  fixture.push({
    kind: 'native-frame', running: true,
    frame: { type: 'chunk', attemptId: 'new', revision: 2, index: 0, time: 3, chunk: { type: 'text-delta', index: 0, text: '新内容' } },
  })
  await waitFor(() => binding.eventSource.getSnapshot().entries.some(entry => entry.type === 'transient'), 'new live text')
  snapshot = binding.eventSource.getSnapshot()
  assert.deepEqual(Array.from(snapshot.entries, entry => entry.type === 'transient' ? entry.event.data.chunk.text : null).filter(Boolean), ['新内容'])
  reference.release()
  registration.unregister()
  await waitFor(() => fixture.state().closes >= 2, 'watch cleanup')
})

test('author names use the native user action row with an old-seat fallback for unattributed message ids', () => {
  const harness = loadHarness()
  const [actionsSeat, legacySeat] = ['conversation.chat.user-actions', 'conversation.chat.user.before']
    .map(name => harness.slotRegistrations.find(item => item.definition.name === name))
  assert.ok(actionsSeat, 'new labels belong to DSH native user actions, beside time and copy')
  assert.equal(actionsSeat.definition.id, 'dsh-shared-workspaces:message-author')
  assert.equal(actionsSeat.definition.order, 15)
  const view = actionsSeat.render({
    sessionId: 'shared:visitor-session', messageId: 'message-durable-01', owner: { messageId: 'message-durable-01' },
  })
  assert.equal(view.type.name, 'SharedMessageAuthor')
  assert.equal(view.props.messageId, 'message-durable-01')
  assert.equal(view.type({ ...view.props, rpcId: undefined }), null, 'an unrecorded or pre-upgrade message shows no guessed name')

  // Receipt ids are only a backwards-compatible fallback. They must never duplicate a migrated
  // durable-id label at the old bubble-top seat.
  assert.ok(legacySeat, 'pre-migration saved labels retain the previous native seat')
  assert.equal(legacySeat.definition.select({ source: { kind: 'user', rpcId: 'request-human' } }), 'request-human')
  assert.equal(legacySeat.definition.select({ source: { kind: 'assistant', rpcId: 'request-ai' } }), null)
  assert.equal(legacySeat.definition.select({ source: { kind: 'system', rpcId: 'request-system' } }), null)
  assert.equal(legacySeat.definition.select({ source: { kind: 'user' } }), null)
  const legacyView = legacySeat.render({ sessionId: 'shared:visitor-session', matched: 'request-human', owner: { kind: 'user' } })
  assert.equal(legacyView.type.name, 'SharedMessageAuthor')
  assert.equal(legacyView.props.rpcId, 'request-human')
  assert.equal(legacyView.type(legacyView.props), null)

  // Names are rendered next to the native clock/actions without replacing native controls.
  assert.match(clientSource, /\[data-clock="start"\]:has\(\[data-shared-message-author\]\) > span:first-child \{ padding-right: 0; \}/)
  assert.match(clientSource, /\[data-clock="start"\]:has\(\[data-shared-message-author\]\) > button \{ order: 2; \}/)
  assert.match(clientSource, /order: 1, display: 'inline-flex'/)
  assert.match(clientSource, /row\.messageId === messageId/)
  assert.match(clientSource, /!row\.messageId && row\.rpcId === rpcId/)
})

test('DSH 0.4 session face exposes directory, lifecycle and queue methods without breaking older hosts', async () => {
  const harness = loadHarness()
  const resumed = []
  const fixture = externalSource('shared:controls', {
    async open() { return { entries: [], hasMore: false, nextCursor: null } },
    async *watch(signal) {
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    },
    async resumeQueue() {
      resumed.push('resume')
      return { ok: true, value: { accepted: true } }
    },
  })
  const registration = harness.sessions.registerExternalSession(fixture.source)
  const reference = harness.sessions.retain('shared:controls', { source: 'mainView', facets: { conversation: true } })
  try {
    await reference.ready
    const session = harness.sessions.binding('shared:controls').session
    // These three members are required by DSH 0.4's SessionFace. Chat's openFile and the
    // @ reference provider call the directory methods directly; a shared conversation has no
    // local directory, so undefined is the safe answer rather than a guest-side guess.
    assert.equal(typeof session.workingDirectory, 'function')
    assert.equal(typeof session.executionWorkingDirectory, 'function')
    assert.equal(typeof session.resumeQueue, 'function')
    assert.equal(session.workingDirectory(), undefined)
    assert.equal(session.executionWorkingDirectory(), undefined)
    assert.equal(session.getSnapshot().awaitingFirstTurn, false)

    // DSH 0.4 gates Stop and the idle queue's Resume button through these resource actions.
    for (const action of ['session/prompt', 'session/cancel', 'session/resumeQueue']) {
      assert.equal(harness.remoteAccess.source('session', 'shared:controls', action).getSnapshot(), true, `${action} should be allowed for a writable share`)
    }
    assert.equal(harness.remoteAccess.source('session', 'shared:controls', 'session/fork').getSnapshot(), false)
    assert.deepEqual(await session.resumeQueue(), { ok: true, value: { accepted: true } })
    assert.deepEqual(resumed, ['resume'])

    fixture.source.resumeQueue = async () => ({ ok: false, error: { code: 'shared/queue-failed', message: 'The waiting messages could not be resumed.' } })
    assert.equal((await session.resumeQueue()).ok, false)
  } finally {
    reference.release()
    registration.unregister()
  }
})

test('DSH 0.4 Stop stays available for writers while older hosts do not advertise queue resume', async () => {
  const harness = loadHarness()
  const fixture = externalSource('shared:older-host', {
    async open() { return { entries: [], hasMore: false, nextCursor: null } },
    async *watch(signal) {
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    },
  })
  const registration = harness.sessions.registerExternalSession(fixture.source)
  const reference = harness.sessions.retain('shared:older-host', { source: 'mainView', facets: { conversation: true } })
  try {
    await reference.ready
    const session = harness.sessions.binding('shared:older-host').session
    assert.equal(harness.remoteAccess.source('session', 'shared:older-host', 'session/cancel').getSnapshot(), true)
    assert.equal(harness.remoteAccess.source('session', 'shared:older-host', 'session/resumeQueue').getSnapshot(), false,
      'a writable share on an older host must not show a Resume button that has no bridge')
    assert.equal((await session.resumeQueue()).ok, false)
  } finally {
    reference.release()
    registration.unregister()
  }

  const readOnly = externalSource('shared:reader', {
    readOnly: true,
    async open() { return { entries: [], hasMore: false, nextCursor: null } },
    async *watch(signal) {
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    },
  })
  const readRegistration = harness.sessions.registerExternalSession(readOnly.source)
  const readReference = harness.sessions.retain('shared:reader', { source: 'mainView', facets: { conversation: true } })
  try {
    await readReference.ready
    for (const action of ['session/prompt', 'session/cancel', 'session/resumeQueue']) {
      assert.equal(harness.remoteAccess.source('session', 'shared:reader', action).getSnapshot(), false, `${action} must stay denied to a read-only reader`)
    }
  } finally {
    readReference.release()
    readRegistration.unregister()
  }
})

test('DSH 0.4 uploaded image drafts travel through the shared prompt bridge and survive a rejected retry', async () => {
  const harness = loadHarness()
  const plain = value => JSON.parse(JSON.stringify(value))
  const sent = []
  let fail = false
  const fixture = externalSource('shared:images', {
    async open() { return { entries: [], hasMore: false, nextCursor: null } },
    async *watch(signal) {
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    },
    async updateQueue() { return { ok: true, value: { accepted: true } } },
    async prompt(text, requestId, signal, mode, images) {
      sent.push({ text, requestId, mode, images })
      return fail
        ? { ok: false, error: { code: 'shared/denied', message: 'no' } }
        : { ok: true, value: { accepted: true } }
    },
  })
  const registration = harness.sessions.registerExternalSession(fixture.source)
  const reference = harness.sessions.retain('shared:images', { source: 'mainView', facets: { conversation: true } })
  try {
    await reference.ready
    const session = harness.sessions.binding('shared:images').session
    assert.deepEqual(plain(session.projections.faceOf('imageLimits').getSnapshot()), {
      maxImageBytes: 32 * 1024 * 1024,
      maxImagesPerMessage: 4,
      maxMessageImageBytes: 32 * 1024 * 1024,
      mediaTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    }, 'the DSH 0.4 composer must pre-check the share protocol image limits')
    const blob = new Blob([new Uint8Array([1, 2, 3, 255])], { type: 'image/png' })
    // The real uploader must not receive a shared external session id.
    const upload = await harness.fileUpload.uploadImage('shared:images', blob, 'image/png', '截图.png')
    assert.equal(upload.ok, true)
    assert.match(upload.value.receiptId, /^dsh-sw-image-/)
    assert.equal(harness.fileUploadCalls.uploadImage.length, 0)

    const pendingAttachments = [{ type: 'image', value: { previewUrl: 'blob:preview', name: '截图.png', width: 4, height: 2 } }]
    const retirements = []
    fail = true
    const first = session.beginSubmission({
      mode: 'queue', text: '请看图', attachments: pendingAttachments,
      onRetire: value => { retirements.push(value) },
    })
    const rejected = await session.prompt(
      [{ type: 'file', receiptId: upload.value.receiptId }, { type: 'text', text: '请看图' }],
      'queue', undefined, first.requestId,
    )
    assert.equal(rejected.ok, false)
    assert.equal(sent.length, 1)
    assert.deepEqual(plain(sent[0].images), [{ mediaType: 'image/png', data: 'AQID/w==', name: '截图.png' }])
    assert.equal(sent[0].text, '请看图')
    assert.equal(retirements.at(-1)?.reason, 'failed')

    fail = false
    const retry = session.beginSubmission({
      mode: 'queue', text: '请看图', attachments: pendingAttachments,
      onRetire: value => { retirements.push(value) },
    })
    const accepted = await session.prompt(
      [{ type: 'file', receiptId: upload.value.receiptId }, { type: 'text', text: '请看图' }],
      'queue', undefined, retry.requestId,
    )
    assert.equal(accepted.ok, true)
    assert.equal(sent.length, 2)
    assert.deepEqual(plain(sent[1].images), plain(sent[0].images), 'a rejected prompt must keep its receipt for retry')
    assert.deepEqual(plain(session.getSnapshot().pendingSubmissions.map(item => ({
      requestId: item.requestId, placement: item.placement, text: item.text, attachments: item.attachments,
    }))), [{ requestId: retry.requestId, placement: 'transcript', text: '请看图', attachments: pendingAttachments }])

    // The accepted upload is consumed with its prompt; reusing its receipt cannot resend it.
    const again = session.beginSubmission({ mode: 'queue', text: '再看图', attachments: [] })
    const reused = await session.prompt(
      [{ type: 'file', receiptId: upload.value.receiptId }, { type: 'text', text: '再看图' }],
      'queue', undefined, again.requestId,
    )
    assert.equal(reused.ok, false)
    assert.equal(sent.length, 2)

    // Inline images from older DSH clients keep their original path and are not consumed above.
    const inline = session.beginSubmission({ mode: 'queue', text: '旧版图片', attachments: [] })
    const inlineResult = await session.prompt(
      [{ type: 'image', mediaType: 'image/png', data: 'iVBORw==' }, { type: 'text', text: '旧版图片' }],
      'queue', undefined, inline.requestId,
    )
    assert.equal(inlineResult.ok, true)
    assert.deepEqual(plain(sent.at(-1).images), [{ mediaType: 'image/png', data: 'iVBORw==' }])

    // Generic files are not part of the share protocol. Keep them out of the local uploader and
    // return a business error the composer can show, while ordinary local sessions are untouched.
    const file = await harness.fileUpload.upload('shared:images', blob, 'notes.txt')
    assert.equal(file.ok, false)
    assert.equal(file.error.code, 'shared/attachment-invalid')
    assert.equal(harness.fileUploadCalls.upload.length, 0)
    assert.equal((await harness.fileUpload.upload('local:1', blob, 'notes.txt')).ok, true)
    assert.equal((await harness.fileUpload.uploadImage('local:1', blob, 'image/png', 'local.png')).ok, true)
    assert.equal(harness.fileUploadCalls.upload.length, 1)
    assert.equal(harness.fileUploadCalls.uploadImage.length, 1)
  } finally {
    reference.release()
    registration.unregister()
  }
})

test('DSH 0.4 reconnected tool-call baselines keep the call id needed by the native stream reducer', async () => {
  const harness = loadHarness()
  const fixture = nativeSourceFixture('shared:tool-baseline')
  const registration = harness.sessions.registerExternalSession(fixture.source)
  const reference = harness.sessions.retain('shared:tool-baseline', { source: 'mainView', facets: { conversation: true } })
  try {
    await reference.ready
    await waitFor(() => fixture.state().starts === 1, 'tool baseline watch')
    const opening = {
      type: 'snapshot', cursor: 10, hasMore: false, running: true, records: [], projections: { asOfSeq: 10, values: {} },
      assistantStream: {
        revision: 1,
        activeAttempt: {
          attemptId: 'attempt-tools', startedAfterSeq: 10, turn: 1, step: 1, nextIndex: 6,
          stream: [
            { type: 'chunk', time: 95, chunk: { type: 'block-start', index: 0, blockType: 'text' } },
            { type: 'text-chunks', time0: 100, index: 0, dt: [1, 2], texts: ['你', '好'] },
            { type: 'reasoning-chunks', time0: 110, index: 1, dt: [], texts: ['先想'] },
            { type: 'tool-call-chunks', time0: 120, index: 2, dt: [1], id: 'call-42', name: 'run_code', args: ['{', '}'] },
          ],
        },
      },
    }
    fixture.push({ kind: 'native-replace', opening })
    const binding = harness.sessions.binding('shared:tool-baseline')
    await waitFor(() => binding.eventSource.getSnapshot().entries.filter(entry => entry.type === 'transient').length === 6, 'expanded tool baseline')
    const plain = value => JSON.parse(JSON.stringify(value))
    const chunks = plain(binding.eventSource.getSnapshot().entries.filter(entry => entry.type === 'transient').map(entry => entry.event.data.chunk))
    assert.deepEqual(chunks[0], { type: 'block-start', index: 0, blockType: 'text' })
    assert.deepEqual(chunks.slice(1, 4), [
      { type: 'text-delta', index: 0, text: '你' },
      { type: 'text-delta', index: 0, text: '好' },
      { type: 'reasoning-delta', index: 1, text: '先想' },
    ])
    assert.deepEqual(chunks.slice(4), [
      { type: 'tool-call-delta', index: 2, id: 'call-42', name: 'run_code', argumentsDelta: '{' },
      { type: 'tool-call-delta', index: 2, id: 'call-42', name: 'run_code', argumentsDelta: '}' },
    ])
  } finally {
    reference.release()
    registration.unregister()
  }
})

test('shared conversation close falls back to DSH 0.4 clearMain when closeSession is gone', () => {
  assert.doesNotMatch(clientSource, /workspace\.closeSession\(entry\.id\)/, 'DSH 0.4 UiWorkspace has no closeSession')
  assert.match(clientSource, /function closeExternalWorkspaceSession\(workspace, sessionId\)[\s\S]*?typeof workspace\?\.closeSession === 'function'[\s\S]*?closeDshExternalSession\(sessionId\)/)
  assert.match(clientSource, /if \(wasSelected\) closeExternalWorkspaceSession\(entry\.workspace, entry\.id\)/)
})

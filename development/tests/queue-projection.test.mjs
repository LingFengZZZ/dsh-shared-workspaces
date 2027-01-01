import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSessions } from '../src/sessions.mjs'

const image = { attachmentId: 'sha256:image', mediaType: 'image/png', bytes: 42, width: 10, height: 20,
  name: 'preview.png', originalDimensions: { width: 20, height: 40 }, path: 'C:\\private\\preview.png', data: 'SECRET' }
const file = { attachmentId: 'sha256:file', name: 'notes.txt', bytes: 7, path: 'C:\\private\\notes.txt', token: 'SECRET' }
const row = (id, rpcId, content, kind = 'user') => ({ id, time: 123, source: { kind, ...(rpcId ? { rpcId } : {}) }, content })
const clean = value => JSON.parse(JSON.stringify(value))

test('native queue projection publishes only visible, bounded user content and omits secrets', async t => {
  const projected = {
    'next-turn': [
      row('turn-1', 'request-1', [{ type: 'text', text: '排队消息' }, { type: 'image', attachment: image }, { type: 'file', attachment: file }]),
      row('approval', undefined, [{ type: 'text', text: 'private approval' }], 'tool'),
    ],
    'next-step': [
      row('step-1', 'request-2', [{ type: 'text', text: '插队消息' }]),
      { id: 'bad-id', source: { kind: 'user' }, content: 'not-an-array' },
    ],
  }
  let releaseRaw
  let releaseProjection
  const rawGate = new Promise(resolve => { releaseRaw = resolve })
  const projectionGate = new Promise(resolve => { releaseProjection = resolve })
  const controller = {
    async *follow() {
      yield { type: 'snapshot', cursor: 1, hasMore: false, records: [], projections: { asOfSeq: 1, values: { inbox: projected } } }
      await rawGate
      yield { type: 'event', entry: { type: 'event', event: { type: 'assistant/message', seq: 2 } } }
    },
    async *observeProjections(request, signal) {
      yield { type: 'ready' }
      await projectionGate
      yield { type: 'projection', seq: 2, changes: [{ key: 'inbox', val: {
        'next-turn': [], 'next-step': [row('step-2', 'request-2', [{ type: 'text', text: '已转入下一步' }])],
      } }] }
      yield { type: 'projection', seq: 3, changes: [{ key: 'inbox', val: {
        'next-turn': [], 'next-step': [row('step-2', 'request-2', [{ type: 'text', text: '已转入下一步' }])],
      } }] }
      yield { type: 'projection', seq: 4, changes: [{ key: 'other', val: { private: 'SECRET' } }] }
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    },
    async projections() { return { values: { inbox: projected } } },
    async updateQueue() { return { accepted: true } },
  }
  const sessions = createSessions({
    sessionController: controller, agents: new Map(), get: () => undefined,
    logger: { warn() {} }, tools: { guard: () => () => {} },
  })
  t.after(() => sessions.close())
  assert.equal(sessions.nativeQueue, true)
  const abort = new AbortController()
  const iterator = sessions.follow('live', abort.signal)[Symbol.asyncIterator]()
  t.after(() => abort.abort())
  const frames = []
  for (let index = 0; index < 2; index += 1) {
    const item = await iterator.next()
    assert.equal(item.done, false)
    frames.push(clean(item.value))
  }
  const realtime = iterator.next()
  releaseProjection()
  const updated = await realtime
  assert.equal(updated.done, false)
  frames.push(clean(updated.value))
  releaseRaw()
  for (let index = 0; index < 2; index += 1) {
    const item = await iterator.next()
    if (item.done) break
    frames.push(clean(item.value))
  }
  assert.deepEqual(frames.map(frame => frame.type), ['snapshot', 'queue', 'queue', 'event'])
  const expected = {
    'next-turn': [{ id: 'turn-1', source: { kind: 'user', rpcId: 'request-1' }, content: [
      { type: 'text', text: '排队消息' },
      { type: 'image', attachment: { attachmentId: 'sha256:image', mediaType: 'image/png', bytes: 42, width: 10, height: 20,
        name: 'preview.png', originalDimensions: { width: 20, height: 40 } } },
      { type: 'file', attachment: { attachmentId: 'sha256:file', name: 'notes.txt', bytes: 7 } },
    ] }],
    'next-step': [{ id: 'step-1', source: { kind: 'user', rpcId: 'request-2' }, content: [{ type: 'text', text: '插队消息' }] }],
  }
  assert.deepEqual(frames[1], { type: 'queue', inbox: expected })
  assert.equal(JSON.stringify(frames[1]).includes('private'), false)
  assert.equal(JSON.stringify(frames[1]).includes('SECRET'), false)
  assert.deepEqual(frames[2], { type: 'queue', inbox: { 'next-turn': [], 'next-step': [
    { id: 'step-2', source: { kind: 'user', rpcId: 'request-2' }, content: [{ type: 'text', text: '已转入下一步' }] },
  ] } })
  assert.equal(frames.filter(frame => frame.type === 'queue').length, 2, 'unchanged snapshots must not create duplicate projection traffic')
})

test('queue projection enforces attachment shape and an overall payload budget', async t => {
  const big = '长'.repeat(64_000)
  const rows = Array.from({ length: 12 }, (_, index) => row(`row-${index}`, `request-${index}`, [{ type: 'text', text: big }]))
  rows.unshift(
    row('bad-image', 'bad-image', [{ type: 'image', attachment: { ...image, mediaType: 'image/svg+xml' } }]),
    row('bad-file', 'bad-file', [{ type: 'file', attachment: { ...file, bytes: -1 } }]),
    row('bad-control', 'bad-control', [{ type: 'file', attachment: { ...file, name: 'bad\nname' } }]),
  )
  const sessions = createSessions({
    sessionController: {
      async *follow() { yield { type: 'snapshot', cursor: 0, records: [], projections: { asOfSeq: 0, values: { inbox: { 'next-turn': rows } } } } },
      async *observeProjections(request, signal) {
        yield { type: 'ready' }
        await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
      },
      async projections() { return {} }, async updateQueue() {},
    },
    agents: new Map(), get: () => undefined, logger: { warn() {} }, tools: { guard: () => () => {} },
  })
  t.after(() => sessions.close())
  const frames = []
  for await (const frame of sessions.follow('live', new AbortController().signal)) frames.push(clean(frame))
  const queue = frames.find(frame => frame.type === 'queue').inbox
  assert.equal(queue['next-turn'].some(item => item.id === 'bad-image'), false)
  assert.equal(queue['next-turn'].some(item => item.id === 'bad-file'), false)
  assert.equal(queue['next-turn'].some(item => item.id === 'bad-control'), false)
  assert.ok(queue['next-turn'].length > 0 && queue['next-turn'].length < rows.length - 3)
  assert.ok(JSON.stringify(queue).length < 512 * 1024)
})

test('host observes only real user messages with stable send identifiers', () => {
  const listeners = new Set()
  const ctx = {
    sessionController: { async *follow() {} },
    tools: { guard: () => () => {} },
    on(name, listener) {
      assert.equal(name, 'session/event')
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  const sessions = createSessions(ctx)
  const seen = []
  const stop = sessions.observeUserMessages(note => seen.push(note))
  const fire = (session, event) => { for (const listener of listeners) listener(session, event) }
  fire({ id: 's1' }, { type: 'user/message', data: { source: { kind: 'user', rpcId: 'request-user-1' } } })
  fire({ sessionId: 's2' }, { event: { type: 'user/message', data: { source: { kind: 'share-viewer', rpcId: 'request-official' } } } })
  fire({ id: 's3' }, { type: 'user/message', data: { source: { kind: 'user', rpcId: 'short' } } })
  fire({ id: 's4' }, { type: 'assistant/message', data: { source: { kind: 'user', rpcId: 'request-assistant' } } })
  fire({ id: 's5' }, { type: 'user/message', data: { source: { kind: 'user' } } })
  assert.deepEqual(seen, [{ sessionId: 's1', rpcId: 'request-user-1' }])
  stop()
  assert.equal(listeners.size, 0)
})

test('queue edits use the native controller only for shared conversations and map stale or unavailable rows', async t => {
  const calls = []
  let failure
  let outcome
  const controller = {
    async *follow() {}, async projections() { return {} },
    async *observeProjections() {},
    async updateQueue(request) {
      calls.push(request)
      if (failure) throw failure
      return outcome
    },
  }
  const sessions = createSessions({
    sessionController: controller, agents: new Map(), get: () => undefined,
    logger: { warn() {} }, tools: { guard: () => () => {} },
  })
  t.after(() => sessions.close())
  const action = { kind: 'edit', content: [{ type: 'text', text: '改过的候补' }] }
  await assert.rejects(sessions.updateQueue('ordinary', 'row-1', action, () => {}), { status: 403 })
  assert.equal(calls.length, 0)
  sessions.restore('live')
  let approvals = 0
  assert.deepEqual(await sessions.updateQueue('live', 'row-1', action, () => { approvals += 1 }), { accepted: true })
  assert.deepEqual(calls, [{ sessionId: 'live', itemId: 'row-1', action }])
  assert.equal(approvals, 2, 'approval must still hold immediately before and after the host operation')
  outcome = { ok: false, error: { code: 'session/queue-item-not-found', message: 'private host detail' } }
  await assert.rejects(sessions.updateQueue('live', 'row-1', { kind: 'remove' }, () => {}), { status: 409, message: 'This waiting message is no longer available.' })
  failure = Object.assign(new Error('private host detail'), { code: 'session/steer-unavailable' })
  await assert.rejects(sessions.updateQueue('live', 'row-1', { kind: 'steer' }, () => {}), { status: 409, message: 'This conversation is no longer running, so the message cannot interrupt it.' })
  failure = Object.assign(new Error('private host detail'), { code: 'session/not-found' })
  await assert.rejects(sessions.updateQueue('live', 'row-1', { kind: 'steer' }, () => {}), { status: 404 })
  failure = Object.assign(new Error('private host detail'), { code: 'unexpected', status: 500 })
  await assert.rejects(sessions.updateQueue('live', 'row-1', { kind: 'remove' }, () => {}), { status: 503, message: 'The waiting message could not be changed on the host.' })
})

test('idle queue resume uses the native controller only for live shared conversations on DSH 0.4', async t => {
  const calls = []
  const masks = []
  let failure
  let outcome = { accepted: true }
  const agent = { ctx: { tools: { restrict(filter) { masks.push(filter); return () => {} } } } }
  const controller = {
    async *follow() {}, async projections() { return {} },
    async *observeProjections() {},
    async updateQueue() {},
    async resolveAgent(sessionId) { return sessionId === 'live' ? { agent } : { error: { code: 'session/not-found' } } },
    async resumeQueue(request) {
      calls.push(request)
      if (failure) throw failure
      return outcome
    },
  }
  const sessions = createSessions({
    sessionController: controller, agents: new Map(), get: () => undefined,
    logger: { warn() {} }, tools: { guard: () => () => {} },
  })
  t.after(() => sessions.close())
  assert.equal(sessions.nativeQueue, true)
  assert.equal(sessions.nativeResumeQueue, true)
  await assert.rejects(sessions.resumeQueue('ordinary', () => {}), { status: 403 })
  assert.equal(calls.length, 0)
  sessions.restore('live')
  let approvals = 0
  assert.deepEqual(await sessions.resumeQueue('live', () => { approvals += 1 }), { accepted: true })
  assert.deepEqual(calls, [{ sessionId: 'live' }])
  assert.equal(approvals, 2, 'permission must hold immediately before and after resuming')
  assert.deepEqual(masks, [{ allow: [] }], 'a cold Agent woken by Resume must inherit the shared-session tool mask first')

  outcome = { ok: false, error: { code: 'session/not-found', message: 'private host detail' } }
  await assert.rejects(sessions.resumeQueue('live', () => {}), { status: 404, message: 'This shared conversation is no longer available.' })
  failure = Object.assign(new Error('private host detail'), { code: 'session/agent-busy' })
  await assert.rejects(sessions.resumeQueue('live', () => {}), { status: 409, message: 'The waiting messages could not be resumed on the host.' })
  failure = Object.assign(new Error('private host detail'), { code: 'unexpected', status: 500 })
  await assert.rejects(sessions.resumeQueue('live', () => {}), { status: 503, message: 'The waiting messages could not be resumed on the host.' })
  failure = undefined
  outcome = undefined
  assert.deepEqual(await sessions.resumeQueue('live', () => {}), { accepted: true }, 'a controller without a value still means accepted')

  let lateRevocation = 0
  await assert.rejects(sessions.resumeQueue('live', () => {
    lateRevocation += 1
    if (lateRevocation === 2) throw Object.assign(new Error('revoked'), { status: 403 })
  }), { status: 403 })

  // A host with the queue projection bridge but without DSH 0.4's resumeQueue method must not
  // advertise or perform resume; it stays on the old hide-the-button behaviour.
  const old = createSessions({
    sessionController: { follow() {}, projections() {}, observeProjections() {}, updateQueue() {}, resolveAgent() {} },
    agents: new Map(), get: () => undefined, logger: { warn() {} }, tools: { guard: () => () => {} },
  })
  t.after(() => old.close())
  assert.equal(old.nativeQueue, true)
  assert.equal(old.nativeResumeQueue, false)
  old.restore('live')
  await assert.rejects(old.resumeQueue('live', () => {}), { status: 503, message: 'This DSH build cannot resume waiting messages.' })
})

test('shared skill catalog keeps only the host winning public definitions and drops private metadata', async t => {
  const calls = []
  const registry = {
    async snapshot(options) {
      calls.push(options)
      return { complete: true, skills: [
        { name: 'writing', description: '润色文字\n和排版', whenToUse: '用户需要润色时', source: 'user-dsh',
          invocation: { modelInvocable: false, userInvocable: true }, path: 'C:\\Users\\private\\.dsh\\skills\\writing',
          provider: 'filesystem', resourceBase: { kind: 'directory', path: 'C:\\Users\\private' }, content: 'TOP SECRET' },
        { name: 'workspace-check', description: '检查工作区', source: 'project-agents',
          invocation: { modelInvocable: true, userInvocable: true }, path: '/home/private/check' },
        { name: 'private-bundled', description: '只限本机', source: 'bundled', invocation: { modelInvocable: true, userInvocable: true } },
        { name: 'model-only', description: '只限模型', source: 'user-agents', invocation: { modelInvocable: true, userInvocable: false } },
        { name: 'Bad Name', description: '非法名称', source: 'user-dsh', invocation: { modelInvocable: true, userInvocable: true } },
        { name: 'writing', description: '重复条目', source: 'user-dsh', invocation: { modelInvocable: true, userInvocable: true } },
      ] }
    },
    async get() { throw new Error('the public catalog must never load skill bodies') },
  }
  const sessions = createSessions({
    sessionController: { follow() {}, projections() {}, observeProjections() {}, updateQueue() {} },
    agents: new Map(), logger: { warn() {} }, tools: { guard: () => () => {} },
    get: key => key === 'skills' ? registry : undefined,
  })
  t.after(() => sessions.close())
  assert.equal(sessions.skillSupported, true)
  const access = await sessions.sharedSkills('G:\\projects\\a')
  assert.deepEqual(access.skills, [
    { name: 'workspace-check', description: '检查工作区', modelInvocable: true },
    { name: 'writing', description: '润色文字 和排版', whenToUse: '用户需要润色时', modelInvocable: false },
  ])
  assert.deepEqual([...access.names].sort(), ['workspace-check', 'writing'])
  for (const name of ['private-bundled', 'model-only', 'Bad Name']) assert.equal(access.hidden.has(name), true)
  assert.deepEqual(calls, [{ cwd: 'G:\\projects\\a' }])
  const serialized = JSON.stringify(access.skills)
  for (const secret of ['TOP SECRET', 'C:\\\\Users', 'private-bundled', '/home/private', 'filesystem', 'directory']) {
    assert.equal(serialized.includes(secret), false)
  }
  assert.deepEqual(sessions.skillInvocation('/writing 帮我写个标题', access), { name: 'writing' })
  assert.deepEqual(sessions.skillInvocation('/workspace-check 看一下', access), { name: 'workspace-check' })
  assert.equal(sessions.skillInvocation('请用 /writing 改写', access), null)
  assert.equal(sessions.skillInvocation('请说明 /writing 的用途', access), null)
  assert.equal(sessions.skillInvocation('/unknown', access), null)
  assert.throws(() => sessions.skillInvocation('/private-bundled', access), { status: 403 })
  assert.throws(() => sessions.skillInvocation('/writing 然后 /model-only', access), { status: 403 })
  assert.throws(() => sessions.skillInvocation('/model-only', access), { status: 403 })
  assert.equal(serialized.includes('model-only'), false)
})

test('shared skill lookup reports unavailable or failed registries without exposing an empty success', async t => {
  const base = { sessionController: {}, agents: new Map(), logger: { warn() {} }, tools: { guard: () => () => {} } }
  const legacy = createSessions({ ...base, get: () => undefined })
  t.after(() => legacy.close())
  assert.equal(legacy.skillSupported, false)
  assert.equal((await legacy.sharedSkills('G:\\projects\\a')).available, false)
  let failure
  const broken = createSessions({ ...base, get: key => key === 'skills' ? { snapshot: async () => { if (failure) throw failure; return { skills: [] } } } : undefined })
  t.after(() => broken.close())
  assert.equal(broken.skillSupported, true)
  assert.deepEqual(await broken.sharedSkills('G:\\projects\\b'), { available: true, skills: [], names: new Set(), hidden: new Set() })
  failure = new Error('private registry detail')
  await assert.rejects(broken.sharedSkills('G:\\projects\\c'), error => error.status === 503 && !error.message.includes('private registry'))
})

test('guest-side skill lookup allows only user-invocable local library instructions', async t => {
  let mode = 'public'
  const registry = {
    async snapshot() { return { skills: [] } },
    async get(name) {
      if (mode === 'failure') throw new Error('private registry detail')
      if (name !== 'local-writing') return undefined
      return mode === 'model'
        ? { name, content: 'not for people', source: 'user-dsh', invocation: { userInvocable: false } }
        : mode === 'bundled'
          ? { name, content: 'not a user skill', source: 'bundled', invocation: { userInvocable: true } }
          : mode === 'large'
            ? { name, content: 'x'.repeat(64001), source: 'user-dsh', invocation: { userInvocable: true } }
            : { name, content: '先列要点，再给结论。', source: 'user-dsh', invocation: { userInvocable: true } }
    },
  }
  const sessions = createSessions({ sessionController: {}, agents: new Map(), logger: { warn() {} },
    tools: { guard: () => () => {} }, get: key => key === 'skills' ? registry : undefined })
  t.after(() => sessions.close())
  assert.deepEqual(await sessions.localSkill('local-writing'), { name: 'local-writing', content: '先列要点，再给结论。' })
  assert.equal(await sessions.localSkill('not-there'), null)
  assert.equal(await sessions.localSkill('Bad Name'), null)
  mode = 'model'; assert.equal(await sessions.localSkill('local-writing'), null)
  mode = 'bundled'; assert.equal(await sessions.localSkill('local-writing'), null)
  mode = 'large'; await assert.rejects(sessions.localSkill('local-writing'), { status: 400 })
  mode = 'failure'; await assert.rejects(sessions.localSkill('local-writing'), error => error.status === 503 && !error.message.includes('private registry'))
})

test('message attribution receives the durable message id, never thinking or approval events', async t => {
  let listener
  let disposed = false
  const ctx = {
    agents: new Map(), get: () => undefined, logger: { warn() {} }, tools: { guard: () => () => {} },
    sessionController: { async *follow() {} },
    on(name, callback) {
      assert.equal(name, 'session/event')
      listener = callback
      return () => { disposed = true }
    },
  }
  const sessions = createSessions(ctx)
  t.after(() => sessions.close())
  const heard = []
  const stop = sessions.observeUserMessages(item => heard.push(clean(item)))
  listener({ id: 'shared-session' }, { type: 'user/message', seq: 8, data: {
    id: 'msg-durable-01', source: { kind: 'user', rpcId: 'request-human-01' },
  } })
  listener({ id: 'shared-session' }, { event: { type: 'user/message', data: {
    id: 'msg-durable-02', source: { kind: 'user', rpcId: 'request-human-02' },
  } } })
  listener({ id: 'shared-session' }, { type: 'user/message', data: { id: 'msg-without-rpc', source: { kind: 'user' } } })
  listener({ id: 'shared-session' }, { type: 'user/message', data: { id: 'msg-assistant-01', source: { kind: 'assistant', rpcId: 'assistant-rpc' } } })
  listener({ id: 'shared-session' }, { type: 'tool/approval', data: { id: 'msg-approval-01', source: { kind: 'user', rpcId: 'approval-rpc' } } })
  listener({ id: 'shared-session' }, { type: 'user/message', data: { source: { kind: 'user', rpcId: 'request-without-id' } } })
  assert.deepEqual(heard, [
    { sessionId: 'shared-session', rpcId: 'request-human-01', messageId: 'msg-durable-01' },
    { sessionId: 'shared-session', rpcId: 'request-human-02', messageId: 'msg-durable-02' },
    { sessionId: 'shared-session', rpcId: 'request-without-id' },
  ])
  stop()
  assert.equal(disposed, true)
})

test('passive message lookup follows history pages, matches receipts to durable ids, and ignores malformed rows', async () => {
  const calls = []
  const pages = new Map([[undefined, {
    hasMore: true,
    records: [
      { type: 'event', event: { type: 'assistant/message', seq: 12, data: { id: 'msg-assistant', source: { kind: 'assistant' } } } },
      { type: 'event', event: { type: 'user/message', seq: 10, data: { id: 'msg-other', source: { kind: 'user', rpcId: 'request-other-01' } } } },
    ],
  }], [10, {
    hasMore: true,
    records: [
      { type: 'event', event: { type: 'user/message', seq: 6, data: { id: 'msg-wanted-01', source: { kind: 'user', rpcId: 'request-wanted-01' } } } },
      { type: 'event', event: { type: 'user/message', seq: 5, data: { id: '', source: { kind: 'user', rpcId: 'request-bad-id-01' } } } },
    ],
  }]])
  const sessions = createSessions({ sessionController: {
    async *follow() {},
    events: async (request, signal) => {
      calls.push({ request, timeout: signal instanceof AbortSignal })
      return pages.get(request.beforeSeq)
    },
  }, agents: new Map(), get: () => undefined, logger: { warn() {} }, tools: { guard: () => () => {} } })
  assert.equal((await sessions.messageIds('shared-session', ['request-wanted-01'])).get('request-wanted-01'), 'msg-wanted-01')
  assert.deepEqual(calls.map(call => [call.request.beforeSeq, call.request.maxMessages, call.timeout]), [[undefined, 200, true], [10, 200, true]])
  assert.equal(calls[0].request.address.kind, 'session')
  assert.equal(calls[0].request.address.sessionId, 'shared-session')
  calls.length = 0
  assert.equal((await sessions.messageIds('shared-session', ['short'])).size, 0)
  assert.equal((await sessions.messageIds('shared-session', null)).size, 0)
  assert.equal(calls.length, 0)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSessions } from '../src/sessions.mjs'

const ordinary = (sessionId, title, rest = {}) => ({
  sessionId, projections: { kind: 'cached', asOfSeq: 1, values: { title } }, ...rest,
})
const text = value => ({ type: 'text', text: value })
const raw = (seq, type, data, surfaceOp) => ({ type: 'event', event: { seq, type, data, surfaceOp } })
const user = (seq, content, kind = 'user', surfaceOp = 'append') => raw(seq, 'user/message', {
  role: 'user', source: { kind }, content,
}, surfaceOp)
const assistant = (seq, content, surfaceOp = 'append', turn) => raw(seq, 'assistant/message', {
  ...(turn === undefined ? {} : { turn }),
  message: { role: 'assistant', source: { kind: 'model' }, content }, stream: [text('private stream')],
}, surfaceOp)


// Native pages are the only wire shape now; message rows are derived from their entries.
const transcript = page => (page.entries ?? [])
  .filter(({ event }) => event.type === 'user/message' || event.type === 'assistant/message')
  .map(({ event, sharedOffset }) => ({
    role: event.type === 'user/message' ? 'user' : 'assistant',
    text: event.type === 'user/message' ? event.data.content[0].text : event.data.message.content[0].text,
    offset: sharedOffset ?? 0,
  }))

function fixture(t, { controller = {}, agents = new Map(), llm = {}, get = () => undefined } = {}) {
  const sessions = createSessions({
    sessionController: { cancel() {}, ...controller },
    agents,
    llm,
    get,
    logger: { warn() {} },
    tools: { guard: () => () => {} },
  })
  t.after(() => sessions.close())
  return sessions
}

test('captures only metadata for every ordinary workspace member, including older and inactive sessions', async t => {
  const requested = []
  const calls = []
  const sessions = fixture(t, { controller: {
    async list(request, signal) {
      assert.deepEqual(request, {})
      assert.ok(signal instanceof AbortSignal)
      return { items: [
        ordinary('outside', 'Another project'),
        ordinary('untitled', null, { blank: true }),
        ordinary('older', 'Older history', { formatStatus: 'migration-required', agentAvailable: false }),
        ordinary('fork', 'Regular fork', { parentSessionId: 'older' }),
        ordinary('child', 'Subagent', { parentSessionId: 'fork', origin: 'subagent' }),
        ordinary('live', 'Active history', { agentAvailable: true }),
      ] }
    },
    async state({ sessionId }, signal) {
      assert.ok(signal instanceof AbortSignal)
      requested.push(sessionId)
      return { cursor: { untitled: -1, older: 104, fork: 30, live: 8 }[sessionId], queue: ['private'] }
    },
    async events() { calls.push('read events') },
    async resolveAgent() { calls.push('resume session') },
  } })
  const membership = ['older', 'child', 'fork', 'untitled', 'live']
  const snapshot = await sessions.snapshot({ sessionIds: membership })
  assert.deepEqual(requested, ['untitled', 'older', 'fork', 'live'])
  assert.deepEqual(snapshot, [
    { id: 'untitled', title: 'Untitled conversation', throughSeq: -1 },
    { id: 'older', title: 'Older history', throughSeq: 104 },
    { id: 'fork', title: 'Regular fork', throughSeq: 30 },
    { id: 'live', title: 'Active history', throughSeq: 8 },
  ])
  assert.deepEqual(calls, [])
})

test('sessions detached during capture are omitted and failed exact cuts are not widened', async t => {
  const workspace = { sessionIds: ['removed', 'retained'] }
  const sessions = fixture(t, { controller: {
    async list() { return { items: [ordinary('removed', 'Outgoing'), ordinary('retained', 'Here')] } },
    async state({ sessionId }) {
      if (sessionId === 'removed') {
        workspace.sessionIds = ['retained']
        throw Object.assign(new Error('Session removed'), { code: 'session/not-found' })
      }
      return { cursor: 9 }
    },
  } })
  assert.deepEqual(await sessions.snapshot(workspace), [{ id: 'retained', title: 'Here', throughSeq: 9 }])
  const broken = fixture(t, { controller: {
    async list() { return { items: [ordinary('retained', 'Here')] } },
    async state() { return { cursor: undefined } },
  } })
  await assert.rejects(broken.snapshot(workspace), { status: 503 })
})

test('workspace snapshots coalesce concurrent reads and reuse a short-lived cache', async t => {
  let listCalls = 0
  let stateCalls = 0
  const sessions = fixture(t, { controller: {
    async list() {
      listCalls += 1
      await new Promise(resolve => setTimeout(resolve, 20))
      return { items: [ordinary('a', 'A')] }
    },
    async state() { stateCalls += 1; return { cursor: 3 } },
  } })
  const workspace = { sessionIds: ['a'] }
  const [first, second] = await Promise.all([sessions.snapshot(workspace), sessions.snapshot(workspace)])
  assert.deepEqual(first, [{ id: 'a', title: 'A', throughSeq: 3 }])
  assert.deepEqual(second, first)
  assert.equal(listCalls, 1)
  assert.equal(stateCalls, 1)
  assert.deepEqual(await sessions.snapshot(workspace), first)
  assert.equal(listCalls, 1)
  await sessions.snapshot(workspace, { fresh: true })
  assert.equal(listCalls, 2)
})

test('the underlying session list is shared across concurrent workspace snapshots', async t => {
  let listCalls = 0
  const sessions = fixture(t, { controller: {
    async list() {
      listCalls += 1
      await new Promise(resolve => setTimeout(resolve, 15))
      return { items: [ordinary('a', 'A'), ordinary('b', 'B')] }
    },
    async state() { return { cursor: 1 } },
  } })
  const [first, second] = await Promise.all([
    sessions.snapshot({ sessionIds: ['a'] }),
    sessions.snapshot({ sessionIds: ['b'] }),
  ])
  assert.deepEqual(first, [{ id: 'a', title: 'A', throughSeq: 1 }])
  assert.deepEqual(second, [{ id: 'b', title: 'B', throughSeq: 1 }])
  assert.equal(listCalls, 1)
})

test('history rows carry stable message fragments and only explicit native turn boundaries', async t => {
  const sessions = fixture(t, { controller: {
    async events() {
      return { cursor: 5, hasMore: false, records: [
        raw(0, 'turn/start', { turn: 1 }),
        user(1, [text('first question')]),
        assistant(2, [text('first answer')], 'append', 1),
        raw(3, 'turn/start', { turn: 2 }),
        user(4, [text('second question')]),
        assistant(5, [text('second answer')], 'append', 2),
      ] }
    },
  } })
  const page = await sessions.readNativePage('history', { throughSeq: 5 }, 'c1')
  assert.deepEqual(transcript(page), [
    { role: 'user', text: 'first question', offset: 0 },
    { role: 'assistant', text: 'first answer', offset: 0 },
    { role: 'user', text: 'second question', offset: 0 },
    { role: 'assistant', text: 'second answer', offset: 0 },
  ])

  const unknown = fixture(t, { controller: {
    async events() { return { cursor: 1, hasMore: false, records: [user(1, [text('unmapped')])] } },
  } })
  assert.deepEqual(transcript(await unknown.readNativePage('history', { throughSeq: 1 }, 'c1')),
    [{ role: 'user', text: 'unmapped', offset: 0 }])
})

test('bounded older pages preserve the same cut and project only visible user and assistant text', async t => {
  const requests = []
  const sessions = fixture(t, { controller: {
    async events(request, signal) {
      requests.push(request)
      assert.ok(signal instanceof AbortSignal)
      if (request.beforeSeq === 15) return {
        cursor: 14, hasMore: true, records: [
          raw(9, 'tool/result', { text: 'private result' }),
          user(10, [text('question'), { type: 'file', text: 'attachment' }]),
          assistant(11, [text('answer'), { type: 'reasoning', text: 'secret reasoning' }, { type: 'tool-call', text: 'private call' }]),
          user(12, [text('replacement')], 'user', { op: 'replace' }),
          user(13, [text('injected')], 'inject'),
          raw(14, 'system/message', { text: 'private instructions' }),
          user(15, [text('future append')]),
        ],
      }
      return { cursor: 14, hasMore: false, records: [user(0, [text('first')]), assistant(7, [text('latest on this page')]), user(9, [text('exclusive cursor')])] }
    },
  } })
  const first = await sessions.readNativePage('old', { throughSeq: 14 }, 'c2')
  assert.deepEqual(transcript(first), [{ role: 'user', text: 'question', offset: 0 }, { role: 'assistant', text: 'answer', offset: 0 }])
  assert.equal(first.nextCursor, 9)
  const older = await sessions.readNativePage('old', { throughSeq: 14, cursor: first.nextCursor }, 'c2')
  assert.deepEqual(transcript(older), [{ role: 'user', text: 'first', offset: 0 }, { role: 'assistant', text: 'latest on this page', offset: 0 }])
  assert.equal(older.nextCursor, null)
  const address = { kind: 'session', sessionId: 'old' }
  assert.deepEqual(requests, [
    { address, throughSeq: 14, beforeSeq: 15, maxMessages: 24 },
    { address, throughSeq: 14, beforeSeq: 9, maxMessages: 24 },
  ])
})

test('filtered pages still advance the cursor, empty snapshots elide reads, and invalid cuts fail closed', async t => {
  let calls = 0
  const sessions = fixture(t, { controller: {
    async events() {
      calls++
      return { cursor: 10, hasMore: true, records: [raw(5, 'tool/result', {}), user(7, [{ type: 'image', text: 'private' }])] }
    },
  } })
  const empty = page => ({ entries: transcript(page), nextCursor: page.nextCursor })
  assert.deepEqual(empty(await sessions.readNativePage('id', { throughSeq: 10 }, 'c3')), { entries: [], nextCursor: 5 })
  assert.deepEqual(empty(await sessions.readNativePage('id', { throughSeq: 10, cursor: 5 }, 'c3')), { entries: [], nextCursor: null })
  assert.deepEqual(empty(await sessions.readNativePage('id', { throughSeq: -1 }, 'c3')), { entries: [], nextCursor: null })
  assert.deepEqual(empty(await sessions.readNativePage('id', { throughSeq: 10, cursor: 0 }, 'c3')), { entries: [], nextCursor: null })
  for (const cut of [undefined, null, '10', -2, -0, 0.5, Infinity]) {
    await assert.rejects(sessions.readNativePage('id', { throughSeq: cut }, 'c3'), { status: 400 })
  }
  for (const cursor of [-1, -0, '2', 12, 3.1]) {
    await assert.rejects(sessions.readNativePage('id', { throughSeq: 10, cursor }, 'c3'), { status: 400 })
  }
  assert.equal(calls, 2)
})

test('long history messages are recovered in full across bounded pages without splitting surrogate pairs', async t => {
  const longText = `${'a'.repeat(47_999)}🙂${'b'.repeat(47_999)}🙂${'c'.repeat(47_999)}`
  const requests = []
  const sessions = fixture(t, { controller: {
    async events(request) {
      requests.push(request)
      return { cursor: 1, hasMore: false, records: [user(0, [text('previous')]), assistant(1, [text(longText)]), assistant(2, [text('future')])] }
    },
  } })
  const pages = []
  let cursor
  do {
    const page = await sessions.readNativePage('id', { throughSeq: 1, cursor }, 'c4')
    const rows = transcript(page)
    assert.ok(rows.reduce((sum, message) => sum + message.text.length, 0) <= 48_000)
    assert.ok(rows.every(message => /^[^\uDC00-\uDFFF]/.test(message.text) && /[^\uD800-\uDBFF]$/.test(message.text)))
    pages.unshift(rows)
    cursor = page.nextCursor
    assert.ok(pages.length < 8)
  } while (cursor !== null)
  assert.ok(pages.length > 2)
  assert.deepEqual(pages.flat().filter(message => message.role === 'user'), [{ role: 'user', text: 'previous', offset: 0 }])
  assert.equal(pages.flat().filter(message => message.role === 'assistant').map(message => message.text).join(''), longText)
  assert.deepEqual(pages.flat().filter(message => message.role === 'assistant').map(message => message.offset), [0, 2, 48_002, 96_002])
  assert.ok(requests.every(request => request.throughSeq === 1))
  await assert.rejects(sessions.readNativePage('id', { throughSeq: 1, cursor: '2:23' }, 'c4'), { status: 400 })
})

test('native history exposes sanitized text and stable message IDs across page fragments', async t => {
  const answer = 'a'.repeat(48_000) + '🙂last'
  const sessions = fixture(t, { controller: {
    async events() {
      return { cursor: 4, hasMore: false, records: [
        raw(0, 'turn/start', { turn: 1, privateField: 'private' }),
        raw(1, 'step/start', { turn: 1, step: 1 }),
        user(2, [text('question'), { type: 'file', text: 'private' }]),
        raw(3, 'tool/result', { turn: 1, text: 'private' }),
        assistant(4, [text(answer), { type: 'reasoning', text: 'private' }], 'append', 1),
        user(5, [text('future')]),
      ] }
    },
  } })
  const current = await sessions.readNativePage('local-id', { throughSeq: 4 }, 'public-id')
  assert.equal(current.hasMore, true)
  const older = await sessions.readNativePage('local-id', { throughSeq: 4, cursor: current.nextCursor }, 'public-id')
  assert.deepEqual(older.entries.map(({ event }) => event.type), ['turn/start', 'step/start', 'user/message', 'assistant/message'])
  const recentFragment = current.entries.at(-1)
  const olderFragment = older.entries.at(-1)
  assert.equal(olderFragment.sharedEnd, recentFragment.sharedOffset)
  assert.equal(olderFragment.event.data.message.id, recentFragment.event.data.message.id)
  assert.equal(olderFragment.event.data.message.content[0].text + recentFragment.event.data.message.content[0].text, answer)
  assert.doesNotMatch(JSON.stringify([current, older]), /private|local-id|future/)
})

test('model selection is local, needs a live shared session and checks the current model catalog', async t => {
  const calls = []
  let chosen
  const agents = new Map([['new', { model: {
    select: config => { calls.push(['select', config]); chosen = config },
    current: () => chosen,
  } }]])
  const groupA = { id: 'provider-1', name: 'First provider', models: [{ id: 'model-a', name: 'Available model' }] }
  const groupB = { id: 'provider-2', name: 'Second provider', models: [{ id: 'model-a', name: 'Another model' }] }
  let routableProviders = ['provider-1', 'provider-2']
  const sessions = fixture(t, {
    agents,
    controller: {
      async create() { calls.push(['create']); return { sessionId: 'new' } },
      async rename() {},
      async resolveAgent() { assert.fail('Model selection cannot resume a session') },
      async selectModel() { assert.fail('The session-controller entry point saves the host default') },
      async modelCatalog() { return { routableProviders, groups: [groupA, groupB] } },
    },
    llm: { async resolveCallConfig(config) { calls.push(['validate', config]) } },
  })
  await assert.rejects(sessions.modelOptions('history'), { status: 403 })
  await assert.rejects(sessions.create('workspace', 'New', () => { throw new Error('revoked') }), /revoked/)
  assert.deepEqual(calls, [])
  await sessions.create('workspace', 'New', () => { calls.push(['create guard']) })
  assert.deepEqual(calls.splice(0), [['create guard'], ['create']])
  const first = await sessions.modelOptions('new')
  assert.deepEqual(first.groups.map(group => group.id), ['provider-1', 'provider-2'])
  assert.deepEqual(first.groups.map(group => group.models.map(model => model.name)), [['Available model'], ['Another model']])
  assert.equal(first.current, null)
  routableProviders = ['provider-1']
  assert.deepEqual((await sessions.modelOptions('new')).groups.map(group => group.id), ['provider-1'])
  await assert.rejects(sessions.changeModel('new', { provider: 'provider-2', model: 'model-a' }, () => assert.fail('invalid choice')), { status: 400 })
  await assert.rejects(sessions.changeModel('new', { provider: 'invented', model: 'model-a' }, () => assert.fail('invalid choice')), { status: 400 })
  assert.deepEqual(calls, [])
  const config = { provider: 'provider-1', model: 'model-a' }
  await assert.rejects(sessions.changeModel('new', config, () => { throw new Error('permission revoked') }), /permission revoked/)
  assert.deepEqual(calls.splice(0), [['validate', config]])
  const applied = await sessions.changeModel('new', config, () => { calls.push(['change guard']) })
  assert.deepEqual(applied.current, config)
  assert.deepEqual(calls.splice(0), [['validate', config], ['change guard'], ['select', config]])
  agents.delete('new')
  await assert.rejects(sessions.modelOptions('new'), { status: 409 })
  await assert.rejects(sessions.changeModel('new', config, () => assert.fail('cold session')), { status: 409 })
})

test('model mutation detects an agent replacement during asynchronous validation', async t => {
  const agents = new Map()
  const unreachable = { model: { select: () => assert.fail('agent replaced') } }
  agents.set('new', unreachable)
  const sessions = fixture(t, {
    agents,
    controller: {
      async create() { return { sessionId: 'new' } },
      async rename() {},
      async modelCatalog() { return { routableProviders: ['p'], groups: [{ id: 'p', models: [{ id: 'm' }] }] } },
    },
    llm: { async resolveCallConfig() { agents.set('new', { ...unreachable }) } },
  })
  await sessions.create('w', 'New')
  await assert.rejects(sessions.changeModel('new', { provider: 'p', model: 'm' }, () => assert.fail('stale agent')), { status: 409 })
})

test('a durable user message keeps the submission id so the sender can retire its echo', async t => {
  const rpcId = 'req_0123456789abcdef'
  const sessions = fixture(t, { controller: {
    async events() {
      return { records: [
        raw(1, 'turn/start', { turn: 1 }),
        raw(2, 'user/message', { role: 'user', source: { kind: 'user', rpcId }, content: [text('hello from the guest')] }),
      ], hasMore: false, cursor: 2 }
    },
  } })
  const page = await sessions.readNativePage('local-id', { throughSeq: 2 }, 'public-id')
  const entry = page.entries.find(({ event }) => event.type === 'user/message')
  assert.equal(entry.event.data.source.kind, 'user')
  assert.equal(entry.event.data.source.rpcId, rpcId)
})

test('a user message without a submission id stays wire compatible', async t => {
  const sessions = fixture(t, { controller: {
    async events() {
      return { records: [
        raw(1, 'turn/start', { turn: 1 }),
        raw(2, 'user/message', { role: 'user', source: { kind: 'user' }, content: [text('no id')] }),
      ], hasMore: false, cursor: 2 }
    },
  } })
  const page = await sessions.readNativePage('local-id', { throughSeq: 2 }, 'public-id')
  const entry = page.entries.find(({ event }) => event.type === 'user/message')
  assert.deepEqual(entry.event.data.source, { kind: 'user' })
})

test('releasing a conversation restores its tool access', async t => {
  let disposed = 0
  const agent = { ctx: { tools: { restrict: () => () => { disposed++ } } } }
  const sessions = fixture(t, {
    agents: new Map([['shared-1', agent]]),
    controller: {
      async resolveAgent() { return { agent } },
      async prompt() { return { accepted: true } },
    },
  })
  sessions.restore('shared-1')
  await sessions.prompt('shared-1', 'hello', 'req_0000000000000001', () => {})
  assert.equal(disposed, 0)
  sessions.release('shared-1')
  assert.equal(disposed, 1)
  await assert.rejects(sessions.prompt('shared-1', 'again', 'req_0000000000000002', () => {}), { status: 403 })
})

test('releasing an unknown conversation is a no-op', async t => {
  const sessions = fixture(t)
  sessions.release('never-shared')
  sessions.restore('kept')
  sessions.release('never-shared')
  await assert.rejects(sessions.prompt('never-shared', 'x', 'req_0000000000000003', () => {}), { status: 403 })
})

test('a native page reports the earliest raw event it actually contains', async t => {
  const sessions = fixture(t, { controller: {
    async events() {
      return { records: [
        raw(1, 'turn/start', { turn: 1 }),
        raw(2, 'user/message', { role: 'user', source: { kind: 'user' }, content: [text('hello')] }),
        raw(3, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
      ], hasMore: false, cursor: 3 }
    },
  } })
  const page = await sessions.readNativePage('local-id', { throughSeq: 3 }, 'public-id')
  assert.equal(page.firstSeq, 1)
  assert.equal(page.hasMore, false)
})


test('a reply that only called tools still produces a visible line', async t => {
  // A shared turn whose assistant message carried nothing but a tool call used to disappear from
  // the transcript entirely: the reader saw a question and then nothing at all.
  const sessions = fixture(t, { controller: { async events() {
    return { records: [
      raw(1, 'turn/start', { turn: 1 }),
      user(2, [text('run it')]),
      assistant(3, [{ type: 'tool-call', name: 'bash', input: {} }], 'append', 1),
      raw(4, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
    ], hasMore: false, cursor: 4 }
  } } })
  const page = await sessions.readNativePage('local-id', { throughSeq: 4 }, 'public-id')
  assert.deepEqual(transcript(page).map(line => line.text), ['run it', '已调用工具：bash'])
})

test('session prompts forward delivery mode and image blocks', async t => {
  let captured
  const agent = { ctx: { tools: { restrict: () => () => {} } } }
  const sessions = fixture(t, { controller: {
    async resolveAgent() { return { agent } },
    async prompt(request) { captured = request; return { accepted: true } },
  } })
  sessions.restore('shared-1')
  const image = { type: 'image', mediaType: 'image/png', data: 'AAAA' }
  assert.deepEqual(await sessions.prompt('shared-1', 'look', 'req_1', () => {}, { mode: 'steer', images: [image] }), { accepted: true })
  assert.equal(captured.mode, 'steer')
  assert.deepEqual(captured.content, [{ type: 'text', text: 'look' }, image])
})

test('session commands use the host typert gateway and fall back when it is unavailable', async t => {
  const requests = []
  const agent = { ctx: { tools: { restrict: () => () => {} } } }
  const sessions = fixture(t, {
    controller: { async resolveAgent() { return { agent } } },
    get: name => name === 'typertGateway' ? {
      async invoke(request) {
        requests.push(request)
        return { commandId: 'cmd-1', result: { kind: 'success', text: 'done' } }
      },
    } : undefined,
  })
  sessions.restore('shared-1')
  const outcome = await sessions.command('shared-1', '/clear', () => {})
  assert.equal(outcome.handled, true)
  assert.equal(requests[0].namespace, 'commands')
  assert.equal(requests[0].method, 'execute')
  assert.deepEqual(requests[0].args, { agentId: 'shared-1', line: '/clear', submittedAttachments: [] })
  const fallback = fixture(t, { controller: { async resolveAgent() { return { agent } } } })
  fallback.restore('shared-1')
  assert.deepEqual(await fallback.command('shared-1', '/clear', () => {}), { handled: false })
})

test('session head maps the tail message watermark into the native seq domain', async t => {
  const sessions = fixture(t, { controller: {
    async events() {
      return { records: [
        raw(1, 'turn/start', { turn: 1 }),
        user(2, [text('hello')]),
        raw(3, 'tool/call', { name: 'bash', input: { secret: true } }),
        assistant(4, [text('answer')], 'append', 1),
      ], hasMore: false, cursor: 4 }
    },
  } })
  assert.deepEqual(await sessions.head('shared-1'), { seq: 20, known: true, running: false })
})

test('image-only messages stay in native pages as attachment references', async t => {
  const image = { type: 'image', mediaType: 'image/png', attachment: { attachmentId: 'sha256:img', mediaType: 'image/png', width: 10, height: 20 } }
  const sessions = fixture(t, { controller: {
    async events() {
      return { records: [
        raw(2, 'user/message', { role: 'user', source: { kind: 'user' }, content: [image] }),
      ], hasMore: false, cursor: 2 }
    },
  } })
  const page = await sessions.readNativePage('local-id', { throughSeq: 2 }, 'public-id')
  const messages = page.entries.filter(({ event }) => event.type === 'user/message' || event.type === 'assistant/message')
  assert.equal(messages.length, 1)
  const entry = messages[0]
  assert.deepEqual(entry.event.data.content, [image])
})

test('session attachments read bytes through the host gateway after approval', async t => {
  const requests = []
  const attachment = { attachmentId: 'sha256:img', mediaType: 'image/png' }
  const sessions = fixture(t, {
    get: name => name === 'typertGateway' ? {
      async invoke(request) {
        requests.push(request)
        return { attachment, data: 'QUJD' }
      },
    } : undefined,
  })
  sessions.restore('shared-1')
  const result = await sessions.readAttachment('shared-1', attachment, () => {})
  assert.deepEqual(result, { attachment, data: 'QUJD' })
  assert.equal(requests[0].namespace, 'session')
  assert.equal(requests[0].method, 'attachment')
  assert.deepEqual(requests[0].args, { request: { sessionId: 'shared-1', attachment } })
})

test('session cancel calls the controller for a restricted shared session', async t => {
  const cancelled = []
  const sessions = fixture(t, { controller: {
    async cancel(request) { cancelled.push(request); return { accepted: true } },
  } })
  sessions.restore('shared-1')
  assert.deepEqual(await sessions.cancel('shared-1', () => {}), { accepted: true })
  assert.deepEqual(cancelled, [{ sessionId: 'shared-1' }])
  await assert.rejects(sessions.cancel('never-shared', () => {}), { status: 403 })
})

test('the page bound comes from the controller cursor, not the last visible message', async t => {
  const seen = []
  const sessions = fixture(t, { controller: {
    async state() { return { cursor: 9 } },
    async events({ throughSeq }) { seen.push(throughSeq); return { records: [], hasMore: false, cursor: 9 } },
  } })
  assert.equal(await sessions.latestSeq('local-id'), 9)
  assert.deepEqual(seen, [])
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { listen, callPeerStream, formatSseFrame, parseSseBlock } from '../src/transport.mjs'

test('SSE frames round-trip without losing nested data', () => {
  const frame = { type: 'entries', entries: [{ event: { seq: 12, data: { text: 'a\nb' } } }], running: true }
  const text = formatSseFrame(frame)
  assert.match(text, /^event: entries\ndata: /)
  assert.deepEqual(parseSseBlock(text.trimEnd()), frame)
  assert.equal(parseSseBlock(': keepalive'), null)
})

test('conversation stream sends SSE frames over the real TLS listener', async t => {
  const seen = []
  const streamDispatch = async (_input, _address, send, signal) => {
    await send({ type: 'entries', entries: [{ type: 'event', event: { type: 'assistant/message', seq: 300, data: {} } }], running: false, nextSeq: 300 })
    await new Promise(resolve => {
      if (signal.aborted) { resolve(); return }
      signal.addEventListener('abort', resolve, { once: true })
      setTimeout(resolve, 2000).unref?.()
    })
  }
  const listener = await listen('::1', 0, async () => ({ ok: true }), 'ipv6', undefined, streamDispatch)
  t.after(() => listener.close())
  const controller = new AbortController()
  const received = []
  await callPeerStream({ mode: 'ipv6', address: '::1', port: listener.port }, { action: 'conversationStream', conversationId: 'c1' }, undefined, {
    signal: controller.signal,
    onFrame: async frame => {
      received.push(frame)
      if (frame.type === 'entries') controller.abort()
    },
  })
  assert.equal(received.length, 1)
  assert.equal(received[0].type, 'entries')
  assert.equal(received[0].nextSeq, 300)
  assert.deepEqual(seen, [])
})

test('frameBatch groups consecutive stream frames into one batch envelope', async t => {
  const streamDispatch = async (_input, _address, send) => {
    await send({ type: 'stream', stream: { attemptId: 'a1', offset: 0, delta: 'A' } })
    await send({ type: 'stream', stream: { attemptId: 'a1', offset: 1, delta: 'B' } })
    await new Promise(resolve => setTimeout(resolve, 80))
    await send({ type: 'ready', at: 1 })
  }
  const listener = await listen('::1', 0, async () => ({ ok: true }), 'ipv6', undefined, streamDispatch)
  t.after(() => listener.close())
  const received = []
  await callPeerStream(
    { mode: 'ipv6', address: '::1', port: listener.port },
    { action: 'conversationStream', frameBatch: true },
    undefined,
    { onFrame: async frame => { received.push(frame) } },
  )
  assert.equal(received[0].type, 'batch')
  assert.deepEqual(received[0].events.map(event => event.stream.delta), ['A', 'B'])
  assert.equal(received[1].type, 'ready')
})

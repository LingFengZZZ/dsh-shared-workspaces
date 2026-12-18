import assert from 'node:assert/strict'
import test from 'node:test'
import { WIRE_LIMITS, transcriptMessage, cutAssistantChunk, cutMessageContent } from '../src/wire-cut.mjs'
import { visibleMessages } from '../src/sessions.mjs'

const userEvent = content => ({ type: 'user/message', seq: 2, data: { role: 'user', source: { kind: 'user', rpcId: 'req_123' }, content } })
const assistantEvent = content => ({ type: 'assistant/message', seq: 3, data: { message: { role: 'assistant', source: { kind: 'model' }, content } } })

test('only user text and optional reasoning survive the shared wire cut', () => {
  const user = transcriptMessage(userEvent([
    { type: 'text', text: 'hello' },
    { type: 'file', receiptId: 'secret-file' },
    { type: 'image', mediaType: 'image/png', data: 'SECRET_IMAGE' },
  ]))
  assert.deepEqual(user, { role: 'user', text: 'hello', rpcId: 'req_123' })
  const assistant = assistantEvent([
    { type: 'reasoning', text: 'hidden chain' },
    { type: 'tool-call', name: 'write', arguments: { path: 'secret.txt', content: 'SECRET_FILE' } },
    { type: 'text', text: 'answer' },
  ])
  assert.deepEqual(transcriptMessage(assistant), { role: 'assistant', text: 'answer' })
  assert.deepEqual(transcriptMessage(assistant, Infinity, true), { role: 'assistant', text: 'answer', reasoning: 'hidden chain' })
  assert.equal(JSON.stringify(transcriptMessage(assistant, Infinity, true)).includes('SECRET_FILE'), false)
})

test('image blocks survive only as sanitized attachment references', () => {
  const event = userEvent([
    { type: 'text', text: 'look' },
    { type: 'image', mediaType: 'image/png', name: 'shot.png', attachment: { attachmentId: 'sha256:img', mediaType: 'image/png', width: 10, height: 20, data: 'SECRET' } },
    { type: 'image', mediaType: 'image/png', data: 'INLINE_SECRET' },
  ])
  const cut = transcriptMessage(event)
  assert.equal(cut.text, 'look')
  assert.deepEqual(cut.images, [{
    type: 'image', mediaType: 'image/png', name: 'shot.png',
    attachment: { attachmentId: 'sha256:img', mediaType: 'image/png', width: 10, height: 20 },
  }])
  assert.equal(JSON.stringify(cut).includes('SECRET'), false)
  const imageOnly = transcriptMessage(userEvent([
    { type: 'image', mediaType: 'image/png', attachment: { attachmentId: 'sha256:only', mediaType: 'image/png' } },
  ]))
  assert.equal(imageOnly.text, '')
  assert.equal(imageOnly.images.length, 1)
})

test('tool-only assistant turns keep only tool names, never arguments or results', () => {
  const event = assistantEvent([
    { type: 'tool-call', name: 'bash', arguments: { command: 'cat /etc/secret' } },
    { type: 'tool_call', toolName: 'read_file', args: { path: 'private.txt' } },
  ])
  const cut = transcriptMessage(event)
  assert.deepEqual(cut, { role: 'assistant', text: '已调用工具：bash, read_file' })
  assert.equal(JSON.stringify(cut).includes('secret'), false)
  assert.equal(JSON.stringify(cut).includes('private.txt'), false)
})

test('live assistant stream accepts only bounded text deltas', () => {
  assert.equal(cutAssistantChunk({ type: 'chunk', chunk: { type: 'text-delta', text: 'hi' } }, 0), 'hi')
  assert.equal(cutAssistantChunk({ type: 'chunk', chunk: { type: 'reasoning-delta', text: 'think' } }, 0), null)
  assert.equal(cutAssistantChunk({ type: 'chunk', chunk: { type: 'tool-call-delta', argumentsDelta: 'SECRET' } }, 0), null)
  assert.equal(cutAssistantChunk({ type: 'chunk', chunk: { type: 'text-delta', text: 'abcdef' } }, WIRE_LIMITS.streamTextChars - 2), 'ab')
  assert.equal(cutAssistantChunk({ type: 'chunk', chunk: { type: 'text-delta', text: 'more' } }, WIRE_LIMITS.streamTextChars), null)
})

test('visibleMessages and synthesized content use the same cut limits', () => {
  const rows = visibleMessages([{ event: userEvent([{ type: 'text', text: 'a'.repeat(WIRE_LIMITS.liveMessageChars + 5) }]) }])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].text.length, WIRE_LIMITS.liveMessageChars)
  assert.deepEqual(cutMessageContent('answer'), [{ type: 'text', text: 'answer' }])
  assert.deepEqual(cutMessageContent('answer', 'thought'), [{ type: 'reasoning', text: 'thought' }, { type: 'text', text: 'answer' }])
})

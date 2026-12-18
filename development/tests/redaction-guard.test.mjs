import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// One redaction path, or none: the live stream and the history pages must build their rows from the
// same extractor, and native entries must come from the same builder. Two implementations drift
// into "the stream still carries reasoning while a reload does not".
const sessions = await readFile(new URL('../src/sessions.mjs', import.meta.url), 'utf8')
const collaboration = await readFile(new URL('../src/collaboration.mjs', import.meta.url), 'utf8')
const wireCut = await readFile(new URL('../src/wire-cut.mjs', import.meta.url), 'utf8')

const occurrences = (text, needle) => text.split(needle).length - 1

test('one message extractor serves both the live view and the history page', () => {
  assert.equal(occurrences(wireCut, 'function transcriptMessage('), 1, 'one extractor definition')
  assert.equal(occurrences(sessions, 'function transcriptMessage('), 0, 'sessions must import the extractor')
  assert.equal(occurrences(sessions, 'transcriptMessage('), 3, 'visibleMessages + historyPage + head probe')
  assert.equal(occurrences(collaboration, 'cutAssistantChunk('), 1, 'live stream uses the shared text-delta cut')
  assert.match(sessions, /export function visibleMessages\(records\) \{\n  return records\.map\(\(\{ event \}\) => transcriptMessage\(/)
  assert.match(sessions, /const message = transcriptMessage\(event, Infinity, reasoning === true\)/)
})

test('native entries have exactly one builder', () => {
  assert.equal(occurrences(sessions, 'function nativeHistoryEntries'), 1)
  assert.equal(occurrences(sessions, 'nativeHistoryEntries('), 2, 'definition + one call site')
  assert.equal(occurrences(sessions, "type: 'event'"), 2, 'only nativeHistoryEntries constructs wire entries')
})

test('every native page the host serves goes through readNativePage', () => {
  assert.equal(occurrences(collaboration, 'readNativePage'), 3, 'conversation, watch tail, replay')
  assert.equal(occurrences(collaboration, 'nativeEntries'), 0, 'no second path may read raw entries')
})

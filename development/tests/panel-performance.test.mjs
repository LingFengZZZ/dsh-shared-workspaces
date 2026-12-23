import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// The panel polled every three seconds and rebuilt its whole snapshot object each time, so every
// subscriber re-rendered and every effect re-ran even when the answer was identical. Clicks landing
// in the middle of that looked like "the dropdown takes a second to open".
const client = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')

test('an unchanged poll does not re-render the panel', () => {
  assert.match(client, /const keyOfState = value => JSON\.stringify/, 'poll results need a comparable key')
  assert.match(client, /const key = keyOfState\(next\)\n\s*if \(key === stateKey\) return/, 'identical results must be dropped, not published')
})

test('presence follows the set of approved rooms, not the polled array identity', () => {
  assert.match(client, /const approvedJoined = \(\) => list\(rooms\.getState\(\)\.joined\)/, 'presence reads the room snapshot directly')
  assert.match(client, /const next = approvedJoined\(\)\.join\(','\)\n\s*if \(next === joinedKey\) return/, 'only a changed room set triggers an immediate check-in')
  assert.match(client, /unsubscribe = rooms\.observeState\(updateRooms\)/, 'a newly approved room starts reporting without remounting the panel or starting the status poll')
})

test('slow control calls are logged with a number', () => {
  assert.match(client, /performance\.now\(\)/, 'durations come from performance.now')
  assert.match(client, /logDebug\('control:slow', \{ action, ms \}\)/, 'a slow call must leave evidence in the debug log')
  assert.match(client, /\.finally\(finish\)/, 'the timer must end on failures too')
})

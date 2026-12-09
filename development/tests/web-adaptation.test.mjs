import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { durablePath } from '../src/collaboration.mjs'

// Web users reach the panel from a browser: a phone screen, a background tab, or a second tab of
// the same page. None of those existed when the panel was written for the desktop window.

const client = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')

test('a stored workspace path follows the host platform, not Windows', () => {
  // Windows hosts keep their rule exactly as before.
  assert.equal(durablePath('C:\\projects\\a', 'win32'), true)
  assert.equal(durablePath('c:\\projects\\a', 'win32'), true)
  assert.equal(durablePath('\\projects\\a', 'win32'), false)
  assert.equal(durablePath('C:\\', 'win32'), false)
  // A Linux or macOS host stores POSIX paths; validating those with the Windows rule dropped every
  // room on restart.
  assert.equal(durablePath('/home/me/projects/a', 'linux'), true)
  assert.equal(durablePath('/home/me/../me/projects', 'linux'), false)
  assert.equal(durablePath('/', 'linux'), false)
  assert.equal(durablePath('C:\\projects\\a', 'linux'), false)
  assert.equal(durablePath('/Users/me/projects', 'darwin'), true)
  assert.equal(durablePath('', 'linux'), false)
})

test('a hidden tab stops polling and tells the room why', () => {
  assert.match(client, /document\.addEventListener\('visibilitychange'/, 'visibility must be observed')
  assert.match(client, /document\.visibilityState !== 'hidden'/)
  assert.match(client, /rooms\.setLive\(pageVisible && tabLeader\)/, 'polling follows visibility and leadership')
  assert.match(client, /callControl\('presence', \{ shareId: item\.id, visible: pageVisible \}\)/, 'the room learns about the background tab')
  assert.match(client, /memberBackground/, 'the roster names the background state instead of "offline"')
})

test('only one tab per browser polls', () => {
  assert.match(client, /navigator\.locks/, 'leader election must use the browser lease')
  assert.match(client, /dsh-shared-workspaces-poller/)
  assert.match(client, /setTabLeader\(false\)[\s\S]{0,200}setTabLeader\(true\)/, 'a follower only becomes leader when the lease is granted')
})

test('the panel reflows for a phone screen', () => {
  assert.match(client, /matchMedia\('\(max-width: 640px\)'\)/)
  assert.match(client, /narrow \? null : h\('div'/, 'the three-column header disappears on a narrow screen')
  assert.match(client, /gridTemplateColumns: '1fr', rowGap: 2/, 'file rows stack instead of squeezing')
})

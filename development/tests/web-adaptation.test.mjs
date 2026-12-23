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
  // Forward slashes are the same folder on Windows and used to be rejected.
  assert.equal(durablePath('C:/projects/a', 'win32'), true)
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

test('a hidden tab stops polling and reports its own background presence', () => {
  assert.match(client, /document\.addEventListener\('visibilitychange'/, 'visibility must be observed')
  assert.match(client, /document\.visibilityState !== 'hidden'/)
  assert.match(client, /rooms\.setLive\(pageVisible && tabLeader\)/, 'polling follows visibility and leadership')
  assert.match(client, /const clientId = `page-\$\{crypto\.randomUUID\(\)\}`/, 'every open page owns a distinct presence lease')
  assert.match(client, /const heartbeatMs = 5_000/, 'a foreground page checks in independently of the room poll')
  assert.match(client, /window\.addEventListener\('pagehide', pageHidden\)/, 'closing or leaving the page must announce departure')
  assert.match(client, /window\.addEventListener\('pageshow', pageShown\)/, 'a page restored from the back-forward cache resumes reporting')
  assert.match(client, /void callControl\('presence', \{ shareId, \.\.\.fields \}, undefined, keepalive \? \{ keepalive: true \} : undefined\)/, 'leaving uses a request that survives page unload')
  assert.match(client, /keepalive: true/, 'the final presence message can outlive the page')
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

// Typed paths and an opened log used to vanish whenever the user switched tabs: the panel is
// remounted on every tab change, and component state does not survive that.
test('panel inputs survive the tab switch that remounts the panel', () => {
  assert.match(client, /const panelMemory = \{/, 'a module-level memory is required')
  assert.match(client, /useSyncExternalStore\(subscribePanelMemory, \(\) => panelMemory\.patchRoot\)/)
  assert.match(client, /localStorage\.setItem\('sw-patch-root'/, 'the typed directory is worth remembering across restarts too')
  assert.match(client, /const \[log, setLog\] = useState\(null\)/, 'the log tail is owned by the details component')
})

test('remote management is marked by the host socket, not inferred from browser hostname', () => {
  assert.match(client, /snapshot\.remote \? h\('div'/)
  assert.match(client, /remote: data\?\.remote === true/)
  assert.doesNotMatch(client, /function remoteBrowser\(\)/)
})

// A typed directory is usually the DSH folder, not the runtime inside it; and pnpm resolves a
// package to a path whose last node_modules is not the install root.
test('a typed folder resolves to the runtime inside it', async () => {
  const { resolveTypedRoot, rootFromPackageJson } = await import('../src/core-patch.mjs')
  assert.equal(rootFromPackageJson('C:/p/node_modules/.pnpm/@d+p@1/node_modules/@d/p/package.json'), 'C:/p')
  assert.equal(rootFromPackageJson('C:/p/node_modules/@d/p/package.json'), 'C:/p')
  // Neither of these is a DSH install, so nothing is invented.
  assert.equal(resolveTypedRoot('C:/definitely/not/here'), null)
  assert.equal(resolveTypedRoot(''), null)
})

test('an old Safari still gets the narrow-screen listener', () => {
  assert.match(client, /query\.addListener\?\.\(update\)/, 'legacy addListener fallback')
  assert.match(client, /query\.removeListener\?\.\(update\)/)
})

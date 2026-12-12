import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// The debug toggle lost its state because toggleDebug lived inside apply() while the checkbox was
// rendered by a module-level component: the click threw a ReferenceError, so the flag never
// changed and the panel re-mounted with the stored value. These assertions keep the flag module
// scoped and make sure a collaborator's lines reach the host log too.
const client = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')
const host = await readFile(new URL('../src/collaboration.mjs', import.meta.url), 'utf8')
const logPath = await readFile(new URL('../src/log-path.mjs', import.meta.url), 'utf8')
const manifest = JSON.parse(await readFile(new URL('../src/package.json', import.meta.url), 'utf8'))

test('the debug flag is a module-level store and the management panel uses the native switch', () => {
  const toggle = client.indexOf('function toggleDebug(next = !debugOn) {')
  const panel = client.indexOf('function ManagementPanel({')
  assert.notEqual(toggle, -1, 'toggleDebug must exist')
  assert.notEqual(panel, -1, 'MainPanel must exist')
  assert.ok(toggle < panel, 'toggleDebug must be defined outside the component')
  assert.match(client, /function subscribeDebug\(listener\)/)
  assert.match(client, /const debugEnabled = useSyncExternalStore\(subscribeDebug, \(\) => debugOn\)/)
  assert.match(client, /h\(NativeSwitch, \{ checked: debugEnabled,[\s\S]{0,80}onChange: next => toggleDebug\(next\) \}\)/)
  assert.doesNotMatch(client, /defaultChecked: debugOn/)
})

test('turning the native switch on writes a marker so the log file appears', () => {
  const body = client.slice(client.indexOf('function toggleDebug(next = !debugOn) {'), client.indexOf('function flushDebug()'))
  assert.match(body, /setDebugOn\(next\)/)
  assert.match(body, /if \(next\) logDebug\('debug', \{ on: true \}\)/)
  assert.match(client, /localStorage\.setItem\('sw-debug', debugOn \? '1' : '0'\)/)
})

test('the panel explains where the log file lives', () => {
  assert.match(client, /debugPathHint: '[^']*\$\$?DSH_HOME\/shared-workspaces-debug\.log/)
  assert.match(client, /title: t\('debugPathHint'\)/)
})

test('a collaborator may send debug lines and the host tags them with the device name', () => {
  assert.match(host, /const remoteActions = new Set\(\[[^\]]*'debugLog'[^\]]*\]\)/)
  assert.match(host, /case 'debugLog':\s*\n\s*appendDebugLines\(`\[\$\{device\?\.label \?\? 'device'\}\] `, input\.lines\)/)
})

test('the host writes both host and collaborator lines to $DSH_HOME, with a fallback', () => {
  assert.match(host, /function appendDebugLines\(prefix, lines\)/)
  // A web host may run where the home directory is read-only, so the write walks the candidate list.
  assert.match(host, /for \(const file of debugLogCandidates\(\)\)/)
  assert.match(host, /noteLogWrite\(file, text\.length\)/)
  assert.match(host, /noteLogFailure\(lastError/)
  assert.match(logPath, /join\(configured \|\| join\(homedir\(\), '\.dsh'\), 'shared-workspaces-debug\.log'\)/)
  assert.match(logPath, /join\(tmpdir\(\), 'dsh-shared-workspaces', 'shared-workspaces-debug\.log'\)/)
  assert.match(host, /if \(size >= 4 \* 1024 \* 1024\) break/)
})

test('the log state reports where the last write landed', async () => {
  const { logState, noteLogFailure, noteLogWrite, debugLogCandidates } = await import('../src/log-path.mjs')
  const [primary, fallback] = debugLogCandidates()
  noteLogWrite(primary, 10)
  assert.deepEqual({ path: logState().path, error: logState().error, fallback: logState().fallback }, { path: primary, error: null, fallback: false })
  noteLogWrite(fallback, 5)
  assert.equal(logState().path, fallback)
  assert.equal(logState().fallback, true)
  noteLogFailure(new Error('disk full'))
  assert.equal(logState().error, 'disk full')
})

test('the panel header shows the packaged version so a stale bundle is obvious', () => {
  const match = /const PLUGIN_VERSION = '([^']+)'/.exec(client)
  assert.ok(match, 'PLUGIN_VERSION must be declared')
  assert.equal(match[1], manifest.version)
  assert.match(client, /`v\$\{PLUGIN_VERSION\}`/)
})

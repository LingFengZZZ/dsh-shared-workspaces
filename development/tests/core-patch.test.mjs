import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyCorePatch, corePatchStatus, dshRootCandidates, isDshRoot, resolveDshRoot, rootFromPackageJson } from '../src/core-patch.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const sha = value => createHash('sha256').update(value).digest('hex')

async function fixture(t, { dshVersion = '0.2.2-rc.5', manifestSha, omitSource = false, native = false } = {}) {
  const temporary = await mkdtemp(path.join(here, 'core-patch-test-'))
  t.after(() => rm(temporary, { recursive: true, force: true }))
  const root = path.join(temporary, 'dsh')
  const payload = path.join(temporary, 'payload')
  // Real package names always carry the dsh- prefix; the manifest validator enforces it.
  const packages = { 'dsh-pkg-a': '0.2.2-rc.5', 'dsh-pkg-b': '0.2.2-rc.5' }
  await mkdir(root, { recursive: true })
  await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-desktop-runtime', version: dshVersion }))
  const files = []
  for (const name of Object.keys(packages)) {
    const dir = path.join(root, 'node_modules', '@deepseek-ai', name)
    await mkdir(path.join(dir, 'lib'), { recursive: true })
    await writeFile(path.join(dir, 'package.json'), JSON.stringify({ name, version: '0.2.2-rc.5' }))
    await writeFile(path.join(dir, 'lib', 'client.js'), `stock-${name}`)
    if (!(omitSource && name === 'dsh-pkg-b')) {
      const source = path.join(payload, 'files', name, 'lib', 'client.js')
      await mkdir(path.dirname(source), { recursive: true })
      await writeFile(source, `patched-${name}`)
    }
    files.push({ package: name, path: 'lib/client.js', sha256: manifestSha ?? sha(`patched-${name}`) })
  }
  // The status probe reads this exact package to answer "does this build already have the API?".
  const controller = path.join(root, 'node_modules', '@deepseek-ai', 'dsh-api-session-controller')
  await mkdir(path.join(controller, 'lib'), { recursive: true })
  await writeFile(path.join(controller, 'package.json'), JSON.stringify({ name: 'dsh-api-session-controller', version: '0.2.2-rc.5' }))
  await writeFile(path.join(controller, 'lib', 'client.js'), native ? 'export const x = "registerExternalSession"' : 'stock-controller')
  await mkdir(payload, { recursive: true })
  await writeFile(path.join(payload, 'manifest.json'), JSON.stringify({ name: 'test', dshVersion: '0.2.2-rc.5', packages, files }))
  return { root, payload }
}

test('installing the bundled patch replaces the libraries and keeps a backup', async t => {
  const { root, payload } = await fixture(t)
  const result = await applyCorePatch({ root, payload })
  assert.equal(result.installed, 2)
  assert.equal(result.restartRequired, true)
  assert.equal(await readFile(path.join(root, 'node_modules', '@deepseek-ai', 'dsh-pkg-a', 'lib', 'client.js'), 'utf8'), 'patched-dsh-pkg-a')
  assert.equal(await readFile(path.join(result.backupDir, 'dsh-pkg-b', 'lib', 'client.js'), 'utf8'), 'stock-dsh-pkg-b')
  const backups = (await readdir(root)).filter(name => name.startsWith('core-patch-backup-'))
  assert.equal(backups.length, 1)
})

test('a different DSH version is refused before anything is written', async t => {
  const { root, payload } = await fixture(t, { dshVersion: '0.2.1' })
  await assert.rejects(applyCorePatch({ root, payload }), { status: 409 })
  assert.equal(await readFile(path.join(root, 'node_modules', '@deepseek-ai', 'dsh-pkg-a', 'lib', 'client.js'), 'utf8'), 'stock-dsh-pkg-a')
  assert.deepEqual((await readdir(root)).filter(name => name.startsWith('core-patch-backup-')), [])
})

test('a manifest pointing outside the package tree is rejected', async t => {
  const { root, payload } = await fixture(t)
  const manifestPath = path.join(payload, 'manifest.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  manifest.files[0].path = '../../evil.js'
  await writeFile(manifestPath, JSON.stringify(manifest))
  await assert.rejects(applyCorePatch({ root, payload }), { status: 500 })
})

test('a missing payload file mid-install rolls the earlier files back', async t => {
  const { root, payload } = await fixture(t, { omitSource: true })
  await assert.rejects(applyCorePatch({ root, payload }))
  assert.equal(await readFile(path.join(root, 'node_modules', '@deepseek-ai', 'dsh-pkg-a', 'lib', 'client.js'), 'utf8'), 'stock-dsh-pkg-a')
  assert.equal(await readFile(path.join(root, 'node_modules', '@deepseek-ai', 'dsh-pkg-b', 'lib', 'client.js'), 'utf8'), 'stock-dsh-pkg-b')
})

test('status counts how many patched files are actually on disk', async t => {
  const { root, payload } = await fixture(t)
  const before = await corePatchStatus({ root, payload })
  assert.deepEqual({ installed: before.installed, total: before.total, complete: before.complete }, { installed: 0, total: 2, complete: false })
  await applyCorePatch({ root, payload })
  const after = await corePatchStatus({ root, payload })
  assert.deepEqual({ installed: after.installed, total: after.total, complete: after.complete }, { installed: 2, total: 2, complete: true })
})

test('status reports a partial install instead of claiming success', async t => {
  const { root, payload } = await fixture(t)
  await applyCorePatch({ root, payload })
  await writeFile(path.join(root, 'node_modules', '@deepseek-ai', 'dsh-pkg-b', 'lib', 'client.js'), 'reverted')
  const status = await corePatchStatus({ root, payload })
  assert.equal(status.installed, 1)
  assert.equal(status.complete, false)
})

test('status refuses a DSH whose version the payload was not built for', async t => {
  const { root, payload } = await fixture(t, { dshVersion: '0.2.1' })
  const status = await corePatchStatus({ root, payload })
  assert.equal(status.supported, false)
  assert.equal(status.reason, 'dsh-version-mismatch')
  assert.equal(status.dshVersion, '0.2.1')
})

test('a complete install is never written again', async t => {
  const { root, payload } = await fixture(t)
  const first = await applyCorePatch({ root, payload })
  assert.equal(first.installed, 2)
  const before = await readdir(root)
  const second = await applyCorePatch({ root, payload })
  assert.equal(second.installed, 0)
  assert.equal(second.unchanged, true)
  // No second backup: the guard returns before the copy loop starts.
  assert.deepEqual(await readdir(root), before)
  assert.equal(await readFile(path.join(root, 'node_modules', '@deepseek-ai', 'dsh-pkg-a', 'lib', 'client.js'), 'utf8'), 'patched-dsh-pkg-a')
})

test('status reports the install it found and how many files match', async t => {
  const { root, payload } = await fixture(t)
  const stale = await corePatchStatus({ root, payload })
  assert.equal(stale.supported, true)
  assert.equal(stale.root, root)
  assert.equal(stale.installed, 0)
  assert.equal(stale.total, 2)
  assert.equal(stale.complete, false)
  await applyCorePatch({ root, payload })
  const done = await corePatchStatus({ root, payload })
  assert.equal(done.complete, true)
  assert.equal(done.installed, 2)
})

test('a half-applied patch is repaired by the next install', async t => {
  const { root, payload } = await fixture(t)
  await writeFile(path.join(root, 'node_modules', '@deepseek-ai', 'dsh-pkg-a', 'lib', 'client.js'), 'patched-dsh-pkg-a')
  const result = await applyCorePatch({ root, payload })
  assert.equal(result.installed, 2)
  assert.equal(await readFile(path.join(root, 'node_modules', '@deepseek-ai', 'dsh-pkg-b', 'lib', 'client.js'), 'utf8'), 'patched-dsh-pkg-b')
})

test('a missing install reports the directories it searched', async t => {
  const { payload } = await fixture(t)
  const status = await corePatchStatus({ root: null, payload })
  assert.equal(status.supported, false)
  assert.ok(['dsh-root-missing', 'dsh-packed'].includes(status.reason), status.reason)
  assert.ok(Array.isArray(status.tried))
  assert.ok(status.tried.length >= dshRootCandidates().length)
  assert.equal(typeof resolveDshRoot(), 'object')
})

test('status notices a DSH build that already ships the external Session API', async t => {
  const { root, payload } = await fixture(t, { native: true })
  const status = await corePatchStatus({ root, payload })
  assert.equal(status.native, true, 'a build carrying registerExternalSession needs no patch')
})

// A desktop install keeps the Electron shell manifest at resources/app/package.json (0.14.1) and
// the harness at node_modules/@deepseek-ai/dsh/package.json. Comparing the shell version made a
// working rc.5 machine report "unsupported build" and grey out the button.
test('the harness manifest decides the version, not the Electron shell', async t => {
  const { root, payload } = await fixture(t)
  await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'dsh-desktop', version: '0.14.1' }))
  const harness = path.join(root, 'node_modules', '@deepseek-ai', 'dsh')
  await mkdir(harness, { recursive: true })
  await writeFile(path.join(harness, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.2.2-rc.5' }))
  const status = await corePatchStatus({ root, payload })
  assert.equal(status.supported, true, status.reason)
  assert.equal(status.dshVersion, '0.2.2-rc.5')
  assert.equal(status.complete, false)
})

// The community build loads resources/app.asar and keeps a complete but unloaded resources/app next
// to it. Writing into that copy reported success while nothing changed at runtime.
test('an unloaded resources/app mirror is refused instead of patched', async t => {
  const { root, payload } = await fixture(t)
  const resources = path.dirname(root)
  await writeFile(path.join(resources, 'app.asar'), 'archive')
  const status = await corePatchStatus({ root, payload })
  assert.equal(status.supported, false)
  assert.equal(status.reason, 'dsh-packed')
  assert.equal(status.root, root, 'the panel still says which folder it looked at')
  assert.equal(status.native, null, 'no unpacked copy means no claim about the running build')
  await assert.rejects(applyCorePatch({ root, payload }), { status: 409 })
  assert.equal(await readFile(path.join(root, 'node_modules', '@deepseek-ai', 'dsh-pkg-a', 'lib', 'client.js'), 'utf8'), 'stock-dsh-pkg-a')
})

// The community port installs into app.asar.unpacked; when that copy already carries the API the
// panel must say "nothing to install" rather than "cannot install here".
test('a packed build whose unpacked copy already has the API reports it', async t => {
  const { root, payload } = await fixture(t)
  const resources = path.dirname(root)
  await writeFile(path.join(resources, 'app.asar'), 'archive')
  const unpacked = path.join(resources, 'app.asar.unpacked', 'node_modules', '@deepseek-ai', 'dsh-api-session-controller', 'lib')
  await mkdir(unpacked, { recursive: true })
  await writeFile(path.join(unpacked, 'client.js'), 'export const api = "registerExternalSession"')
  const status = await corePatchStatus({ root, payload })
  assert.equal(status.reason, 'dsh-packed')
  assert.equal(status.native, true)
})

test('a mismatched build reports both versions and its own API state', async t => {
  const { root, payload } = await fixture(t, { dshVersion: '0.2.3', native: false })
  const status = await corePatchStatus({ root, payload })
  assert.equal(status.supported, false)
  assert.equal(status.reason, 'dsh-version-mismatch')
  assert.equal(status.dshVersion, '0.2.3')
  assert.equal(status.patchVersion, '0.2.2-rc.5')
  assert.equal(status.native, false)
  assert.equal(status.root, root, 'the panel still shows where it looked')
})

// The friend's machine could not be found by walking the executable's parents, so an environment
// variable has to win — and a hand-typed path has to work too, without ever accepting a folder that
// is not a DSH runtime (the installer writes into it).
test('an environment variable points the plugin at the install', async t => {
  const { root, payload } = await fixture(t)
  const previous = process.env.DSH_ROOT
  process.env.DSH_ROOT = root
  try {
    assert.ok(dshRootCandidates().includes(root), 'the variable is searched before any guess')
    assert.equal(isDshRoot(root), true)
    const status = await corePatchStatus({ payload })
    assert.equal(status.root, root)
    assert.equal(status.source, 'DSH_ROOT')
  } finally {
    if (previous === undefined) delete process.env.DSH_ROOT
    else process.env.DSH_ROOT = previous
  }
})

test('a typed directory is used only when it really is a DSH install', async t => {
  const { root, payload } = await fixture(t)
  const status = await corePatchStatus({ root, payload })
  assert.equal(status.supported, true)
  assert.equal(status.root, root)
  const wrong = await corePatchStatus({ root: path.join(root, 'not-dsh'), payload })
  assert.equal(wrong.reason, 'not-a-dsh-root')
  await assert.rejects(applyCorePatch({ root: path.join(root, 'not-dsh'), payload }), { status: 400 })
  // A typed path still installs when it is valid, even with no discovery available.
  const installed = await applyCorePatch({ root, payload })
  assert.equal(installed.installed, 2)
})

// A web install has no Electron resources folder; resolving one of DSH's own packages and walking
// out of node_modules is the layout-independent way to find the runtime that is serving the page.
test('a resolved package path yields the install root', () => {
  assert.equal(
    rootFromPackageJson('G:/dsh/node_modules/@deepseek-ai/dsh-api-session-controller/package.json'),
    'G:/dsh',
  )
  assert.equal(
    rootFromPackageJson('/opt/dsh/resources/app/dsh/node_modules/@deepseek-ai/dsh-client-ui-chat/package.json'),
    '/opt/dsh/resources/app/dsh',
  )
  assert.equal(rootFromPackageJson('C:/nowhere/package.json'), null)
  assert.equal(rootFromPackageJson(''), null)
})

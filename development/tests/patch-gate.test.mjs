import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'

// The core patch is manual again: no startup installer, and the panel button only works when the
// on-disk check says the patch is missing. Both halves are pinned here because either one alone
// looks fine in review — an auto-installer next to a live button, or a gated button with nothing
// checking it, would both slip through.
const read = name => readFile(new URL(name, import.meta.url), 'utf8')
const [client, host, corePatch, build] = await Promise.all([
  read('../src/client.js'),
  read('../src/index.js'),
  read('../src/core-patch.mjs'),
  read('../tools/build/build.mjs')
])

test('nothing installs the patch by itself any more', async () => {
  assert.ok(!host.includes('ensureCorePatch'), 'index.js must not install the patch at startup')
  assert.ok(!host.includes('bootPatch'), 'index.js must not keep a startup patch result')
  assert.ok(!/export\s+async\s+function\s+ensureCorePatch/.test(corePatch), 'core-patch.mjs must not export an auto installer')
  await assert.rejects(stat(new URL('../../INSTALL.cmd', import.meta.url)), { code: 'ENOENT' })
  await assert.rejects(stat(new URL('../../INSTALL.ps1', import.meta.url)), { code: 'ENOENT' })
  assert.ok(!build.includes('INSTALL.'), 'build.mjs must not ship an installer')
})

test('the install button is bound to the on-disk check', () => {
  assert.match(client, /disabled: busy \|\| !patchGate\(\)\.canInstall/, 'button must be disabled whenever the gate says so')
  // The gate itself: installed → no install, missing → install, unsupported → no install.
  assert.match(client, /if \(status\.complete\) \{[\s\S]*?canInstall: false/, 'installed must disable the button')
  assert.match(client, /canInstall: true[^}]*detail: t\('corePatchMissing'/, 'a missing patch must enable the button')
  assert.match(client, /state: 'unsupported', canInstall: false/, 'an unsupported machine must not offer the button')
  assert.match(client, /if \(!status\) return \{ state: 'checking', canInstall: false/, 'the unknown state must not offer the button either')
})

test('the panel re-checks on entry and right after installing', () => {
  assert.match(client, /if \(tab !== 'manage'\) return\s*\n\s*void refreshPatchStatus\(\)/, 'entering the manage tab must re-check')
  assert.match(client, /perform\('installCorePatch'[\s\S]{0,400}await refreshPatchStatus\(\)/, 'a finished install must refresh the gate')
  assert.match(client, /action: 'corePatchStatus'|callControl\('corePatchStatus'/, 'the panel asks the host for a read-only status')
})

test('the host answers the status question without writing', () => {
  assert.match(host, /action === 'corePatchStatus'/, 'the control route must expose the read-only check')
  const branch = host.slice(host.indexOf("action === 'corePatchStatus'"), host.indexOf("action === 'diagnose'"))
  assert.ok(!/applyCorePatch/.test(branch), 'the status branch must never install')
})

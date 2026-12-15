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
  assert.match(client, /function ManagementPanel\(/, 'management owns the install gate')
  // The gate itself: installed → no install, missing → install, unsupported → no install.
  assert.match(client, /if \(patchStatus\.complete\) return \{ state: 'installed', canInstall: false/, 'installed must disable the button')
  assert.match(client, /canInstall: true[^}]*detail: t\('corePatchMissing'/, 'a missing patch must enable the button')
  assert.match(client, /state: 'unsupported', canInstall: false/, 'an unsupported machine must not offer the button')
  assert.match(client, /if \(!patchStatus\) return \{ state: 'checking', canInstall: false/, 'the unknown state must not offer the button either')
  // A build that already has the API gets its own message instead of "cannot install".
  assert.match(client, /patchStatus\.native === true[\s\S]{0,180}canInstall: false[^}]*detail: t\('corePatchNative'\)/, 'a native build must say no patch is needed')
  // A version mismatch must name both versions — "mismatch" alone is not actionable.
  assert.match(client, /corePatchVersionDetail', \{ dsh: patchStatus\.dshVersion \?\? '\?', patch: patchStatus\.patchVersion \}/, 'the mismatch message must carry both versions')
  // Support is the official build only: the refusal has to say so, not just "mismatch".
  assert.match(client, /这台不是/, 'the UI must name the only supported build')
  // The searched-directory list is for "not found"; next to a version refusal it is noise.
  assert.match(client, /patchStatus\.reason === 'dsh-root-missing' &&[\s\S]{0,160}corePatchTried/, 'the searched list must be limited to the not-found case')
})

test('the standalone management component checks patch state and installs only after explicit input', () => {
  assert.match(client, /function ManagementPanel\(/)
  assert.match(client, /callControl\('corePatchStatus'/, 'management requests read-only patch status')
  assert.match(client, /useEffect\(\(\) => \{ void refreshPatch\(\) \}, \[\]\)/, 'check the patch when management mounts')
  assert.doesNotMatch(client, /if \(name === 'patch'\) void refreshPatch\(\)/, 'opening patch details does not repeat the mount check')
  assert.match(client, /callControl\('installCorePatch'/, 'install action exists behind the button')
  assert.match(client, /disabled: patchBusy \|\| patchLoading \|\| !gate\.canInstall/, 'the install action locks when the gate refuses it')
  assert.match(client, /if \(patchBusy \|\| !gate\.canInstall\) return/, 'the gate refuses install unless on-disk status allows it')
  assert.match(client, /onClick: \(\) => \{ void installPatch\(\) \}/, 'patch application requires an explicit click')
  assert.match(client, /await refreshPatch\(\)/, 'the read-only status is refreshed after installation')
})

test('the host answers the status question without writing', () => {
  assert.match(host, /action === 'corePatchStatus'/, 'the control route must expose the read-only check')
  const branch = host.slice(host.indexOf("action === 'corePatchStatus'"), host.indexOf("action === 'diagnose'"))
  assert.ok(!/applyCorePatch/.test(branch), 'the status branch must never install')
})

// Web users reach the panel from a browser, possibly not on the host machine. The route used to
// refuse anything but 127.0.0.1; now the owner session is the gate, which is what makes the panel
// usable from a phone without handing the API to whoever can reach the port.
test('management is gated on the owner session, not on loopback', async () => {
  const { managementAllowed } = await import('../src/index.js')
  const owner = { principal: { kind: 'owner' } }
  const browserPeer = owner
  assert.deepEqual(managementAllowed({ loopback: true, peer: owner, browserPeer, rejection: undefined }), { ok: true, remote: false })
  assert.deepEqual(managementAllowed({ loopback: false, peer: owner, browserPeer, rejection: undefined }), { ok: true, remote: true })
  // DSH 0.3 authenticates each login as its own Peer; browserPeer is an in-process caller there.
  assert.deepEqual(managementAllowed({ loopback: true, peer: { principal: { kind: 'owner' } }, rejection: undefined }), { ok: true, remote: false })
  assert.equal(managementAllowed({ loopback: false, peer: { principal: { kind: 'guest' } }, browserPeer, rejection: 401 }).ok, false)
  assert.equal(managementAllowed({ loopback: true, peer: { id: 'other' }, browserPeer, rejection: 403 }).status, 403)
  assert.equal(managementAllowed({ loopback: false, peer: undefined, browserPeer, rejection: undefined }).ok, false)
})

// Three follow-ups the first audit found: the environment check kept its pre-install rows, an
// already-current install reported "installed 0 files", and the web wording fell back to the
// desktop one as soon as the one-off diagnosis was lost.
test('a finished install refreshes both management checks and tells the truth about no-op', () => {
  assert.match(client, /await refreshPatch\(\)\s*const checked = await runCheck\(\)/, 'the environment check must be refreshed too')
  assert.match(client, /setPatchNotice\(result\?\.unchanged \? t\('corePatchAlreadyCurrent'\)/)
  assert.match(client, /checked\?\.environment\?\.desktop === false \? 'corePatchDoneWeb' : 'corePatchDone'/)
})

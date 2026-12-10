import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// The core patch is what makes a stock DSH able to open a shared conversation: 0.2.2-rc.5 has no
// sessions.registerExternalSession. It used to ship as a separate zip; it now travels inside the
// plugin bundle so one install carries everything.
export const PACKAGES = {
  'dsh-api-session-controller': [
    'lib/client.js',
    'lib/typert.host.js',
    'lib/typert.remote-client.js',
    'lib/types/client/sessions/session.js',
    'lib/types/client/sessions/service.js',
    'lib/types/client/sessions/manager.js',
  ],
  'dsh-client-ui-chat': ['lib/client.js'],
  'dsh-client-ui-conversation': ['lib/client.js'],
  'dsh-client-ui-workspace': ['lib/client.js'],
  'dsh-client-ui-session': ['lib/client.js'],
  'dsh-client-ui-model-selection': ['lib/client.js'],
}

const sha256 = async file => createHash('sha256').update(await readFile(file)).digest('hex')

export function repositoryRoot() {
  return fileURLToPath(new URL('../../../', import.meta.url))
}

export function installedModules(dshRoot = process.env.DSH_INSTALL_ROOT || 'G:/DeepSeek Harness/DSH') {
  return join(dshRoot, 'resources', 'app', 'dsh', 'node_modules', '@deepseek-ai')
}

/** Copy the patched libraries of this machine's DSH into a plugin payload directory. */
export async function stagePayload(destination, { dshRoot } = {}) {
  const modules = installedModules(dshRoot)
  const readVersion = async file => JSON.parse(await readFile(file, 'utf8')).version
  const dshVersion = await readVersion(join(modules, '..', '..', 'package.json'))
  const packages = {}
  const files = []
  for (const [name, paths] of Object.entries(PACKAGES)) {
    packages[name] = await readVersion(join(modules, name, 'package.json'))
    for (const path of paths) {
      const source = join(modules, name, path)
      files.push({ package: name, path, bytes: (await readFile(source)).length, sha256: await sha256(source) })
    }
  }
  for (const file of files) {
    const target = join(destination, 'files', file.package, file.path)
    await mkdir(dirname(target), { recursive: true })
    await copyFile(join(modules, file.package, file.path), target)
  }
  const manifest = { name: 'dsh-shared-workspaces core patch', dshVersion, generatedAt: new Date().toISOString(), packages, files }
  await mkdir(destination, { recursive: true })
  await writeFile(join(destination, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  return manifest
}

// The core worktree this payload is built from, and the release it diverges from. Shipping the
// diff next to the compiled files is what makes the patch auditable: anyone can see exactly which
// twelve source files a build replaced, without trusting a summary.
const CORE_WORKTREE = 'dsh-core-remote-session'
const CORE_BASE = '9c2670d3bce5275e0d1610272958121af87787bb'

/**
 * Copy the patch's own source into the payload: the full diff against the release, the resulting
 * files, and a manifest of what changed. The installer never reads these — they exist so the
 * shipped binaries can be checked against the code that produced them.
 * @param destination - payload directory (…/core-patch).
 * @param options - repository root override (build passes its own).
 * @returns a summary, or `{ staged: false }` when the worktree is not on this machine.
 */
export async function stageSources(destination, { repo = repositoryRoot() } = {}) {
  // The worktree is not part of the repository (it is a 5 GB core checkout), so it may live either
  // at the root or in the local-only folder. Try both before reporting it missing.
  const candidates = [
    process.env.CORE_WORKTREE_DIR,
    join(repo, CORE_WORKTREE),
    join(repo, '不上传的文件夹', CORE_WORKTREE),
  ].filter(Boolean)
  let worktree = ''
  for (const candidate of candidates) {
    if (await stat(join(candidate, '.git')).then(() => true).catch(() => false)) {
      worktree = candidate
      break
    }
  }
  if (!worktree) return { staged: false, reason: 'core-worktree-missing' }
  const git = args => execFileSync('git', ['-C', worktree, ...args], { maxBuffer: 32 * 1024 * 1024 }).toString('utf8')
  let changed
  try {
    changed = git(['diff', '--name-status', CORE_BASE, '--', 'packages']).split('\n').filter(Boolean)
  } catch {
    return { staged: false, reason: 'git-unavailable' }
  }
  const files = changed.map(line => {
    const [status, path] = line.split('\t')
    return { status, path }
  }).filter(entry => typeof entry.path === 'string' && entry.path.length > 0)
  const diff = git(['diff', CORE_BASE, '--', 'packages'])
  await mkdir(destination, { recursive: true })
  await writeFile(join(destination, 'source.diff'), diff)
  for (const entry of files) {
    if (entry.status === 'D') continue
    const from = join(worktree, entry.path)
    const to = join(destination, 'source', entry.path)
    await mkdir(dirname(to), { recursive: true })
    await copyFile(from, to).catch(() => {})
  }
  const manifest = {
    name: 'dsh-shared-workspaces core patch sources',
    base: CORE_BASE,
    generatedAt: new Date().toISOString(),
    files,
    diffBytes: diff.length,
  }
  await writeFile(join(destination, 'source.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  return { staged: true, files: files.length, diffBytes: diff.length }
}

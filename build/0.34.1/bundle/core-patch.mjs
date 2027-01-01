import { copyFile, mkdir, open, readFile, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, join, sep } from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { problem } from './transport.mjs'

// The core patch lives inside this plugin bundle: a stock DSH 0.2.2-rc.5 has no
// sessions.registerExternalSession, so shared conversations cannot open until these libraries are
// replaced. Keeping it in one package means one download and one install step per machine.
const SAFE_PATH = /^lib\/[A-Za-z0-9._/-]+\.js$/
const SAFE_PACKAGE = /^dsh-[a-z0-9-]+$/
const SHA256 = /^[0-9a-f]{64}$/

export function payloadDirectory() {
  return join(dirname(fileURLToPath(import.meta.url)), 'core-patch')
}

// One install may be laid out as resources/app/dsh, resources/app, or a bare folder; the
// @deepseek-ai session controller is what actually proves "this is a DSH install we can patch".
const DSH_MARKER = join('node_modules', '@deepseek-ai', 'dsh-api-session-controller', 'package.json')

/**
 * Every place a DSH install can plausibly live on this machine, most specific first.
 * Reported back to the panel when nothing matches, so "找不到路径" can be answered with facts.
 */
export function dshRootCandidates() {
  const candidates = []
  const push = candidate => {
    if (typeof candidate === 'string' && candidate.length > 0 && !candidates.includes(candidate)) candidates.push(candidate)
  }
  // Environment variables first: a machine whose install lives somewhere unusual can be pointed at
  // it without patching code. Each may name the DSH directory itself or the folder above it.
  for (const name of ['DSH_INSTALL_ROOT', 'DSH_ROOT', 'DSH_APP_ROOT', 'DSH_DESKTOP_ROOT']) {
    const base = process.env[name]
    if (!base) continue
    push(base)
    push(join(base, 'resources', 'app', 'dsh'))
    push(join(base, 'resources', 'app'))
    push(join(base, 'app', 'dsh'))
    push(join(base, 'app'))
  }
  // Package resolution covers web installs, where no Electron resources folder exists.
  for (const root of resolvedRoots()) push(root)
  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    push(join(process.resourcesPath, 'app', 'dsh'))
    push(join(process.resourcesPath, 'app'))
  }
  if (typeof process.execPath === 'string' && process.execPath) {
    // Walk up a few levels: some distributions run from a nested launcher, and the resources
    // folder sits one or two directories above the executable.
    let dir = dirname(process.execPath)
    for (let depth = 0; depth < 3; depth += 1) {
      push(join(dir, 'resources', 'app', 'dsh'))
      push(join(dir, 'resources', 'app'))
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  // Standard per-user install locations, last: they cost one existence check each.
  if (process.env.LOCALAPPDATA) {
    push(join(process.env.LOCALAPPDATA, 'Programs', 'DSH', 'resources', 'app', 'dsh'))
    push(join(process.env.LOCALAPPDATA, 'Programs', 'DSH', 'resources', 'app'))
    push(join(process.env.LOCALAPPDATA, 'DSH', 'resources', 'app', 'dsh'))
    push(join(process.env.LOCALAPPDATA, 'DSH', 'resources', 'app'))
  }
  return candidates
}

/**
 * Turn a resolved `…/node_modules/@deepseek-ai/<pkg>/package.json` into its install root.
 * A web install has no Electron `resources` folder, so this is the only layout-independent way in.
 * @param file - absolute path to a package manifest inside the install.
 * @returns the directory holding `package.json` for the runtime, or null.
 */
export function rootFromPackageJson(file) {
  if (typeof file !== 'string' || file.length === 0) return null
  const parts = file.split(/[\\/]+/)
  // pnpm resolves a package to `.../node_modules/.pnpm/<pkg>@<ver>/node_modules/<scope>/<pkg>`, so the
  // install root is the directory holding the FIRST `node_modules`, not the last.
  const index = parts.indexOf('node_modules')
  if (index <= 0) return null
  // Keep the separators the caller used: a Windows path written with forward slashes stays readable.
  const style = file.includes('\\') ? sep : '/'
  return parts.slice(0, index).join(style) || null
}

/** Roots implied by where this process can resolve DSH's own packages. */
function resolvedRoots() {
  const roots = []
  for (const base of [import.meta.url, pathToFileURL(process.execPath).href]) {
    try {
      const manifest = createRequire(base).resolve('@deepseek-ai/dsh-api-session-controller/package.json')
      const root = rootFromPackageJson(manifest)
      if (root !== null) roots.push(root)
    } catch {
      // No resolution from this base: another candidate may still work.
    }
  }
  return roots
}

/** Whether a directory really is a patchable DSH runtime (manifest plus the session controller). */
export function isDshRoot(candidate) {
  if (typeof candidate !== 'string' || candidate.length === 0) return false
  return existsSync(join(candidate, 'package.json')) && existsSync(join(candidate, DSH_MARKER))
}

/** Which environment variable supplied a resolved root, if any. */
export function dshRootSource(root) {
  if (!root) return null
  const plain = value => value.replace(/[\\/]+/g, sep).replace(/[\\/]+$/, '').toLowerCase()
  const target = plain(root)
  for (const name of ['DSH_INSTALL_ROOT', 'DSH_ROOT', 'DSH_APP_ROOT', 'DSH_DESKTOP_ROOT']) {
    const base = process.env[name]
    if (!base) continue
    const prefix = plain(base)
    if (target === prefix || target.startsWith(`${prefix}${sep}`)) return name
  }
  return null
}

/**
 * Resolve a directory the user typed. People point at the DSH folder, not at the exact runtime
 * inside it, so the usual children are tried before the input is called wrong.
 * @param requested - a path from the panel field or an environment variable.
 * @returns the runtime directory, or null when none of the candidates is a DSH install.
 */
export function resolveTypedRoot(requested) {
  if (typeof requested !== 'string' || requested.length === 0) return null
  const candidates = [requested]
  for (const child of [['resources', 'app', 'dsh'], ['resources', 'app'], ['app', 'dsh'], ['app']]) {
    candidates.push(join(requested, ...child))
  }
  return candidates.find(candidate => isDshRoot(candidate)) ?? null
}

/**
 * A desktop build ships the real runtime inside `resources/app.asar`; the unpacked `resources/app`
 * next to it can be a complete but unloaded copy. Writing there changes nothing, so that layout has
 * to be named instead of patched — a silent "installed" on dead files is worse than a refusal.
 */
function unloadedMirror(root) {
  if (typeof root !== 'string' || root.length === 0) return null
  if (/[\\/]app\.asar\.unpacked([\\/]|$)/i.test(root)) return null
  const beside = join(dirname(root.replace(/[\\/]+$/, '')), 'app.asar')
  return existsSync(beside) ? beside : null
}

/**
 * The version that matters is the harness, not the Electron shell. A desktop install keeps the
 * shell manifest at `resources/app/package.json` and the runtime at
 * `node_modules/@deepseek-ai/dsh/package.json`; comparing the shell version is what made a working
 * rc.5 machine report "unsupported build".
 */
async function harnessManifest(root) {
  const nested = await readJsonFile(join(root, 'node_modules', '@deepseek-ai', 'dsh', 'package.json'))
  if (nested && typeof nested.version === 'string') return nested
  return readJsonFile(join(root, 'package.json'))
}

/** An Electron build packed into app.asar cannot be patched in place; name that case explicitly. */
function asarBundle() {
  const candidates = []
  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    candidates.push(join(process.resourcesPath, 'app.asar'))
  }
  if (typeof process.execPath === 'string' && process.execPath) {
    candidates.push(join(dirname(process.execPath), 'resources', 'app.asar'))
  }
  return candidates.find(candidate => existsSync(candidate)) ?? null
}

/** Whether a DSH harness version is 0.3 or newer, where the client-side adapter replaces the patch. */
export function isDsh03(version) {
  const match = typeof version === 'string' ? /^0\.(\d+)\./.exec(version) : null
  return match !== null && Number(match[1]) >= 3
}

let rawElectronFs
function originalElectronFs() {
  if (rawElectronFs !== undefined) return rawElectronFs
  rawElectronFs = null
  if (typeof process.versions.electron !== 'string') return rawElectronFs
  try {
    const loaded = createRequire(import.meta.url)('original-fs')
    if (typeof loaded?.promises?.open === 'function') rawElectronFs = loaded
  } catch {
    // Older or stripped Electron builds may not expose original-fs; the noAsar fallback below runs.
  }
  return rawElectronFs
}

async function openAsarFile(asarPath) {
  const original = originalElectronFs()
  if (original) return original.promises.open(asarPath, 'r')
  // Electron patches node:fs so a path ending in .asar is treated as an archive, not a regular
  // file. Reading the archive itself needs the unpatched filesystem; when original-fs is absent,
  // disable asar handling only for the open call and restore it as soon as the handle exists.
  if (typeof process.versions.electron === 'string') {
    const previous = process.noAsar
    process.noAsar = true
    try {
      return await open(asarPath, 'r')
    } finally {
      process.noAsar = previous
    }
  }
  return open(asarPath, 'r')
}

/**
 * Read one file out of an Electron app.asar without unpacking the archive. Only the JSON header and
 * the requested file range are read, so checking version metadata stays fast on a 240 MB install.
 */
export async function readAsarEntry(asarPath, entryPath) {
  let handle
  try {
    handle = await openAsarFile(asarPath)
    const head = Buffer.alloc(16)
    if ((await handle.read(head, 0, 16, 0)).bytesRead < 16) return null
    const headerSize = head.readUInt32LE(4)
    const jsonSize = head.readUInt32LE(12)
    if (!jsonSize || jsonSize > 64 * 1024 * 1024) return null
    const json = Buffer.alloc(jsonSize)
    if ((await handle.read(json, 0, jsonSize, 16)).bytesRead !== jsonSize) return null
    let node = JSON.parse(json.toString('utf8'))
    for (const part of entryPath.split('/')) {
      if (!node?.files || !Object.prototype.hasOwnProperty.call(node.files, part)) return null
      node = node.files[part]
    }
    if (!node || typeof node.size !== 'number') return null
    const data = Buffer.alloc(node.size)
    const offset = 8 + headerSize + Number(node.offset)
    if ((await handle.read(data, 0, node.size, offset)).bytesRead !== node.size) return null
    return data
  } catch {
    return null
  } finally {
    await handle?.close().catch(() => {})
  }
}

async function packedHarnessVersion(asarPath) {
  const bytes = await readAsarEntry(asarPath, 'dsh/package.json')
  if (!bytes) return null
  try {
    const value = JSON.parse(bytes.toString('utf8'))
    return typeof value?.version === 'string' ? value.version : null
  } catch {
    return null
  }
}

/** Locate the writable DSH install directory, or null when this build cannot be patched. */
export function resolveDshRoot() {
  for (const candidate of dshRootCandidates()) if (isDshRoot(candidate)) return candidate
  return null
}

async function readJsonFile(file) {
  const text = await readFile(file, 'utf8').catch(() => null)
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

async function readManifest(directory) {
  const manifest = await readJsonFile(join(directory, 'manifest.json'))
  if (!manifest || typeof manifest.dshVersion !== 'string' || !Array.isArray(manifest.files) || !Array.isArray(Object.keys(manifest.packages ?? {}))) {
    throw problem(404, '这个安装包没有随带核心补丁。')
  }
  for (const [name, version] of Object.entries(manifest.packages)) {
    if (!SAFE_PACKAGE.test(name) || typeof version !== 'string') throw problem(500, '核心补丁清单已损坏。')
  }
  for (const file of manifest.files) {
    if (!file || !SAFE_PACKAGE.test(file.package ?? '') || typeof file.path !== 'string' || !SAFE_PATH.test(file.path)
        || file.path.includes('..') || typeof file.sha256 !== 'string' || !SHA256.test(file.sha256)) {
      throw problem(500, '核心补丁清单已损坏。')
    }
  }
  return manifest
}

/** Report whether the patched libraries are actually on disk, without changing anything. */
export async function corePatchStatus({ root: requested, payload = payloadDirectory() } = {}) {
  const root = requested ?? resolveDshRoot()
  const tried = dshRootCandidates()
  if (typeof requested === 'string' && requested.length > 0 && !isDshRoot(requested)) {
    // A typed path is honoured once it resolves to a real runtime; a folder one level too high is
    // resolved rather than rejected, because that is what people type.
    const resolved = resolveTypedRoot(requested)
    if (resolved === null) {
      return { supported: false, reason: 'not-a-dsh-root', root: requested, tried, source: dshRootSource(requested) }
    }
    return corePatchStatus({ root: resolved, payload })
  }
  if (!root) {
    const packed = asarBundle()
    const dshVersion = packed ? await packedHarnessVersion(packed) : null
    if (isDsh03(dshVersion)) {
      return { supported: false, reason: 'client-adapter', native: true, dshVersion, root: null, packed, tried,
        desktop: typeof process.versions.electron === 'string' }
    }
    return { supported: false, reason: packed ? 'dsh-packed' : 'dsh-root-missing', root: null, tried, packed, desktop: typeof process.versions.electron === 'string' }
  }
  const local = await harnessManifest(root)
  // DSH 0.3+ is adapted inside this plugin's client bundle; there is no core patch to install.
  if (isDsh03(local?.version)) {
    return { supported: false, reason: 'client-adapter', native: true, dshVersion: local.version, root, tried,
      desktop: typeof process.versions.electron === 'string' }
  }
  let manifest
  try {
    manifest = await readManifest(payload)
  } catch {
    return { supported: false, reason: 'payload-missing', root, tried }
  }
  const mirror = unloadedMirror(root)
  if (mirror) {
    // A packed build can still be usable: the community port of this patch installs into
    // app.asar.unpacked, so the archive on disk already answers "is the API there?".
    const unpacked = join(dirname(mirror), 'app.asar.unpacked', 'node_modules', '@deepseek-ai',
      'dsh-api-session-controller', 'lib', 'client.js')
    const native = await readFile(unpacked).then(bytes => bytes.includes('registerExternalSession')).catch(() => null)
    return { supported: false, reason: 'dsh-packed', root, packed: mirror, native, tried,
      desktop: typeof process.versions.electron === 'string' }
  }
  // A newer DSH may already ship the external-session API, in which case no patch is wanted at
  // all. Reading the installed client is the only honest way to answer that for its build.
  const native = await readFile(join(root, 'node_modules', '@deepseek-ai', 'dsh-api-session-controller', 'lib', 'client.js'))
    .then(bytes => bytes.includes('registerExternalSession')).catch(() => null)
  if (local?.version !== manifest.dshVersion) {
    return { supported: false, reason: 'dsh-version-mismatch', root, dshVersion: local?.version ?? null,
      patchVersion: manifest.dshVersion, native, tried }
  }
  let installed = 0
  for (const file of manifest.files) {
    const target = join(root, 'node_modules', '@deepseek-ai', file.package, file.path)
    const digest = await readFile(target).then(bytes => createHash('sha256').update(bytes).digest('hex')).catch(() => null)
    if (digest === file.sha256) installed += 1
  }
  return { supported: true, root, source: dshRootSource(root), desktop: typeof process.versions.electron === 'string', dshVersion: local.version, patchVersion: manifest.dshVersion, native,
    installed, total: manifest.files.length, complete: installed === manifest.files.length }
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

/**
 * Replace this machine's DSH client libraries with the patched ones carried in the bundle.
 * Everything is validated before the first byte is written, and a mid-way failure rolls back.
 */
export async function applyCorePatch({ root: requested, payload = payloadDirectory() } = {}) {
  const root = requested ?? resolveDshRoot()
  if (typeof requested === 'string' && requested.length > 0 && !isDshRoot(requested)) {
    const resolved = resolveTypedRoot(requested)
    if (resolved === null) {
      throw problem(400, '这个目录不是 DSH 安装目录：里面没有 package.json 或 @deepseek-ai/dsh-api-session-controller。')
    }
    return applyCorePatch({ root: resolved, payload })
  }
  if (!root) {
    const status = await corePatchStatus({ root: null, payload })
    const looked = status.tried.map(item => `  ${item}`).join('\n')
    throw problem(409, status.reason === 'dsh-packed'
      ? '这台机器的 DSH 打包成 app.asar，补丁无法写入。请换用未打包的安装版。'
      : `没找到 DSH 安装目录。已查找：\n${looked}`)
  }
  // A complete install is left untouched: the button is disabled in that state, and a second
  // write would only rotate backups and risk a half-applied tree.
  const before = await corePatchStatus({ root, payload })
  if (before.supported && before.complete) {
    return { installed: 0, unchanged: true, backupDir: null, dshVersion: before.dshVersion, restartRequired: false }
  }
  const manifest = await readManifest(payload)
  if (unloadedMirror(root)) {
    throw problem(409, '运行中的 DSH 打包在 app.asar 里，磁盘上这份 resources/app 并没有被加载，写进去不生效。')
  }
  const local = await harnessManifest(root)
  if (local?.version !== manifest.dshVersion) {
    throw problem(409, `版本不匹配：核心补丁针对 DSH ${manifest.dshVersion}，这台机器是 ${local?.version ?? '未知'}。`)
  }
  for (const [name, version] of Object.entries(manifest.packages)) {
    const info = await readJsonFile(join(root, 'node_modules', '@deepseek-ai', name, 'package.json'))
    if (!info) throw problem(409, `本机缺少 ${name}，核心补丁不适用于这个 DSH 安装。`)
    if (info.version !== version) throw problem(409, `${name} 版本不匹配：期望 ${version}，实际 ${info.version}。`)
  }
  const targets = []
  for (const file of manifest.files) {
    const target = join(root, 'node_modules', '@deepseek-ai', file.package, file.path)
    const info = await stat(target).catch(() => null)
    if (!info?.isFile()) throw problem(409, `目标文件不存在：${file.package}/${file.path}`)
    targets.push({ ...file, target, source: join(payload, 'files', file.package, file.path) })
  }
  const backupDir = join(root, `core-patch-backup-${timestamp()}`)
  const written = []
  try {
    for (const item of targets) {
      const saved = join(backupDir, item.package, item.path)
      await mkdir(dirname(saved), { recursive: true })
      await copyFile(item.target, saved)
      await copyFile(item.source, item.target)
      const digest = createHash('sha256').update(await readFile(item.target)).digest('hex')
      if (digest !== item.sha256) throw problem(500, `校验失败：${item.package}/${item.path}`)
      written.push(item)
    }
  } catch (error) {
    for (const item of written.reverse()) {
      await copyFile(join(backupDir, item.package, item.path), item.target).catch(() => {})
    }
    throw error
  }
  return { installed: written.length, backupDir, dshVersion: manifest.dshVersion, restartRequired: true }
}

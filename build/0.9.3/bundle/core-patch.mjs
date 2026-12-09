import { copyFile, mkdir, readFile, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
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

/** Locate `<DSH>/resources/app/dsh` from the running Electron app. */
export function resolveDshRoot() {
  const candidates = []
  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    candidates.push(join(process.resourcesPath, 'app', 'dsh'))
  }
  if (typeof process.execPath === 'string' && process.execPath) {
    candidates.push(join(dirname(process.execPath), 'resources', 'app', 'dsh'))
  }
  if (process.env.DSH_INSTALL_ROOT) {
    candidates.push(join(process.env.DSH_INSTALL_ROOT, 'resources', 'app', 'dsh'))
  }
  return candidates.find(candidate => existsSync(join(candidate, 'package.json'))) ?? null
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
export async function corePatchStatus({ root = resolveDshRoot(), payload = payloadDirectory() } = {}) {
  if (!root) return { supported: false, reason: 'dsh-root-missing' }
  let manifest
  try {
    manifest = await readManifest(payload)
  } catch {
    return { supported: false, reason: 'payload-missing' }
  }
  const local = await readJsonFile(join(root, 'package.json'))
  if (local?.version !== manifest.dshVersion) {
    return { supported: false, reason: 'dsh-version-mismatch', dshVersion: local?.version ?? null, patchVersion: manifest.dshVersion }
  }
  let installed = 0
  for (const file of manifest.files) {
    const target = join(root, 'node_modules', '@deepseek-ai', file.package, file.path)
    const digest = await readFile(target).then(bytes => createHash('sha256').update(bytes).digest('hex')).catch(() => null)
    if (digest === file.sha256) installed += 1
  }
  return { supported: true, dshVersion: local.version, patchVersion: manifest.dshVersion,
    installed, total: manifest.files.length, complete: installed === manifest.files.length }
}

/**
 * Make this machine consistent without a button: install the bundled patch when it is missing or
 * stale. A DSH version mismatch, a missing payload or an unwritable install leaves every file
 * untouched and reports why, so the panel can still offer the manual retry.
 * @param options - install root and payload directory overrides (tests use fixtures).
 * @returns what happened: installed, already current, skipped with a reason, or failed.
 */
export async function ensureCorePatch({ root = resolveDshRoot(), payload = payloadDirectory() } = {}) {
  const status = await corePatchStatus({ root, payload })
  if (!status.supported) return { state: 'skipped', ...status }
  if (status.complete) return { state: 'current', ...status }
  try {
    const result = await applyCorePatch({ root, payload })
    return { state: 'installed', installed: result.installed, total: status.total,
      backupDir: result.backupDir, dshVersion: result.dshVersion, restartRequired: true }
  } catch (error) {
    return { state: 'failed', ...status, error: error?.message ?? String(error) }
  }
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

/**
 * Replace this machine's DSH client libraries with the patched ones carried in the bundle.
 * Everything is validated before the first byte is written, and a mid-way failure rolls back.
 */
export async function applyCorePatch({ root = resolveDshRoot(), payload = payloadDirectory() } = {}) {
  if (!root) throw problem(409, '没找到 DSH 安装目录，请在插件面板手动安装核心补丁。')
  const manifest = await readManifest(payload)
  const local = await readJsonFile(join(root, 'package.json'))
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

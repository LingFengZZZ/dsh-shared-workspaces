import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const releaseApi = 'https://api.github.com/repos/pmh1314520/MCTier/releases/tags/v3.10.0'
const assetsPrefix = 'https://github.com/pmh1314520/MCTier/releases/download/v3.10.0/'
const result = execFileSync('curl.exe', ['-fsS', '--max-time', '20', releaseApi], { encoding: 'utf8' })
const assets = JSON.parse(result).assets
const asset = assets.find(item => /^MCTier-Portable\.7z$/i.test(item.name))
  ?? assets.find(item => /portable.*(?:x64|amd64).*\.(?:zip|7z)$/i.test(item.name))
if (!asset || !/^[\w.-]+$/.test(asset.name) || !asset.browser_download_url.startsWith(assetsPrefix)
    || !/^sha256:[0-9a-f]{64}$/.test(asset.digest) || asset.size > 200 * 1024 * 1024) throw new Error('No verified official x64 portable archive found.')
const dir = fileURLToPath(new URL('./mctier/', import.meta.url))
await mkdir(dir, { recursive: true })
const destination = join(dir, asset.name)
const existing = await stat(destination).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error))
const stage = await mkdtemp(join(dir, '.download-'))
try {
  const path = existing ? destination : join(stage, asset.name)
  if (!existing) {
    const args = ['-fLsS', '--proto', '=https', '--proto-redir', '=https', '--max-time', '55', '--max-filesize', String(asset.size), '-o', path]
    try {
      execFileSync('curl.exe', [...args, asset.browser_download_url], { stdio: 'inherit' })
    } catch {
      if (!Number.isSafeInteger(asset.id)) throw new Error('Invalid official asset identifier.')
      execFileSync('curl.exe', [...args, '-H', 'Accept: application/octet-stream',
        `https://api.github.com/repos/pmh1314520/MCTier/releases/assets/${asset.id}?download=${Date.now()}`], { stdio: 'inherit' })
    }
  }
  const hash = createHash('sha256')
  for await (const bytes of createReadStream(path)) hash.update(bytes)
  if (hash.digest('hex') !== asset.digest.slice(7)) throw new Error('MCTier archive checksum mismatch.')
  if (!existing) await rename(path, destination)
  console.log(`Verified ${asset.name} (${asset.size} bytes)`)
} finally {
  await rm(stage, { force: true, recursive: true })
}

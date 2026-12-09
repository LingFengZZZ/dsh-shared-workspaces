import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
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

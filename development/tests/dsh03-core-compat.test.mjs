import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readAsarEntry, corePatchStatus, isDsh03 } from '../src/core-patch.mjs'
import { createSessions } from '../src/sessions.mjs'

function buildAsar(entries) {
  const tree = { files: {} }
  const parts = []
  let offset = 0
  for (const [name, bytes] of Object.entries(entries)) {
    const segments = name.split('/')
    let node = tree
    for (const segment of segments.slice(0, -1)) {
      node.files[segment] ??= { files: {} }
      node = node.files[segment]
    }
    node.files[segments.at(-1)] = { size: bytes.length, offset: String(offset) }
    parts.push(bytes)
    offset += bytes.length
  }
  const json = Buffer.from(JSON.stringify(tree), 'utf8')
  const headerSize = Math.ceil((json.length + 10) / 4) * 4
  const dataStart = 8 + headerSize
  const buffer = Buffer.alloc(dataStart + offset)
  buffer.writeUInt32LE(4, 0)
  buffer.writeUInt32LE(headerSize, 4)
  buffer.writeUInt32LE(headerSize - 4, 8)
  buffer.writeUInt32LE(json.length, 12)
  json.copy(buffer, 16)
  let position = dataStart
  for (const part of parts) {
    part.copy(buffer, position)
    position += part.length
  }
  return buffer
}

test('DSH 0.3 version detection and ASAR entry reads', async () => {
  assert.equal(isDsh03('0.3.0-rc.2'), true)
  assert.equal(isDsh03('0.3.0-rc.4'), true)
  assert.equal(isDsh03('0.3.12'), true)
  assert.equal(isDsh03('0.2.2-rc.5'), false)
  assert.equal(isDsh03('0.10.0'), true)

  const directory = await mkdtemp(join(tmpdir(), 'dsh-sw-asar-'))
  try {
    const file = join(directory, 'app.asar')
    const manifest = Buffer.from(JSON.stringify({ version: '0.3.0-rc.2' }))
    await writeFile(file, buildAsar({ 'dsh/package.json': manifest }))
    const read = await readAsarEntry(file, 'dsh/package.json')
    assert.deepEqual(JSON.parse(read.toString('utf8')), { version: '0.3.0-rc.2' })
    assert.equal(await readAsarEntry(file, 'dsh/missing.json'), null)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('ASAR reads bypass Electron\'s patched fs when reading the archive itself', async () => {
  const source = await readFile(new URL('../src/core-patch.mjs', import.meta.url), 'utf8')
  assert.match(source, /createRequire\(import\.meta\.url\)\('original-fs'\)/)
  assert.match(source, /process\.noAsar = true/)
  assert.match(source, /handle = await openAsarFile\(asarPath\)/)
})

test('packed DSH 0.3 reports the built-in client adapter instead of an un-installable patch', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-sw-packed-'))
  const previous = process.resourcesPath
  try {
    await writeFile(join(directory, 'app.asar'), buildAsar({
      'dsh/package.json': Buffer.from(JSON.stringify({ version: '0.3.0-rc.4' })),
    }))
    process.resourcesPath = directory
    const status = await corePatchStatus()
    assert.equal(status.supported, false)
    assert.equal(status.reason, 'client-adapter')
    assert.equal(status.native, true)
    assert.equal(status.dshVersion, '0.3.0-rc.4')
  } finally {
    process.resourcesPath = previous
    await rm(directory, { recursive: true, force: true })
  }
})

test('unpacked DSH 0.3 also reports the built-in client adapter', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-sw-root-'))
  try {
    await writeFile(join(root, 'package.json'), JSON.stringify({ version: '0.3.0-rc.2' }))
    const marker = join(root, 'node_modules', '@deepseek-ai', 'dsh-api-session-controller')
    await mkdir(marker, { recursive: true })
    await writeFile(join(marker, 'package.json'), JSON.stringify({ version: '0.3.0-rc.2' }))
    const status = await corePatchStatus({ root })
    assert.equal(status.reason, 'client-adapter')
    assert.equal(status.native, true)
    assert.equal(status.dshVersion, '0.3.0-rc.2')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('DSH 0.3 host reads the model catalog from modelController with a 0.2 fallback', async () => {
  const catalog = {
    routableProviders: ['p'],
    groups: [{ id: 'p', name: 'Provider', models: [{ id: 'm', name: 'Model' }] }],
  }
  const agent = {
    model: {
      current: () => ({ provider: 'p', model: 'm' }),
      select() {},
    },
  }
  function context({ modelController, legacyCatalog }) {
    return {
      sessionController: {
        ...(legacyCatalog ? { modelCatalog: async () => legacyCatalog } : {}),
      },
      get(name) { return name === 'modelController' ? modelController : undefined },
      tools: { guard: () => () => {} },
      agents: { get: () => agent },
      llm: { resolveCallConfig: async () => {} },
      logger: { warn() {} },
      on: () => () => {},
    }
  }
  const modern = createSessions(context({ modelController: { catalog: async () => catalog } }))
  modern.allow('s1')
  const fromModern = await modern.modelOptions('s1')
  assert.deepEqual(fromModern, {
    groups: [{ id: 'p', name: 'Provider', models: [{ id: 'm', name: 'Model' }] }],
    current: { provider: 'p', model: 'm' },
  })

  const legacy = createSessions(context({ legacyCatalog: catalog }))
  legacy.allow('s1')
  assert.deepEqual(await legacy.modelOptions('s1'), fromModern)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { createPersistence } from '../src/persistence.mjs'

function credentials() {
  const records = new Map()
  let queue = Promise.resolve()
  return {
    records,
    async readRecord(key) { return structuredClone(records.get(key)) },
    modifyRecord(key, mutate) {
      const operation = queue.then(async () => {
        const next = await mutate(structuredClone(records.get(key)))
        if (next !== undefined) records.set(key, structuredClone(next))
        return structuredClone(records.get(key))
      })
      queue = operation.catch(() => {})
      return operation
    },
  }
}

const empty = () => ({ version: 1, hosted: [], joined: [] })

test('credential namespace stores room snapshot, preserving the host key across plugin instances', async () => {
  const store = credentials()
  const first = createPersistence(store)
  assert.equal(await first.load(), undefined)
  const [one, concurrent] = await Promise.all([first.identity(), first.identity()])
  assert.equal(one.pin, concurrent.pin)
  const state = { ...empty(), hosted: [{ id: 'room' }] }
  await first.save(state)
  const second = createPersistence(store)
  assert.deepEqual(await second.load(), state)
  const restored = await second.identity()
  assert.equal(restored.pin, one.pin)
  assert.notEqual(restored.fingerprint, one.fingerprint)
  assert.equal(store.records.get('dsh-shared-workspaces/state').payload.snapshot.hosted[0].id, 'room')
})

test('stale DSH instances cannot overwrite a newer snapshot', async () => {
  const store = credentials()
  const first = createPersistence(store)
  const second = createPersistence(store)
  await Promise.all([first.load(), second.load()])
  await first.save({ ...empty(), hosted: [{ id: 'kept' }] })
  await assert.rejects(second.save(empty()), { status: 409 })
  assert.deepEqual((await createPersistence(store).load()).hosted, [{ id: 'kept' }])
})

test('a lost or invalid identity is not silently replaced for existing rooms', async () => {
  const store = credentials()
  const first = createPersistence(store)
  await first.load()
  await first.save({ ...empty(), hosted: [{ id: 'room' }] })
  const next = createPersistence(store)
  await next.load()
  await assert.rejects(next.identity(), { status: 503, message: /missing/ })
  assert.equal(store.records.has('dsh-shared-workspaces/identity'), false)
  store.records.set('dsh-shared-workspaces/identity', { kind: 'grant', payload: { format: 1, key: 'invalid' } })
  await assert.rejects(next.identity(), { status: 503, message: /Invalid/ })
  assert.equal(store.records.get('dsh-shared-workspaces/identity').payload.key, 'invalid')
})

// Two callers used to race the same read: whichever finished last set `revision`, and a save could
// then pass its revision check against a value the other caller never saw. Loading is now shared.
test('concurrent loads share one credential read', async () => {
  const store = credentials()
  let reads = 0
  const counted = { ...store, async readRecord(key) { reads += 1; return store.readRecord(key) } }
  const persistence = createPersistence(counted)
  const [first, second] = await Promise.all([persistence.load(), persistence.load()])
  assert.equal(reads, 1, 'the second caller joins the first read')
  assert.equal(first, second)
  // A later call still returns immediately: the stored revision must not be re-read behind a save.
  assert.equal(await persistence.load(), first)
  assert.equal(reads, 1)
})

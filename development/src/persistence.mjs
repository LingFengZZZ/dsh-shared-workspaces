import { randomUUID } from 'node:crypto'
import { createOverlayIdentity } from './overlay-identity.mjs'
import { problem } from './transport.mjs'

const STATE_KEY = 'dsh-shared-workspaces/state'
const IDENTITY_KEY = 'dsh-shared-workspaces/identity'
const MAX_STATE_BYTES = 8 * 1024 * 1024

function payload(record, kind) {
  if (record === undefined) return undefined
  const value = record.payload
  if (record.kind !== 'grant' || value?.format !== 1 || typeof value !== 'object' || Array.isArray(value)) {
    throw problem(503, `Invalid saved collaboration ${kind}.`)
  }
  return value
}

export function createPersistence(credentials) {
  let revision
  let loaded = false
  let savedState
  let writes = Promise.resolve()
  let loading
  return {
    /**
     * Read the stored state once. A second caller joins the first load instead of racing it: two
     * concurrent reads could otherwise leave `revision` pointing at whichever finished last, and a
     * save would then succeed against a stale revision.
     * @returns the stored snapshot, or undefined when nothing was saved yet.
     */
    load() {
      loading ??= (async () => {
        const value = payload(await credentials.readRecord(STATE_KEY), 'state')
        if (value && (typeof value.revision !== 'string' || value.snapshot?.version !== 1
            || !Array.isArray(value.snapshot.hosted) || !Array.isArray(value.snapshot.joined))) {
          throw problem(503, 'Invalid saved collaboration state.')
        }
        revision = value?.revision
        savedState = value?.snapshot
        loaded = true
        return savedState
      })()
      return loading
    },
    save(snapshot) {
      if (!loaded) return Promise.reject(problem(503, 'Collaboration state has not loaded.'))
      const data = JSON.stringify(snapshot)
      if (Buffer.byteLength(data) > MAX_STATE_BYTES) return Promise.reject(problem(413, 'The collaboration state is too large to save.'))
      const safeSnapshot = JSON.parse(data)
      const operation = writes.then(async () => {
        const nextRevision = randomUUID()
        await credentials.modifyRecord(STATE_KEY, async current => {
          if (payload(current, 'state')?.revision !== revision) {
            throw problem(409, 'Collaboration state changed in another DSH instance. Reopen this plugin.')
          }
          return { kind: 'grant', payload: { format: 1, revision: nextRevision, snapshot: safeSnapshot } }
        })
        revision = nextRevision
        savedState = safeSnapshot
      })
      writes = operation.catch(() => {})
      return operation
    },
    async identity() {
      if (!loaded) throw problem(503, 'Collaboration state has not loaded.')
      const record = await credentials.modifyRecord(IDENTITY_KEY, async current => {
        if (current !== undefined) return undefined
        if (savedState?.hosted.length) throw problem(503, 'The saved host identity is missing. Restore it before reopening a saved room.')
        const { key } = createOverlayIdentity()
        return { kind: 'grant', payload: { format: 1, key } }
      })
      const value = payload(record, 'identity')
      if (typeof value?.key !== 'string' || value.key.length > 2048) throw problem(503, 'Invalid saved collaboration identity.')
      try {
        return createOverlayIdentity(Date.now(), value.key)
      } catch {
        throw problem(503, 'Invalid saved collaboration identity.')
      }
    },
  }
}

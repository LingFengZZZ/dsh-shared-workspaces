import { createHash } from 'node:crypto'
import { problem } from './transport.mjs'
import { WIRE_LIMITS, transcriptMessage, cutMessageContent } from './wire-cut.mjs'

const HISTORY_PAGE_MESSAGES = WIRE_LIMITS.historyPageMessages
const HISTORY_PAGE_CHARS = WIRE_LIMITS.historyPageChars
const LIVE_MESSAGE_CHAR_LIMIT = WIRE_LIMITS.liveMessageChars
const SNAPSHOT_WORKERS = 4

function isSequence(value, minimum = 0) {
  return Number.isSafeInteger(value) && value >= minimum && !Object.is(value, -0)
}

export function visibleMessages(records) {
  return records.map(({ event }) => transcriptMessage(event, LIVE_MESSAGE_CHAR_LIMIT)).filter(Boolean).slice(-60)
}

function sessionDisplayTitle(row) {
  const title = row.projections?.values?.title
  return typeof title === 'string' && title.trim() ? title.trim().slice(0, 500) : 'Untitled conversation'
}

async function snapshotSessions(controller, workspace, listRows = null) {
  const membership = new Set(workspace.sessionIds)
  if (membership.size === 0) return []
  const signal = AbortSignal.timeout(20_000)
  const items = listRows ?? (await controller.list({}, signal)).items
  const rows = items.filter(row => membership.has(row.sessionId) && row.origin !== 'subagent')
  const snapshots = new Array(rows.length)
  let next = 0
  const capture = async () => {
    while (next < rows.length) {
      const index = next++
      const row = rows[index]
      const id = row.sessionId
      let state
      try {
        // `state` opens cold logs passively, including older persisted formats.
        state = await controller.state({ sessionId: id }, signal)
      } catch (error) {
        if (error?.code === 'session/not-found' && !workspace.sessionIds.includes(id)) continue
        throw error
      }
      if (!isSequence(state.cursor, -1)) throw problem(503, 'A conversation snapshot could not be prepared.')
      snapshots[index] = { id, title: sessionDisplayTitle(row), throughSeq: state.cursor }
    }
  }
  await Promise.all(Array.from({ length: Math.min(SNAPSHOT_WORKERS, rows.length) }, capture))
  const remaining = new Set(workspace.sessionIds)
  return snapshots.filter(item => item && remaining.has(item.id))
}

function historyPosition(throughSeq, cursor) {
  if (!isSequence(throughSeq, -1) || throughSeq === Number.MAX_SAFE_INTEGER) {
    throw problem(400, 'Invalid conversation history boundary.')
  }
  if (cursor == null) return { beforeSeq: throughSeq + 1 }
  if (isSequence(cursor) && cursor <= throughSeq + 1) return { beforeSeq: cursor }
  const match = typeof cursor === 'string' && /^(0|[1-9]\d{0,15}):([1-9]\d{0,15})$/.exec(cursor)
  if (match) {
    const seq = Number(match[1])
    const offset = Number(match[2])
    if (isSequence(seq) && seq <= throughSeq && isSequence(offset, 1)) return { beforeSeq: seq + 1, seq, offset }
  }
  throw problem(400, 'Invalid conversation history boundary.')
}

function nativeTurnEndReason(reason) {
  switch (reason?.kind) {
    case 'completed': return { kind: 'completed' }
    case 'blocked': return { kind: 'blocked' }
    case 'interrupted': return { kind: 'interrupted' }
    case 'max-tokens': return { kind: 'max-tokens' }
    case 'aborted': {
      const cause = reason.reason?.kind
      return { kind: 'aborted', reason: { kind: ['user', 'parent', 'disposed'].includes(cause) ? cause : 'legacy' } }
    }
    case 'error': return { kind: 'error', error: { code: 'SHARED', message: 'The shared turn ended with an error.' } }
    default: return { kind: 'interrupted' }
  }
}

function nativeHistoryEntries(conversationId, records, messages, beforeSeq, nextCursor) {
  const rows = new Map(messages.map(row => [row.seq, row]))
  const firstSeq = typeof nextCursor === 'string' ? messages[0]?.seq ?? 0 : nextCursor ?? 0
  const entries = []
  const startedTurns = new Set()
  const startedSteps = new Set()
  let activeTurn
  const nativeSeq = (seq, offset) => {
    const value = seq * 5 + offset
    if (!isSequence(value)) throw problem(502, 'A native conversation page could not be prepared.')
    return value
  }
  const addBoundary = (event, type, offset, data) => {
    entries.push({ type: 'event', event: {
      type, seq: nativeSeq(event.seq, offset), time: isSequence(event.time) ? event.time : 0, data,
    } })
  }
  const startTurn = (event, turn) => {
    if (startedTurns.has(turn)) return
    addBoundary(event, 'turn/start', 0, { turn })
    startedTurns.add(turn)
  }
  const startStep = (event, turn, step) => {
    startTurn(event, turn)
    const key = `${turn}:${step}`
    if (startedSteps.has(key)) return
    addBoundary(event, 'step/start', 1, { turn, step })
    startedSteps.add(key)
  }
  for (const { event } of records) {
    if (!isSequence(event?.seq) || event.seq < firstSeq || event.seq >= beforeSeq) continue
    const { seq, type, data } = event
    const row = rows.get(seq)
    if (row !== undefined) {
      const turn = Number.isSafeInteger(row.turn) && row.turn >= 1 ? row.turn
        : Number.isSafeInteger(activeTurn) && activeTurn >= 1 ? activeTurn : 1
      const step = type === 'assistant/message' && isSequence(data?.step) ? data.step : 1
      startStep(event, turn, step)
      const content = [
        ...(row.text || row.reasoning ? cutMessageContent(row.text, row.reasoning) : []),
        ...(Array.isArray(row.images) ? row.images : []),
      ]
      const messageId = `shared-${conversationId}:${seq}`
      const messageData = type === 'user/message'
        ? { id: messageId, role: 'user', source: { kind: 'user', ...(typeof row.rpcId === 'string' ? { rpcId: row.rpcId } : {}) }, content }
        : {
            turn, step,
            message: { id: messageId, role: 'assistant', source: { kind: 'model', provider: 'shared', model: 'shared' }, content },
            stream: [],
          }
      entries.push({ type: 'event', sharedOffset: row.offset, sharedEnd: row.offset + row.text.length,
        event: { type, seq: nativeSeq(seq, 2), time: isSequence(event.time) ? event.time : 0, surfaceOp: 'append', data: messageData } })
      continue
    }
    if (!isSequence(data?.turn) || data.turn < 1) continue
    if (type === 'turn/start') {
      activeTurn = data.turn
      startTurn(event, data.turn)
    } else if (type === 'step/start' && isSequence(data.step)) {
      activeTurn = data.turn
      startStep(event, data.turn, data.step)
    } else if (type === 'step/end' && isSequence(data.step)) {
      startStep(event, data.turn, data.step)
      addBoundary(event, type, 3, { turn: data.turn, step: data.step })
    } else if (type === 'turn/end') {
      startTurn(event, data.turn)
      addBoundary(event, type, 4, { turn: data.turn, reason: nativeTurnEndReason(data.reason) })
      if (activeTurn === data.turn) activeTurn = undefined
    }
  }
  entries.sort((left, right) => left.event.seq - right.event.seq)
  return entries
}

async function historyPage(controller, sessionId, { throughSeq, cursor, reasoning } = {}, nativeConversationId) {
  const position = historyPosition(throughSeq, cursor)
  const { beforeSeq } = position
  if (throughSeq === -1 || beforeSeq === 0) {
    return { messages: [], nextCursor: null, ...(nativeConversationId === undefined ? {} : { nativeEntries: [] }) }
  }
  const address = { kind: 'session', sessionId }
  const page = await controller.events({ address, throughSeq, beforeSeq, maxMessages: HISTORY_PAGE_MESSAGES }, AbortSignal.timeout(5_000))
  // page.cursor remains the inclusive snapshot cut. The earliest raw event
  // supplies the next exclusive bound, even when the view removes every row.
  const earliest = page.records[0]?.event?.seq
  let nextCursor = page.hasMore && isSequence(earliest, 1) && earliest < beforeSeq ? earliest : null
  const userTurns = new Map()
  let activeTurn
  for (const { event } of page.records) {
    if (event?.type === 'turn/start') {
      const turn = event.data?.turn
      activeTurn = Number.isSafeInteger(turn) && turn >= 1 ? turn : undefined
    } else if (event?.type === 'user/message'
        && (event.surfaceOp === undefined || event.surfaceOp === 'append')
        && event.data?.role === 'user' && event.data?.source?.kind === 'user') {
      // Only attribute a user message when this raw slice includes its native
      // turn boundary. Older pages beginning mid-turn remain explicitly unknown.
      if (activeTurn !== undefined) userTurns.set(event.seq, activeTurn)
    }
  }
  const messages = []
  let remaining = HISTORY_PAGE_CHARS
  let continued = position.seq === undefined
  // DSH can include a whole source-event group past its message budget.
  // Bound the wire response without dropping the older portion of that group.
  for (let index = page.records.length - 1; index >= 0; index--) {
    const event = page.records[index].event
    if (!isSequence(event?.seq) || event.seq > throughSeq || event.seq >= beforeSeq) continue
    const message = transcriptMessage(event, Infinity, reasoning === true)
    if (!message) continue
    // An image-only message has no text length to fragment. Emit it as one row (with attachment
    // references only) without charging the text budget.
    if (message.text.length === 0 && Array.isArray(message.images) && message.images.length > 0) {
      if (position.seq === event.seq) {
        if (position.offset !== 0) throw problem(400, 'Invalid conversation history boundary.')
        continued = true
      }
      if (!continued) throw problem(409, 'This conversation history page is no longer available.')
      if (!remaining || messages.length === HISTORY_PAGE_MESSAGES) {
        nextCursor = messages.at(-1)?.seq ?? nextCursor
        break
      }
      const turn = event.type === 'assistant/message' ? event.data?.turn : userTurns.get(event.seq)
      messages.push({
        role: message.role, text: '', seq: event.seq, offset: 0, images: message.images,
        ...(Number.isSafeInteger(turn) && turn >= 1 ? { turn } : {}),
      })
      continue
    }
    let end = message.text.length
    if (event.seq === position.seq) {
      end = position.offset
      if (end >= message.text.length) throw problem(400, 'Invalid conversation history boundary.')
      continued = true
    }
    if (!continued) throw problem(409, 'This conversation history page is no longer available.')
    if (!remaining || messages.length === HISTORY_PAGE_MESSAGES) {
      nextCursor = messages.at(-1).seq
      break
    }
    let start = Math.max(0, end - remaining)
    // Preserve complete Unicode surrogate pairs across message fragments.
    if (start > 0 && /^[\uDC00-\uDFFF]$/.test(message.text[start])) start++
    if (start === end) {
      nextCursor = messages.at(-1).seq
      break
    }
    const turn = event.type === 'assistant/message' ? event.data?.turn : userTurns.get(event.seq)
    const row = {
      role: message.role, text: message.text.slice(start, end), seq: event.seq, offset: start,
      ...(message.reasoning && start === 0 ? { reasoning: message.reasoning } : {}),
      ...(message.images?.length && start === 0 ? { images: message.images } : {}),
      ...(message.rpcId && start === 0 ? { rpcId: message.rpcId } : {}),
    }
    if (Number.isSafeInteger(turn) && turn >= 1) row.turn = turn
    messages.push(row)
    remaining -= end - start
    if (start > 0) {
      nextCursor = `${event.seq}:${start}`
      break
    }
  }
  if (!continued) throw problem(409, 'This conversation history page is no longer available.')
  return {
    messages: messages.reverse(),
    nextCursor,
    ...(nativeConversationId === undefined ? {} : {
      nativeEntries: nativeHistoryEntries(nativeConversationId, page.records, messages, beforeSeq, nextCursor),
      ...(isSequence(earliest) ? { nativeFirstSeq: earliest } : {}),
    }),
  }
}

async function nativeHistoryPage(controller, sessionId, { throughSeq, cursor } = {}) {
  const position = historyPosition(throughSeq, cursor)
  if (position.offset !== undefined) throw problem(400, 'Invalid conversation history boundary.')
  const { beforeSeq } = position
  if (throughSeq === -1 || beforeSeq === 0) return { entries: [], nextCursor: null }
  const page = await controller.events({
    address: { kind: 'session', sessionId }, throughSeq, beforeSeq, maxMessages: HISTORY_PAGE_MESSAGES,
  }, AbortSignal.timeout(5_000))
  const entries = page.records.filter(entry => isSequence(entry?.event?.seq))
  const earliest = entries[0]?.event?.seq
  const nextCursor = page.hasMore && isSequence(earliest, 1) && earliest < beforeSeq ? earliest : null
  return { entries, nextCursor, ...(isSequence(earliest) ? { firstSeq: earliest } : {}) }
}

// The native picker switches by real provider/model route, so the room exposes those pairs
// instead of opaque ids: the client feeds this straight into DSH's own model menu.
function routableGroups(catalog) {
  const routable = new Set(catalog.routableProviders)
  return catalog.groups
    .filter(group => typeof group.id === 'string' && routable.has(group.id) && Array.isArray(group.models))
    .map(group => ({
      id: group.id,
      name: group.name || group.id,
      models: group.models
        .filter(model => typeof model.id === 'string' && model.id.length > 0)
        .map(model => ({
          id: model.id,
          name: model.name || model.id,
          ...(model.reasoning ? { reasoning: model.reasoning } : {}),
        })),
    }))
}

function currentSelection(agent) {
  const selection = typeof agent?.model?.current === 'function' ? agent.model.current() : undefined
  if (!selection || typeof selection.provider !== 'string' || typeof selection.model !== 'string') return null
  return {
    provider: selection.provider,
    model: selection.model,
    ...(typeof selection.reasoningEffort === 'string' ? { reasoningEffort: selection.reasoningEffort } : {}),
  }
}

export function createSessions(ctx) {
  const controller = ctx.sessionController
  const modelController = typeof ctx.get === 'function' ? ctx.get('modelController') : undefined
  const skillRegistry = typeof ctx.get === 'function' ? ctx.get('skills') : undefined
  const restricted = new Set()
  const masks = new Map()
  const snapshotCache = new WeakMap()
  const snapshotInFlight = new WeakMap()
  const listCache = new WeakMap()
  const listInFlight = new WeakMap()
  const nativeFollow = typeof controller.follow === 'function'
  const nativeQueue = nativeFollow && typeof controller.projections === 'function'
    && typeof controller.observeProjections === 'function' && typeof controller.updateQueue === 'function'
  const nativeResumeQueue = nativeQueue && typeof controller.resumeQueue === 'function' && typeof controller.resolveAgent === 'function'
  const SNAPSHOT_TTL_MS = 5_000
  const SNAPSHOT_DEADLINE_MS = 15_000
  const LIST_TTL_MS = 5_000
  const LIST_STALE_MS = 5 * 60_000
  const stopGuard = ctx.tools.guard(execution => restricted.has(execution.agent?.id)
    ? 'Tools are disabled in a shared workspace conversation.' : undefined)
  // Share only the host's ordinary user and workspace skill folders. Bundled, custom,
  // runtime and plugin-owned skills stay on the host just like they do for a local session.
  const SHARED_SKILL_SOURCES = new Set(['user-dsh', 'user-agents', 'project-dsh', 'project-agents'])
  const SKILL_TOKEN = /(?<!\S)\/([\w-]+)(?!\S)/gu
  const skillCache = new Map()
  const skillSupported = typeof skillRegistry?.snapshot === 'function'
  const skillText = (value, max) => typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/gu, ' ').trim().slice(0, max) : ''

  async function sharedSkills(cwd) {
    if (!skillSupported || typeof cwd !== 'string') return { available: false, skills: [], names: new Set() }
    const cached = skillCache.get(cwd)
    if (cached && Date.now() - cached.at < 3_000) return cached.value
    let snapshot
    try {
      snapshot = await withDeadline(Promise.resolve().then(() => skillRegistry.snapshot({ cwd })), 8_000,
        'The host skill catalog took too long to load.')
    } catch {
      throw problem(503, 'The host skill catalog is unavailable.')
    }
    if (!snapshot || !Array.isArray(snapshot.skills)) throw problem(503, 'The host skill catalog is unavailable.')
    const seen = new Set()
    const skills = []
    // snapshot() contains the winning definition for each name across the host's providers.
    // Checking that winner (not a raw directory listing) prevents a private skill from being
    // exposed or invoked when it shadows a shared one with the same name.
    for (const row of snapshot.skills) {
      if (skills.length >= 256 || !row || !SHARED_SKILL_SOURCES.has(row.source)
        || row.invocation?.userInvocable !== true || typeof row.name !== 'string'
        || !/^[a-z0-9][a-z0-9_-]{0,127}$/.test(row.name) || seen.has(row.name)) continue
      seen.add(row.name)
      skills.push({
        name: row.name,
        description: skillText(row.description, 512),
        ...(typeof row.whenToUse === 'string' && row.whenToUse ? { whenToUse: skillText(row.whenToUse, 512) } : {}),
        modelInvocable: row.invocation.modelInvocable === true,
      })
    }
    skills.sort((a, b) => a.name.localeCompare(b.name))
    const names = new Set(skills.map(row => row.name))
    const hidden = new Set(snapshot.skills
      .map(row => row?.name).filter(name => typeof name === 'string' && !names.has(name)))
    const value = { available: true, skills, names, hidden }
    skillCache.set(cwd, { at: Date.now(), value })
    while (skillCache.size > 32) skillCache.delete(skillCache.keys().next().value)
    return value
  }

  async function localSkill(name) {
    if (!skillSupported || typeof name !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,127}$/.test(name)) return null
    let skill
    try {
      skill = await withDeadline(Promise.resolve().then(() => skillRegistry.get(name)), 8_000,
        'The local skill took too long to load.')
    } catch {
      throw problem(503, 'The local skill is unavailable.')
    }
    if (!skill || !SHARED_SKILL_SOURCES.has(skill.source) || skill.invocation?.userInvocable !== true) return null
    if (typeof skill.content !== 'string' || skill.content.length > 64_000) {
      throw problem(400, 'This skill is too large to send to a shared conversation.')
    }
    return { name: skill.name, content: skill.content }
  }

  // Only the visible user submissions cross the collaboration link. In particular, do not
  // publish tool approvals or other internal inbox rows, and do not pass through host paths.
  function visibleQueue(value) {
    const result = { 'next-turn': [], 'next-step': [] }
    let budget = 512 * 1024
    const safeName = name => typeof name === 'string' && name.length > 0 && name.length <= 1024
      && !/[\u0000-\u001f\u007f]/.test(name)
    const safeCount = count => Number.isSafeInteger(count) && count >= 0
    const visibleAttachment = (type, attachment) => {
      if (!attachment || typeof attachment !== 'object' || Array.isArray(attachment)) return undefined
      const { attachmentId } = attachment
      if (typeof attachmentId !== 'string' || attachmentId.length === 0 || attachmentId.length > 512) return undefined
      if (type === 'file') {
        if (!attachment.name || !safeName(attachment.name) || !safeCount(attachment.bytes)) return undefined
        return { attachmentId, name: attachment.name, bytes: attachment.bytes }
      }
      if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(attachment.mediaType)
        || !safeCount(attachment.bytes) || !safeCount(attachment.width) || !safeCount(attachment.height)
        || attachment.width === 0 || attachment.height === 0 || attachment.width > 1_000_000 || attachment.height > 1_000_000) return undefined
      const image = { attachmentId, mediaType: attachment.mediaType, bytes: attachment.bytes,
        width: attachment.width, height: attachment.height }
      if (attachment.name !== undefined) {
        if (!safeName(attachment.name)) return undefined
        image.name = attachment.name
      }
      if (attachment.originalDimensions !== undefined) {
        const size = attachment.originalDimensions
        if (!size || typeof size !== 'object' || !safeCount(size.width) || !safeCount(size.height)
          || size.width === 0 || size.height === 0 || size.width > 1_000_000 || size.height > 1_000_000) return undefined
        image.originalDimensions = { width: size.width, height: size.height }
      }
      return image
    }
    for (const target of Object.keys(result)) {
      const rows = Array.isArray(value?.[target]) ? value[target] : []
      for (const row of rows.slice(0, 100)) {
        if (!row || typeof row !== 'object' || typeof row.id !== 'string' || row.id.length === 0 || row.id.length > 512) continue
        if (row.source?.kind !== 'user') continue
        const content = []
        let size = 64
        for (const part of Array.isArray(row.content) ? row.content.slice(0, 32) : []) {
          if (part?.type === 'text' && typeof part.text === 'string' && part.text.length <= 64_000) {
            if (size + part.text.length > budget) break
            content.push({ type: 'text', text: part.text })
            size += part.text.length
          } else if ((part?.type === 'image' || part?.type === 'file') && part.attachment && typeof part.attachment === 'object') {
            const attachment = visibleAttachment(part.type, part.attachment)
            if (!attachment) continue
            const length = JSON.stringify(attachment).length
            if (length > 16_384 || size + length > budget) continue
            content.push({ type: part.type, attachment })
            size += length
          }
        }
        if (content.length === 0) continue
        if (size > budget) break
        budget -= size
        const source = { kind: 'user' }
        if (typeof row.source.rpcId === 'string' && row.source.rpcId.length <= 512) source.rpcId = row.source.rpcId
        result[target].push({ id: row.id, source, content })
      }
    }
    return result
  }

  function queueChanged(before, after) {
    return JSON.stringify(before) !== JSON.stringify(after)
  }

  function queueFailure(error) {
    const code = typeof error?.code === 'string' ? error.code : ''
    if (code === 'session/queue-item-not-found') return problem(409, 'This waiting message is no longer available.')
    if (code === 'session/steer-unavailable') return problem(409, 'This conversation is no longer running, so the message cannot interrupt it.')
    if (code === 'session/not-found') return problem(404, 'This shared conversation is no longer available.')
    return problem(503, 'The waiting message could not be changed on the host.')
  }

  function resumeFailure(error) {
    const code = typeof error?.code === 'string' ? error.code : ''
    if (code === 'session/not-found') return problem(404, 'This shared conversation is no longer available.')
    if (code === 'session/agent-busy') return problem(409, 'The waiting messages could not be resumed on the host.')
    return problem(503, 'The waiting messages could not be resumed on the host.')
  }

  function snapshotSignature(workspace) {
    return Array.isArray(workspace?.sessionIds) ? workspace.sessionIds.join('\u0000') : ''
  }
  function withDeadline(promise, ms, message) {
    let timer
    const guard = new Promise((_, reject) => {
      timer = setTimeout(() => reject(problem(503, message)), ms)
      timer.unref?.()
    })
    return Promise.race([promise, guard]).finally(() => clearTimeout(timer))
  }
  function readSessionList(fresh = false) {
    const cached = listCache.get(controller)
    if (!fresh && cached && Date.now() - cached.at < LIST_TTL_MS) return Promise.resolve(cached.rows)
    const running = listInFlight.get(controller)
    if (!fresh && running) return running
    const promise = withDeadline(
      Promise.resolve().then(() => controller.list({}, AbortSignal.timeout(20_000))),
      SNAPSHOT_DEADLINE_MS,
      'The session list could not be read.',
    )
      .then(value => {
        const rows = Array.isArray(value?.items) ? value.items : []
        listCache.set(controller, { rows, at: Date.now() })
        return rows
      })
      .catch(error => {
        if (cached && Date.now() - cached.at < LIST_STALE_MS) return cached.rows
        throw error
      })
      .finally(() => {
        if (listInFlight.get(controller) === promise) listInFlight.delete(controller)
      })
    listInFlight.set(controller, promise)
    return promise
  }

  // DSH 0.3 moved the model catalog from SessionController.modelCatalog() to the
  // modelController service. Keep the 0.2.x method as a fallback for older builds.
  async function readModelCatalog() {
    if (typeof modelController?.catalog === 'function') return modelController.catalog()
    if (typeof controller.modelCatalog === 'function') return controller.modelCatalog()
    throw problem(503, 'The host model catalog is unavailable.')
  }

  function liveSharedAgent(sessionId) {
    if (!restricted.has(sessionId)) throw problem(403, 'Only new shared conversations can change models.')
    const agent = ctx.agents.get(sessionId)
    if (typeof agent?.model?.select !== 'function') throw problem(409, 'The shared conversation is not active on the host.')
    return agent
  }

  return {
    restore(sessionId) { restricted.add(sessionId) },
    // Newer DSH hosts can pass through their own durable log and live assistant chunks.
    nativeFollow,
    nativeQueue,
    nativeResumeQueue,
    skillSupported,
    sharedSkills,
    localSkill,
    skillInvocation(line, access) {
      // Match the host's own user-explicit skill tokens. A known host skill that is not in the
      // shareable snapshot must never reach DSH's slash handler, where it would load on the host.
      const names = [...line.matchAll(SKILL_TOKEN)].map(match => match[1])
      if (names.some(name => access.hidden?.has(name))) {
        throw problem(403, 'That host skill is not shared with collaborators.')
      }
      const first = names[0]
      return first !== undefined && access.names.has(first) && line.trimStart().startsWith(`/${first}`)
        ? { name: first }
        : null
    },
    async *follow(sessionId, signal) {
      if (!nativeFollow) throw problem(503, 'Live conversation streaming is unavailable on this DSH build.')
      const frames = controller.follow({
        address: { kind: 'session', sessionId },
        maxMessages: HISTORY_PAGE_MESSAGES,
        assistantStream: true,
      }, signal)
      if (!nativeQueue) { yield* frames; return }
      const follow = frames[Symbol.asyncIterator]()
      const observerAbort = new AbortController()
      const projectionSignal = signal ? AbortSignal.any([signal, observerAbort.signal]) : observerAbort.signal
      const observed = controller.observeProjections({ sessionId }, projectionSignal)[Symbol.asyncIterator]()
      const never = new Promise(() => {})
      const settle = (kind, promise) => promise.then(
        result => ({ kind, result }), error => ({ kind, error }),
      )
      let pendingFrame = settle('frame', follow.next())
      let pendingChange = settle('change', observed.next())
      let previous
      try {
        while (!signal?.aborted) {
          const outcome = await Promise.race([pendingFrame, pendingChange])
          if (signal?.aborted) return
          if (outcome.kind === 'frame') {
            if (outcome.error) throw outcome.error
            if (outcome.result.done) return
            pendingFrame = never
            const frame = outcome.result.value
            yield frame
            if (frame?.type === 'snapshot' && frame.projections?.values && typeof frame.projections.values === 'object') {
              const inbox = visibleQueue(frame.projections.values.inbox)
              if (!signal?.aborted && queueChanged(previous, inbox)) {
                previous = inbox
                yield { type: 'queue', inbox }
              }
            }
            pendingFrame = settle('frame', follow.next())
          } else {
            pendingChange = never
            if (outcome.error) {
              if (!signal?.aborted) ctx.logger?.warn?.('Shared workspace queue updates stopped.')
              continue
            }
            if (outcome.result.done) continue
            pendingChange = settle('change', observed.next())
            const change = outcome.result.value
            if (change?.type !== 'projection' || !Array.isArray(change.changes)) continue
            const published = change.changes.find(item => item?.key === 'inbox')
            if (!published) continue
            const inbox = visibleQueue(published.val)
            if (!signal?.aborted && queueChanged(previous, inbox)) {
              previous = inbox
              yield { type: 'queue', inbox }
            }
          }
        }
      } finally {
        observerAbort.abort()
        try { await observed.return?.() } catch { /* the observer may already be closed */ }
        try { await follow.return?.() } catch { /* the stream may already be closed */ }
        await Promise.allSettled([pendingFrame, pendingChange])
      }
    },
    async updateQueue(sessionId, itemId, action, assertApproved) {
      if (!nativeQueue || !restricted.has(sessionId)) throw problem(403, 'Only conversations created for this share can change waiting messages.')
      assertApproved()
      let result
      try {
        result = await withDeadline(
          Promise.resolve().then(() => controller.updateQueue({ sessionId, itemId, action })),
          8000,
          'The waiting message could not be changed on the host.',
        )
        if (result?.ok === false) throw Object.assign(new Error(result.error?.message), { code: result.error?.code })
      } catch (error) {
        throw queueFailure(error)
      }
      assertApproved()
      return { accepted: true }
    },
    /**
     * DSH 0.4 can wake an idle Agent to consume already-pending queued messages. Keep the same
     * share boundary as queue edits: only conversations this share created, only with chat
     * permission still valid before and after the Host call.
     */
    async resumeQueue(sessionId, assertApproved) {
      if (!nativeResumeQueue) throw problem(503, 'This DSH build cannot resume waiting messages.')
      if (!restricted.has(sessionId)) throw problem(403, 'Only conversations created for this share can resume waiting messages.')
      assertApproved()
      let result
      try {
        // Waking a cold Agent gives pending messages a fresh execution context. Apply the same
        // inherited-tool mask used by prompt/command before the queue can run anything.
        const resolved = await withDeadline(
          Promise.resolve().then(() => controller.resolveAgent(sessionId)),
          8000,
          'The waiting messages could not be resumed on the host.',
        )
        if (!resolved?.agent?.ctx?.tools) throw problem(503, 'The tool restriction could not be applied to this conversation.')
        if (!masks.has(resolved.agent)) masks.set(resolved.agent, resolved.agent.ctx.tools.restrict({ allow: [] }))
        result = await withDeadline(
          Promise.resolve().then(() => controller.resumeQueue({ sessionId })),
          8000,
          'The waiting messages could not be resumed on the host.',
        )
        if (result?.ok === false) throw Object.assign(new Error(result.error?.message), { code: result.error?.code })
      } catch (error) {
        throw resumeFailure(error)
      }
      assertApproved()
      return { accepted: true }
    },
    /** Give a conversation back its normal tool access once no share lists it any more. */
    release(sessionId) {
      if (!restricted.delete(sessionId)) return
      let agent
      try { agent = ctx.agents.get(sessionId) } catch { agent = undefined }
      const dispose = agent === undefined ? undefined : masks.get(agent)
      if (dispose === undefined) return
      try { dispose?.() } catch { /* the agent may already be gone */ }
      masks.delete(agent)
    },
    onChange(sessionId, callback) {
      const handler = session => {
        const id = session?.id ?? session?.sessionId
        if (id === sessionId) callback()
      }
      const off = ctx.on('session/event', handler)
      return typeof off === 'function' ? off : () => {}
    },
    observeUserMessages(callback) {
      if (typeof ctx?.on !== 'function' || typeof callback !== 'function') return () => {}
      const handler = (session, event) => {
        const sessionId = session?.id ?? session?.sessionId
        const type = event?.type ?? event?.event?.type
        const data = event?.data ?? event?.event?.data
        const rpcId = data?.source?.kind === 'user' ? data.source.rpcId : undefined
        if (typeof sessionId !== 'string' || type !== 'user/message'
            || typeof rpcId !== 'string' || rpcId.length < 8 || rpcId.length > 500) return
        const messageId = typeof data.id === 'string' && data.id.length > 0 && data.id.length <= 500 ? data.id : undefined
        try { callback({ sessionId, rpcId, ...(messageId === undefined ? {} : { messageId }) }) } catch { /* attribution must not block DSH's message event */ }
      }
      const off = ctx.on('session/event', handler)
      return typeof off === 'function' ? off : () => {}
    },
  // DSH names a durable message separately from the client's submit receipt. Read only the
  // matching identifiers from passive history when upgrading labels saved before that link was kept.
  async messageIds(sessionId, rpcIds) {
    const wanted = new Set(Array.isArray(rpcIds) ? rpcIds.filter(id => typeof id === 'string' && id.length >= 8 && id.length <= 500) : [])
    const found = new Map()
    if (wanted.size === 0 || typeof controller.events !== 'function') return found
    let beforeSeq
    for (let pageNumber = 0; pageNumber < 100 && wanted.size > 0; pageNumber++) {
      const page = await controller.events({ address: { kind: 'session', sessionId }, ...(beforeSeq === undefined ? {} : { beforeSeq }), maxMessages: 200 }, AbortSignal.timeout(5_000))
      const records = Array.isArray(page?.records) ? page.records : []
      for (const entry of records) {
        const event = entry?.event
        if (event?.type !== 'user/message' || event.data?.source?.kind !== 'user') continue
        const rpcId = event.data.source.rpcId
        const messageId = event.data.id
        if (!wanted.has(rpcId) || typeof messageId !== 'string' || messageId.length === 0 || messageId.length > 500) continue
        found.set(rpcId, messageId)
        wanted.delete(rpcId)
      }
      const earliest = records.reduce((minimum, entry) => isSequence(entry?.event?.seq) && entry.event.seq < minimum
        ? entry.event.seq : minimum, Number.POSITIVE_INFINITY)
      if (wanted.size === 0 || !page?.hasMore || !Number.isFinite(earliest) || earliest === 0 || earliest === beforeSeq) break
      beforeSeq = earliest
    }
    return found
  },
  runningOf(sessionId) {
      try {
        return ctx.agents.get(sessionId)?.status === 'running'
      } catch {
        return false
      }
    },
    async create(workspaceId, title, guard = () => {}) {
      guard()
      const { sessionId } = await controller.create({ workspaceId })
      restricted.add(sessionId)
      try {
        await controller.rename({ sessionId, title })
      } catch (error) {
        // The durable session already exists in the workspace. Preserve its identity.
        ctx.logger.warn('Shared workspace session created without its requested DSH title.')
      }
      return { id: sessionId, title }
    },
    async snapshot(workspace, { fresh = false } = {}) {
      if (!Array.isArray(workspace?.sessionIds) || workspace.sessionIds.length === 0) return []
      const signature = snapshotSignature(workspace)
      const cached = snapshotCache.get(workspace)
      if (!fresh && cached && cached.signature === signature && Date.now() - cached.at < SNAPSHOT_TTL_MS) {
        return cached.value.map(row => ({ ...row }))
      }
      const running = snapshotInFlight.get(workspace)
      if (!fresh && running && running.signature === signature) {
        return running.promise.then(rows => rows.map(row => ({ ...row })))
      }
      const promise = (async () => {
        const listRows = await readSessionList(fresh)
        return withDeadline(snapshotSessions(controller, workspace, listRows), SNAPSHOT_DEADLINE_MS,
          'A conversation snapshot could not be prepared.')
      })()
        .then(rows => {
          snapshotCache.set(workspace, { signature, at: Date.now(), value: rows })
          return rows
        })
        .finally(() => {
          if (snapshotInFlight.get(workspace)?.promise === promise) snapshotInFlight.delete(workspace)
        })
      snapshotInFlight.set(workspace, { signature, promise })
      return promise.then(rows => rows.map(row => ({ ...row })))
    },
    /** Lightweight, fresh display names for newly attached conversations. */
    async describe(sessionIds) {
      if (!Array.isArray(sessionIds)) return []
      const wanted = new Set(sessionIds.filter(id => typeof id === 'string' && id.length > 0 && id.length <= 500).slice(0, 256))
      if (wanted.size === 0) return []
      const rows = await readSessionList(true)
      return rows.filter(row => wanted.has(row.sessionId) && row.origin !== 'subagent')
        .map(row => ({ id: row.sessionId, title: sessionDisplayTitle(row) }))
    },
    async readNativePage(sessionId, options, conversationId) {
      if (nativeFollow) {
        const { firstSeq, nextCursor, entries } = await nativeHistoryPage(controller, sessionId, options)
        return {
          entries,
          hasMore: nextCursor != null,
          nextCursor,
          ...(typeof firstSeq === 'number' ? { firstSeq } : {}),
        }
      }
      const { nextCursor, nativeEntries, nativeFirstSeq } = await historyPage(controller, sessionId, options, conversationId)
      return {
        entries: nativeEntries ?? [],
        hasMore: nextCursor != null,
        nextCursor,
        // Earliest raw event the window actually contains: comparing it with the caller's cursor
        // tells a genuine gap apart from the ordinary holes between transcript-bearing events.
        ...(typeof nativeFirstSeq === 'number' ? { firstSeq: nativeFirstSeq } : {}),
      }
    },
    /**
     * Tail cursor of a conversation, straight from the controller.
     *
     * The page bound used to come from the last *visible* message, which quietly truncated every
     * reply that had no text part: a tool-only assistant turn sat past the bound and never shipped.
     */
    async latestSeq(sessionId) {
      const state = await controller.state({ sessionId }, AbortSignal.timeout(5_000))
      return isSequence(state?.cursor, -1) ? state.cursor : undefined
    },
    async head(sessionId) {
      if (nativeFollow) {
        const { records } = await controller.events({ address: { kind: 'session', sessionId }, maxMessages: 60 }, AbortSignal.timeout(5_000))
        let latest = -1
        for (const { event } of records) {
          if (isSequence(event?.seq) && event.seq > latest) latest = event.seq
        }
        let running = false
        try { running = ctx.agents.get(sessionId)?.status === 'running' } catch { /* session may be cold */ }
        return latest >= 0 ? { seq: latest, known: true, running } : { seq: 0, known: false, running }
      }
      const { records } = await controller.events({ address: { kind: 'session', sessionId }, maxMessages: 60 }, AbortSignal.timeout(5_000))
      let latest = 0
      let found = false
      for (const { event } of records) {
        if (!transcriptMessage(event, Infinity)) continue
        if (isSequence(event?.seq)) {
          found = true
          if (event.seq > latest) latest = event.seq
        }
      }
      let running = false
      try { running = ctx.agents.get(sessionId)?.status === 'running' } catch { /* session may be cold */ }
      return found ? { seq: latest * 5, known: true, running } : { seq: 0, known: false, running }
    },
    async readAttachment(sessionId, attachment, assertApproved) {
      if (!restricted.has(sessionId)) throw problem(403, 'Only conversations in this share can read attachments.')
      assertApproved()
      const gateway = typeof ctx.get === 'function' ? ctx.get('typertGateway') : undefined
      const connection = typeof ctx.get === 'function' ? ctx.get('connection') : undefined
      const peer = connection && typeof connection.browserPeer === 'object' ? connection.browserPeer : undefined
      if (gateway && typeof gateway.invoke === 'function') {
        try {
          const result = await gateway.invoke({
            namespace: 'session', method: 'attachment',
            args: { request: { sessionId, attachment } },
            ...(peer ? { peer } : {}),
          })
          if (!result || typeof result.data !== 'string') throw problem(404, 'Attachment not found.')
          return {
            attachment: result.attachment && typeof result.attachment === 'object' ? result.attachment : attachment,
            data: result.data,
          }
        } catch (error) {
          if (error?.status) throw error
          const code = typeof error?.code === 'string' ? error.code : ''
          if (/(?:^|\/)(?:invocation-unavailable|service-unavailable|method-unavailable|definition-unavailable|ambiguous-endpoint)$/.test(code)) {
            throw problem(503, 'Attachments are unavailable on this DSH build.')
          }
          throw problem(400, error?.message || 'Attachment read failed.')
        }
      }
      if (typeof controller.attachment === 'function') {
        const result = await controller.attachment({ sessionId, attachment }, AbortSignal.timeout(8000))
        if (result && typeof result.data === 'string') return result
      }
      throw problem(503, 'Attachments are unavailable on this DSH build.')
    },
    async read(sessionId) {
      const { records } = await controller.events({ address: { kind: 'session', sessionId }, maxMessages: 60 }, AbortSignal.timeout(5000))
      return visibleMessages(records)
    },
    async modelOptions(sessionId) {
      const agent = liveSharedAgent(sessionId)
      const catalog = await readModelCatalog()
      if (liveSharedAgent(sessionId) !== agent) throw problem(409, 'The shared conversation changed on the host.')
      return { groups: routableGroups(catalog), current: currentSelection(agent) }
    },
    async changeModel(sessionId, selection, guard) {
      const agent = liveSharedAgent(sessionId)
      const provider = typeof selection?.provider === 'string' ? selection.provider : ''
      const model = typeof selection?.model === 'string' ? selection.model : ''
      if (provider.length === 0 || provider.length > 256 || model.length === 0 || model.length > 256) {
        throw problem(400, 'Invalid model choice.')
      }
      const effort = selection?.reasoningEffort
      if (effort !== undefined && (typeof effort !== 'string' || effort.length === 0 || effort.length > 128)) {
        throw problem(400, 'Invalid reasoning effort.')
      }
      const catalog = await readModelCatalog()
      const routable = new Set(catalog.routableProviders)
      const offered = catalog.groups.find(group => group.id === provider)?.models?.some(item => item.id === model) === true
      if (!routable.has(provider) || !offered) throw problem(400, 'This model is not available on the host.')
      const next = { provider, model, ...(effort === undefined ? {} : { reasoningEffort: effort }) }
      try {
        await ctx.llm.resolveCallConfig(next, AbortSignal.timeout(5_000))
      } catch {
        throw problem(409, 'This model is no longer available on the host.')
      }
      if (liveSharedAgent(sessionId) !== agent) throw problem(409, 'The shared conversation changed on the host.')
      guard()
      // agent.model.select records this Session's next choice only; the Session Controller's
      // selectModel would also overwrite the main computer's deployment default.
      agent.model.select(next)
      return { groups: routableGroups(catalog), current: currentSelection(agent) }
    },
    allow(sessionId) {
      if (typeof sessionId === 'string') restricted.add(sessionId)
    },
    async prompt(sessionId, text, requestId, assertApproved, options = {}) {
      if (!restricted.has(sessionId)) throw problem(403, 'Only conversations created for this share can run approved prompts.')
      const { agent } = await controller.resolveAgent(sessionId)
      if (!agent?.ctx?.tools) throw problem(503, 'The tool restriction could not be applied to this conversation.')
      if (!masks.has(agent)) masks.set(agent, agent.ctx.tools.restrict({ allow: [] }))
      assertApproved()
      const mode = options.mode === 'steer' ? 'steer' : 'queue'
      const content = [
        ...(typeof text === 'string' && text.length > 0 ? [{ type: 'text', text }] : []),
        ...(Array.isArray(options.images) ? options.images : []),
      ]
      return controller.prompt({ sessionId, requestId, mode, content }, AbortSignal.timeout(8000))
    },
    async command(sessionId, line, assertApproved) {
      if (!restricted.has(sessionId)) throw problem(403, 'Only conversations created for this share can run approved commands.')
      const gateway = typeof ctx.get === 'function' ? ctx.get('typertGateway') : undefined
      if (!gateway || typeof gateway.invoke !== 'function') return { handled: false }
      const { agent } = await controller.resolveAgent(sessionId)
      if (!agent?.ctx?.tools) throw problem(503, 'The tool restriction could not be applied to this conversation.')
      if (!masks.has(agent)) masks.set(agent, agent.ctx.tools.restrict({ allow: [] }))
      assertApproved()
      const connection = typeof ctx.get === 'function' ? ctx.get('connection') : undefined
      const peer = connection && typeof connection.browserPeer === 'object' ? connection.browserPeer : undefined
      const request = {
        namespace: 'commands', method: 'execute',
        args: { agentId: sessionId, line, submittedAttachments: [] },
        ...(peer ? { peer } : {}),
      }
      try {
        const execution = await gateway.invoke(request)
        if (execution === undefined || execution === null) return { handled: false }
        if (execution.result?.kind === 'error') throw problem(400, execution.result.text || 'The command failed.')
        return { handled: true, commandId: execution.commandId ?? null, result: execution.result ?? null }
      } catch (error) {
        if (error?.status) throw error
        const code = typeof error?.code === 'string' ? error.code : ''
        if (/(?:^|\/)(?:invocation-unavailable|service-unavailable|method-unavailable|definition-unavailable|ambiguous-endpoint)$/.test(code)) {
          return { handled: false }
        }
        throw problem(400, error?.message || 'The command failed.')
      }
    },
    async cancel(sessionId, assertApproved) {
      if (!restricted.has(sessionId)) throw problem(403, 'Only conversations created for this share can be cancelled.')
      assertApproved()
      return controller.cancel({ sessionId })
    },
    /**
     * Release everything this module holds. Cancelling is limited to the conversations a share
     * still lists: `restricted` also remembers sessions shared earlier in the process lifetime, and
     * cancelling those would interrupt unrelated local generations on unload.
     */
    close(activeSessionIds) {
      const targets = activeSessionIds === undefined ? restricted : new Set(activeSessionIds)
      for (const sessionId of targets) {
        if (!restricted.has(sessionId)) continue
        try { void Promise.resolve(controller.cancel({ sessionId })).catch(() => {}) } catch { /* the session may no longer be live */ }
      }
      for (const dispose of masks.values()) dispose?.()
      masks.clear()
      restricted.clear()
      stopGuard()
    },
  }
}

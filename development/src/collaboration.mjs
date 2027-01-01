import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto'
import { win32 as windowsPath, posix as posixPath } from 'node:path'
import { appendFileSync, statSync } from 'node:fs'
import { join as joinPath } from 'node:path'
import { debugLogCandidates, debugLogPath, logState, noteLogFailure, noteLogWrite } from './log-path.mjs'
import { DEFAULT_PORT, addressForMode, callPeer, callPeerStream, ipv6ScopeReason, isOverlayAddress, isPublicIpv6, isTailAddress, listOverlayInterfaces, listen, normalizeAddress, problem, tailAddress, validPort, windowsIpv6Origins } from './transport.mjs'
import { hostname as osHostname, networkInterfaces } from 'node:os'
import { cutAssistantChunk } from './wire-cut.mjs'
import { MAX_INVITE_TTL_MINUTES, readInvitationSettings } from './invitation-settings.mjs'

const MIN = 60_000
// Older guests only send a visibility flag. Keep their established timeout while the current
// protocol tracks each open page separately below.
const ONLINE_MS = 45_000
// A visible page checks in every few seconds. Its lease is short enough that a dead page stops
// looking present promptly, but long enough to tolerate a couple of delayed checks.
const PAGE_ONLINE_MS = 15_000
// A hidden browser tab throttles its own timers to roughly one request a minute, so it keeps
// looking "present" for longer than a foreground tab would before it is called offline.
const BACKGROUND_MS = 5 * 60_000
const MAX_PRESENCE_PAGES = 32
const PRESENCE_PAGE = /^[A-Za-z0-9_-]{16,80}$/
const PENDING_POLL_MS = 3_000
const MAX_PENDING_PER_ADDRESS = 2
// Keep the guest's shared-conversation list responsive when the host archives a session.
const APPROVED_POLL_MS = 3_000
const MAX_AUTO_PROMPTS_PER_MINUTE = 5
const MAX_PROMPT_IMAGE_BYTES = 32 * 1024 * 1024
const SUBMISSION_TTL_MS = 35 * MIN
// Bounded catch-up for a watch cursor that fell behind the tail window. DSH history pages are
// message-oriented (24 messages per page), so the budget is expressed in pages/entries/bytes.
const REPLAY_PAGE_LIMIT = 12
const REPLAY_ENTRY_LIMIT = 500
const REPLAY_BYTE_LIMIT = 512 * 1024
const NATIVE_HEARTBEAT_MS = 10_000
const PROTOCOL_VERSION = 1
const CAPABILITIES = Object.freeze([
  'files-page', 'file-ops', 'binary-transfer', 'prompt-status', 'stream-delta', 'conversation-stream', 'conversation-head', 'attachments', 'manage-permission', 'hello',
])
const NATIVE_STREAM_CAPABILITY = 'native-conversation-stream'
const NATIVE_QUEUE_CAPABILITY = 'native-conversation-queue'
const NATIVE_RESUME_CAPABILITY = 'native-conversation-resume'
const SHARED_SKILLS_CAPABILITY = 'shared-skills'
const MESSAGE_AUTHORS_CAPABILITY = 'message-authors'
const MAX_AUTHORS = 20_000
const SECRET = /^[A-Za-z0-9_-]{43}$/
// IPv6 invites carry a six-character code instead of a 43-character token. The alphabet drops
// 0/O/1/I so a code read over the phone or copied by hand cannot turn into a different code.
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const CODE6 = /^[2-9A-HJ-NP-Z]{6}$/
const shortCode = () => {
  const bytes = randomBytes(6)
  let code = ''
  for (const byte of bytes) code += CODE_ALPHABET[byte % CODE_ALPHABET.length]
  return code
}
const secret = () => randomBytes(32).toString('base64url')
const hash = value => createHash('sha256').update(value).digest('base64url')
const DENIED_PERMISSIONS = Object.freeze({ edit: false, newConversation: false, changeModel: false, chat: false, reasoning: false, manage: false })
const freshGrantVersions = () => ({ edit: 0, newConversation: 0, changeModel: 0, chat: 0, reasoning: 0, manage: 0 })
const remoteActions = new Set([
  'hello', 'listFiles', 'readFile', 'saveFile', 'createFolder', 'renameEntry', 'deleteEntry',
  'beginUpload', 'uploadChunk', 'uploadStatus', 'finishUpload', 'abortUpload', 'beginDownload', 'downloadChunk',
  'conversations', 'newConversation', 'conversation', 'conversationWatch', 'submitPrompt', 'promptStatus', 'cancelPrompt', 'cancelTurn', 'updateQueue', 'resumeQueue', 'renameSelf',
  'conversationHead', 'conversationStream', 'readAttachment', 'models', 'changeModel', 'skills', 'room', 'debugLog', 'markRead', 'presence',
])
const hostedActions = new Set([...remoteActions])

function normalizePermissions(permissions, writable) {
  return { edit: permissions?.edit === true || (permissions == null && writable === true),
    newConversation: permissions?.newConversation === true, changeModel: permissions?.changeModel === true,
    chat: permissions?.chat === true, reasoning: permissions?.reasoning === true, manage: permissions?.manage === true }
}

function showConversation({ id, title, history, readAt }) {
  return { id, title, ...(history ? { history: true } : {}), ...(typeof readAt === 'number' ? { readAt } : {}) }
}

const authorKey = (conversationId, rpcId) => `${conversationId}\u0000${rpcId}`
const showAuthors = share => [...share.authors.values()].map(({ conversationId, rpcId, senderId, name, messageId }) => ({
  conversationId, rpcId, senderId, name, ...(messageId ? { messageId } : {}),
}))
function checkedAuthors(value, fail) {
  if (!Array.isArray(value) || value.length > MAX_AUTHORS) fail()
  const keys = new Set()
  return value.map(item => {
    if (!item || !validString(item.conversationId, 500) || !validString(item.rpcId, 500)
      || !validString(item.name, 64) || !(item.senderId === 'host' || UUID.test(item.senderId))) fail()
    if (item.messageId !== undefined && !validString(item.messageId, 500)) fail()
    const key = authorKey(item.conversationId, item.rpcId)
    if (keys.has(key)) fail()
    keys.add(key)
    return { conversationId: item.conversationId, rpcId: item.rpcId, senderId: item.senderId, name: item.name,
      ...(item.messageId === undefined ? {} : { messageId: item.messageId }) }
  })
}
function receivedAuthors(value) {
  try { return checkedAuthors(value, () => { throw new Error('invalid authors') }) } catch { throw problem(502, 'Invalid message authors.') }
}

// A cursor belongs to one share and one public conversation, not to the DSH log.
function encodeCursor(share, item, cursor) {
  if (cursor == null) return null
  if (!(Number.isSafeInteger(cursor) && cursor >= 0) && !(typeof cursor === 'string' && cursor.length > 0 && cursor.length <= 128)) {
    throw problem(502, 'Invalid conversation page.')
  }
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', share.cursorKey, nonce)
  cipher.setAAD(Buffer.from(item.id))
  return Buffer.concat([nonce, cipher.update(JSON.stringify(cursor), 'utf8'), cipher.final(), cipher.getAuthTag()]).toString('base64url')
}

function decodeCursor(share, item, token, maxSeq) {
  if (token === undefined || token === null) return undefined
  if (typeof token !== 'string' || token.length > 1100 || !/^[A-Za-z0-9_-]+$/.test(token)) throw problem(400, 'Invalid conversation cursor.')
  try {
    const data = Buffer.from(token, 'base64url')
    if (data.length <= 28 || data.toString('base64url') !== token) throw new Error('Invalid token.')
    const cipher = createDecipheriv('aes-256-gcm', share.cursorKey, data.subarray(0, 12))
    cipher.setAAD(Buffer.from(item.id))
    cipher.setAuthTag(data.subarray(-16))
    const cursor = JSON.parse(Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]).toString('utf8'))
    const limit = maxSeq ?? item.throughSeq ?? Number.MAX_SAFE_INTEGER
    if (typeof cursor === 'number' && (!Number.isSafeInteger(cursor) || cursor < 0 || cursor > limit)) throw new Error('Invalid sequence.')
    if (typeof cursor === 'string' && cursor.length > 0 && cursor.length <= 128) return cursor
    if (typeof cursor === 'number') return cursor
    throw new Error('Invalid cursor.')
  } catch {
    throw problem(400, 'Invalid conversation cursor.')
  }
}

/**
 * The name the host picks for this room ("书房的主机"), shown with a （主机） suffix in the room.
 * Blank falls back to the machine name, so a room always has something to show.
 * @param value - user input, possibly empty.
 * @returns a printable 1–40 character name.
 */
export function hostNameOf(value) {
  const trimmed = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
  if (trimmed) return trimmed.slice(0, 40)
  const machine = (() => { try { return osHostname() } catch { return '' } })()
  return (machine || '主机').slice(0, 40)
}

function text(value, max, field) {
  if (typeof value !== 'string' || value.length > max || !value.trim()) throw problem(400, `Invalid ${field}.`)
  return value.trim()
}

const LEGACY_INVITE = /^dshshare([1-4]):(\d{1,3}(?:\.\d{1,3}){3}):(\d{4,5}):([A-Za-z0-9_-]{43})(?::([a-f0-9]{64}))?$/
const IPV6_INVITE = /^dshshare6:\[([0-9a-fA-F:.]{2,45})\]:(\d{4,5}):([2-9A-HJ-NP-Z]{6})$/

/** The original invite shape, unchanged: Tailscale and overlay addresses only. */
function parseLegacyInvite(text) {
  const parts = LEGACY_INVITE.exec(text)
  if (!parts) throw problem(400, 'Invalid invitation.')
  const [, version, address, portText, token, fingerprint] = parts
  const mode = version === '2' || version === '3' ? 'overlay' : 'tailscale'
  const port = Number(portText)
  const valid = (version === '1' ? !fingerprint : !!fingerprint) && validAddress(mode, address)
  if (!valid || !validPort(port)) throw problem(400, 'Invalid invitation.')
  if (version === '3' || version === '4') return { mode, address, port, token, pin: fingerprint }
  return mode === 'overlay' ? { mode, address, port, token, fingerprint } : { mode, address, port, token }
}

/** IPv6 direct: bracketed address, port, and the six-character code. */
function parseIpv6Invite(text) {
  const parts = IPV6_INVITE.exec(text)
  if (!parts) throw problem(400, 'Invalid invitation: expected dshshare6:[address]:port:code.')
  const [, address, portText, code] = parts
  const port = Number(portText)
  if (!isPublicIpv6(address)) throw problem(400, 'That is not a public IPv6 address (private, link-local and loopback are not reachable).')
  if (!validPort(port)) throw problem(400, 'Port must be between 1024 and 65535.')
  return { mode: 'ipv6', address, port, token: code }
}

/**
 * Read an invitation of any supported generation. The version prefix selects the parser, so an
 * older invitation can never be reinterpreted by a newer rule (or the other way round).
 * @param value - pasted invitation text.
 * @returns the endpoint and pairing token it describes.
 */
export function parseInvite(value) {
  if (typeof value !== 'string' || value.length > 160) throw problem(400, 'Invalid invitation.')
  const text = value.trim()
  const head = /^dshshare(\d{1,2}):/.exec(text)
  if (!head) throw problem(400, 'Unrecognised invitation format. Copy the whole line from the host.')
  switch (Number(head[1])) {
    case 1: case 2: case 3: case 4: return parseLegacyInvite(text)
    case 6: return parseIpv6Invite(text)
    case 5: throw problem(400, 'Relay invitations are not enabled yet.')
    default: throw problem(400, 'This invitation comes from a newer plugin version. Update this machine first.')
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const PIN = /^[a-f0-9]{64}$/

function validAddress(mode, address) {
  return addressForMode(mode, address)
}
function validString(value, max) {
  return typeof value === 'string' && value.length > 0 && value.length <= max && !value.includes('\0')
}
function validEndpoint(value) {
  return validAddress(value?.mode, value?.address) && validPort(value?.port)
}
const MAX_SHARE_ROOTS = 256
const ROOT_ID = /^folder-[A-Za-z0-9_-]{24}$/
function folderKey(value) {
  return process.platform === 'win32' ? value.replaceAll('/', '\\').toLowerCase() : value
}
function rootsFromPaths(paths) {
  const roots = [], ids = new Set()
  for (const path of paths) {
    const id = `folder-${hash(path).slice(0, 24)}`
    if (ids.has(id)) return null
    ids.add(id)
    const raw = (process.platform === 'win32' ? windowsPath : posixPath).basename(path)
    const name = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 240) || 'Folder'
    roots.push({ id, name, path })
  }
  return roots
}
function rootsForWorkspace(workspace, workspaces) {
  if (!workspace || typeof workspace !== 'object') return null
  try {
    if (workspace.path !== undefined || workspace.defaultEnvironmentId === undefined) {
      return typeof workspace.path === 'string' && durablePath(workspace.path) ? rootsFromPaths([workspace.path]) : null
    }
    if (!validString(workspace.defaultEnvironmentId, 500)) return null
    const environment = workspaces.environments?.get?.(workspace.defaultEnvironmentId)
    if (!environment || !Array.isArray(environment.resources) || environment.resources.length < 1 || environment.resources.length > MAX_SHARE_ROOTS) return null
    const paths = [], seen = new Set()
    for (const resource of environment.resources) {
      if (!resource || resource.kind !== 'dir' || !durablePath(resource.path)) return null
      const key = folderKey(resource.path)
      if (seen.has(key)) return null
      seen.add(key); paths.push(resource.path)
    }
    return rootsFromPaths(paths)
  } catch { return null }
}
function sameRoots(left, right) {
  return Array.isArray(left) && Array.isArray(right) && left.length === right.length
    && left.every((root, index) => root.path === right[index].path)
}
function listedFolders(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_SHARE_ROOTS) throw problem(502, 'Invalid workspace folder list.')
  const ids = new Set()
  return value.map(folder => {
    if (!folder || typeof folder !== 'object' || Array.isArray(folder) || typeof folder.id !== 'string' || !ROOT_ID.test(folder.id)
      || ids.has(folder.id) || typeof folder.name !== 'string' || !folder.name.trim() || folder.name.length > 240 || /[\u0000-\u001f\u007f]/.test(folder.name)) {
      throw problem(502, 'Invalid workspace folder list.')
    }
    ids.add(folder.id)
    return { id: folder.id, name: folder.name }
  })
}
/**
 * Whether a path may be persisted as a shared workspace. The rule is the host's own platform:
 * a Windows host stores `C:\\...` paths, a Linux or macOS host stores `/...` paths, and validating
 * one with the other's rules silently drops every room on restart.
 * @param value - candidate absolute path.
 * @param platform - host platform, defaulting to this process.
 */
export function durablePath(value, platform = process.platform) {
  if (!validString(value, 32767)) return false
  if (platform === 'win32') {
    // Accept either separator: a workspace registered with forward slashes is still the same
    // folder, and rejecting it silently dropped the room on the next restart.
    const native = value.replaceAll('/', '\\')
    return /^[a-z]:\\/i.test(native) && windowsPath.normalize(native) === native && windowsPath.parse(native).root !== native
  }
  return posixPath.isAbsolute(value) && posixPath.normalize(value) === value && posixPath.parse(value).root !== value
}
function validateSnapshot(snapshot) {
  const invalid = () => { throw problem(503, 'Saved collaboration state is invalid.') }
  if (snapshot === undefined) return { version: 1, hosted: [], joined: [] }
  if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.hosted) || snapshot.hosted.length > 16 || !Array.isArray(snapshot.joined) || snapshot.joined.length > 16) invalid()
  const hostedIds = new Set(), workspaceIds = new Set(), deviceIds = new Set(), inviteKeys = new Set(), joinedIds = new Set()
  let count = 0
  for (const room of snapshot.hosted) {
    if (!room || !UUID.test(room.id) || hostedIds.has(room.id) || !validString(room.workspaceId, 500) || workspaceIds.has(room.workspaceId) || !validString(room.title, 500) || !durablePath(room.path) || !validEndpoint(room.endpoint) || !SECRET.test(room.cursorKey) || !Array.isArray(room.conversations) || !Array.isArray(room.devices)) invalid()
    if (room.roots !== undefined) {
      if (!Array.isArray(room.roots) || room.roots.length < 1 || room.roots.length > MAX_SHARE_ROOTS || room.roots[0] !== room.path) invalid()
      const savedPaths = new Set()
      for (const path of room.roots) {
        if (!durablePath(path) || savedPaths.has(folderKey(path))) invalid()
        savedPaths.add(folderKey(path))
      }
    }
    if (room.followFolders !== undefined && (typeof room.followFolders !== 'boolean' || room.followFolders && room.roots === undefined)) invalid()
    if (room.resumeOnStart !== undefined && typeof room.resumeOnStart !== 'boolean') invalid()
    if (room.authors !== undefined) checkedAuthors(room.authors, invalid)
    if (room.authorsRevision !== undefined && (!Number.isSafeInteger(room.authorsRevision) || room.authorsRevision < 0
      || (room.authors === undefined && room.authorsRevision !== 0))) invalid()
    hostedIds.add(room.id); workspaceIds.add(room.workspaceId)
    const conversationIds = new Set(), sessionIds = new Set()
    for (const item of room.conversations) {
      if (!item || !validString(item.id, 500) || conversationIds.has(item.id) || !validString(item.sessionId, 500) || sessionIds.has(item.sessionId) || !validString(item.title, 500)) invalid()
      if (item.history === true ? !UUID.test(item.id) || !Number.isSafeInteger(item.throughSeq) || item.throughSeq < -1 : item.history !== undefined || item.throughSeq !== undefined || item.id !== item.sessionId) invalid()
      conversationIds.add(item.id); sessionIds.add(item.sessionId)
    }
    if (room.conversations.filter(item => !item.history).length > 64) invalid()
    if (room.invite !== undefined) {
      if (!room.invite || typeof room.invite !== 'object' || Array.isArray(room.invite) || typeof room.invite.text !== 'string') invalid()
      let parsed
      try { parsed = parseInvite(room.invite.text) } catch { invalid() }
      const key = hash(parsed.token)
      if (room.invite.hash !== key || inviteKeys.has(key) || parsed.mode !== room.endpoint.mode
        || normalizeAddress(parsed.address) !== normalizeAddress(room.endpoint.address) || parsed.port !== room.endpoint.port) invalid()
      const { issuedAt, validFrom, ttlMinutes, useCount } = room.invite
      const policy = [issuedAt, validFrom, ttlMinutes, useCount]
      const supplied = policy.filter(value => value !== undefined).length
      if (supplied !== 0 && (supplied !== policy.length
        || !Number.isSafeInteger(issuedAt) || issuedAt < 0
        || !Number.isSafeInteger(validFrom) || validFrom < issuedAt
        || !Number.isInteger(ttlMinutes) || ttlMinutes < 0 || ttlMinutes > MAX_INVITE_TTL_MINUTES
        || !Number.isSafeInteger(useCount) || useCount < 0)) invalid()
      inviteKeys.add(key)
    }
    for (const device of room.devices) {
      if (++count > 32 || !device || !UUID.test(device.id) || deviceIds.has(device.id) || !validAddress(room.endpoint.mode, device.address) || !validString(device.label, 64) || !SECRET.test(device.proof)) invalid()
      deviceIds.add(device.id)
    }
  }
  for (const item of snapshot.joined) {
    if (!item || !UUID.test(item.id) || joinedIds.has(item.id) || hostedIds.has(item.id) || !UUID.test(item.deviceId) || !validString(item.title, 500) || !validEndpoint(item) || (item.mode === 'ipv6' ? item.localAddress !== undefined && !validAddress(item.mode, item.localAddress) : !validAddress(item.mode, item.localAddress)) || !SECRET.test(item.proof) || (item.mode === 'ipv6' ? item.pin !== undefined : !PIN.test(item.pin))) invalid()
    if (item.selfName !== undefined && !validString(item.selfName, 64)) invalid()
    if (item.authors !== undefined) checkedAuthors(item.authors, invalid)
    if (item.authorsRevision !== undefined && (!Number.isSafeInteger(item.authorsRevision) || item.authorsRevision < 0
      || (item.authors === undefined && item.authorsRevision !== 0))) invalid()
    joinedIds.add(item.id)
  }
  return snapshot
}

export function createCollaboration({ workspaces, files, sessions, network = { tailAddress, listOverlayInterfaces, listen, callPeer, callPeerStream }, now = Date.now, persistence, invitationConfig, subscribeAgentStream, subscribeWorkspaceArchive, subscribeWorkspaceChanges }) {
  const shares = new Map()
  const roomsOpening = new Map()
  const invites = new Map()
  // Short-code guessing is throttled per source address: five misses inside ten minutes pause that
  // address for thirty. It is the only thing standing between a six-character code and the internet.
  const pairFailure = new Map()
  const PAIR_WINDOW_MS = 10 * MIN
  const PAIR_LIMIT = 5
  const PAIR_PAUSE_MS = 30 * MIN
  const pairAttempts = address => {
    const key = typeof address === 'string' ? address : ''
    if (pairFailure.size > 500) pairFailure.clear()
    const record = pairFailure.get(key) ?? { count: 0, since: 0, blockedUntil: 0 }
    if (record.since !== 0 && now() - record.since > PAIR_WINDOW_MS) { record.count = 0; record.since = 0 }
    return {
      get blockedUntil() { return record.blockedUntil },
      miss() {
        if (record.since === 0) record.since = now()
        record.count += 1
        if (record.count >= PAIR_LIMIT) { record.blockedUntil = now() + PAIR_PAUSE_MS; record.count = 0; record.since = 0 }
        pairFailure.set(key, record)
      },
      clear() { pairFailure.delete(key) },
    }
  }
  const devices = new Map()
  const joined = new Map()
  const joinsInProgress = new Set()
  const prompts = new Map()
  // Short-lived prompt receipts: retries with the same request id return the same state instead of
  // creating a second approval or a second DSH prompt.
  const submissions = new Map()
  const submissionKey = (deviceId, id) => `${deviceId}:${id}`
  const submissionFor = (deviceId, id) => submissions.get(submissionKey(deviceId, id))
  function trimSubmissions() {
    if (submissions.size <= 5_000) return
    const completed = [...submissions.entries()]
      .filter(([, record]) => record.status === 'sent')
      .sort((left, right) => left[1].createdAt - right[1].createdAt)
    for (const [key] of completed) {
      if (submissions.size <= 4_000) break
      submissions.delete(key)
    }
  }
  function keepSubmission(deviceId, id, conversationId, status) {
    const key = submissionKey(deviceId, id)
    const record = {
      id, deviceId, conversationId, status, createdAt: now(),
      expiresAt: status === 'sent' ? Number.POSITIVE_INFINITY : now() + SUBMISSION_TTL_MS,
    }
    submissions.set(key, record)
    trimSubmissions()
    return record
  }
  function updateSubmission(prompt, status) {
    if (!prompt) return
    const record = submissions.get(submissionKey(prompt.deviceId, prompt.id))
    if (!record) return
    record.status = status
    // A timed-out request may already have reached DSH. Keep successful receipts so a retry after
    // any delay stays idempotent; only terminal failures expire and become retryable.
    record.expiresAt = status === 'sent' ? Number.POSITIVE_INFINITY : now() + SUBMISSION_TTL_MS
    trimSubmissions()
  }
  // Live assistant text per shared session, so a collaborator sees words appear instead of waiting
  // for the durable message. Snapshots only: the client turns the growing text into frames.
  const liveStreams = new Map()
  const streamWaiters = new Set()
  const lifecycleWaiters = new Set()
  const autoShareJobs = new Set()
  // Counting the raw event tells "nothing streamed" apart from "the host never received frames",
  // which are two very different bugs.
  let streamEvents = 0

  /** Wake every pending watch so a growing attempt reaches the peer without waiting its deadline. */
  function wakeStreams() {
    for (const wake of [...streamWaiters]) wake()
  }

  /** The host archived a session: wake watches so they recheck visibility, and drop live drafts. */
  function noteSessionArchived(sessionId) {
    if (typeof sessionId !== 'string') return
    liveStreams.delete(sessionId)
    prune()
    wakeStreams()
    for (const wake of [...lifecycleWaiters]) wake()
  }

  /**
   * Keep only the text a collaborator is allowed to see: reasoning and tool payloads never leave
   * the host, and only conversations inside a live share are tracked at all.
   */
  function noteAssistantFrame({ agent, frame }) {
    streamEvents++
    const sessionId = agent?.session?.id
    if (typeof sessionId !== 'string' || !sharedSessionIds().includes(sessionId)) return
    if (frame?.type === 'start') {
      liveStreams.set(sessionId, { attemptId: frame.attemptId, turn: frame.turn, step: frame.step,
        startedAfterSeq: frame.startedAfterSeq, text: '', ended: false })
    } else if (frame?.type === 'chunk') {
      const attempt = liveStreams.get(sessionId)
      if (!attempt || attempt.attemptId !== frame.attemptId || attempt.ended) return
      const text = cutAssistantChunk(frame, attempt.text.length)
      if (text === null) return
      attempt.text += text
    } else if (frame?.type === 'end') {
      const attempt = liveStreams.get(sessionId)
      if (attempt && attempt.attemptId === frame.attemptId) attempt.ended = true
    } else {
      return
    }
    wakeStreams()
  }

  const disposeAgentStream = typeof subscribeAgentStream === 'function' ? subscribeAgentStream(noteAssistantFrame) : null
  const disposeWorkspaceArchive = typeof subscribeWorkspaceArchive === 'function'
    ? subscribeWorkspaceArchive(noteSessionArchived) : null
  const disposeWorkspaceChanges = typeof subscribeWorkspaceChanges === 'function'
    ? subscribeWorkspaceChanges(noteWorkspaceChanged) : null
  const disposeUserMessages = typeof sessions.observeUserMessages === 'function'
    ? sessions.observeUserMessages(noteUserMessage) : null

  function streamSnapshot(sessionId) {
    const attempt = liveStreams.get(sessionId)
    if (!attempt || attempt.ended || attempt.text === '') return null
    return { attemptId: attempt.attemptId, turn: attempt.turn, step: attempt.step,
      startedAfterSeq: attempt.startedAfterSeq, text: attempt.text }
  }

  /** New clients ask for just the unseen suffix; older clients keep receiving the whole snapshot. */
  function streamForClient(stream, input) {
    if (input.streamDelta !== true) return stream
    const offset = input.streamAttempt === stream.attemptId
      && Number.isSafeInteger(input.streamLength) && input.streamLength >= 0 && input.streamLength <= stream.text.length
      ? input.streamLength : 0
    const { text, ...rest } = stream
    return { ...rest, offset, delta: text.slice(offset) }
  }

  const PROMPT_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
  function normalizePromptMode(value) {
    if (value === undefined || value === null || value === 'queue') return 'queue'
    if (value === 'steer') return 'steer'
    throw problem(400, 'Invalid prompt mode.')
  }
  function normalizePromptImages(value) {
    if (value === undefined || value === null) return []
    if (!Array.isArray(value) || value.length > 4) throw problem(400, 'Invalid prompt images.')
    let decoded = 0
    const images = []
    for (const item of value) {
      if (!item || typeof item !== 'object' || !PROMPT_IMAGE_TYPES.has(item.mediaType)
          || typeof item.data !== 'string' || item.data.length === 0
          || item.data.length % 4 !== 0
          || !/^[A-Za-z0-9+/]+={0,2}$/.test(item.data)) {
        throw problem(400, 'Invalid prompt image.')
      }
      const bytes = item.data.length / 4 * 3 - (item.data.endsWith('==') ? 2 : item.data.endsWith('=') ? 1 : 0)
      decoded += bytes
      if (decoded > MAX_PROMPT_IMAGE_BYTES) throw problem(413, 'Prompt images are too large.')
      const image = { type: 'image', mediaType: item.mediaType, data: item.data }
      if (typeof item.name === 'string' && item.name.trim()) image.name = item.name.trim().slice(0, 120)
      images.push(image)
    }
    return images
  }
  function normalizeAttachmentRef(value) {
    if (!value || typeof value !== 'object' || typeof value.attachmentId !== 'string'
        || value.attachmentId.length === 0 || value.attachmentId.length > 512) {
      throw problem(400, 'Invalid attachment reference.')
    }
    const ref = { attachmentId: value.attachmentId }
    if (typeof value.mediaType === 'string' && value.mediaType.length <= 120) ref.mediaType = value.mediaType
    for (const key of ['width', 'height', 'bytes']) {
      if (typeof value[key] === 'number' && Number.isFinite(value[key]) && value[key] > 0) ref[key] = value[key]
    }
    if (Array.isArray(value.mediaIds)) {
      const ids = value.mediaIds.filter(item => typeof item === 'number' && Number.isFinite(item)).slice(0, 50)
      if (ids.length > 0) ref.mediaIds = ids
    }
    return ref
  }
  function promptText(value, hasImages) {
    if (hasImages) {
      if (value === undefined || value === null) return ''
      if (typeof value !== 'string' || value.length > 6000) throw problem(400, 'Invalid prompt.')
      return value.trim()
    }
    return text(value, 6000, 'prompt')
  }
  function normalizeGuestSkill(value) {
    if (value === undefined || value === null) return null
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || typeof value.name !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,127}$/.test(value.name)
      || typeof value.content !== 'string' || value.content.length > 64_000) {
      throw problem(400, 'Invalid skill instructions.')
    }
    return { name: value.name, content: value.content }
  }
  function bumpAuthors(share) {
    share.authorsRevision = (share.authorsRevision ?? 0) + 1
  }
  function renameAuthorEntries(share, senderId, name) {
    let changed = false
    for (const entry of share.authors.values()) {
      if (entry.senderId !== senderId || entry.name === name) continue
      entry.name = name
      changed = true
    }
    if (changed) bumpAuthors(share)
    return changed
  }
  function reserveAuthor(share, conversation, id, senderId) {
    const key = authorKey(conversation.id, id)
    const existing = share.authors.get(key)
    if (existing) {
      if (existing.senderId !== senderId) throw problem(409, 'This message id is already in use.')
      return { share, key, entry: existing, created: false }
    }
    if (share.authors.size >= MAX_AUTHORS) throw problem(429, 'This room has reached its message attribution limit.')
    const sender = senderId === 'host' ? { name: share.hostName ?? hostNameOf('') } : devices.get(senderId)
    if (!sender || (senderId !== 'host' && (sender.shareId !== share.id || sender.state !== 'approved'))) throw problem(403, 'Device approval required.')
    const entry = { conversationId: conversation.id, rpcId: id, senderId, name: sender.name ?? sender.label, confirmed: false }
    share.authors.set(key, entry)
    bumpAuthors(share)
    return { share, key, entry, created: true }
  }
  function releaseAuthor(reservation) {
    if (!reservation?.created || reservation.entry.confirmed || reservation.share.authors.get(reservation.key) !== reservation.entry) return false
    reservation.share.authors.delete(reservation.key)
    bumpAuthors(reservation.share)
    return true
  }
  function noteUserMessage({ sessionId, rpcId, messageId }) {
    const hasMessageId = typeof messageId === 'string' && messageId.length > 0 && messageId.length <= 500
    for (const share of shares.values()) {
      const conversation = [...share.conversations.values()].find(item => item.sessionId === sessionId)
      if (!conversation) continue
      const key = authorKey(conversation.id, rpcId)
      const existing = share.authors.get(key)
      if (existing) {
        existing.confirmed = true
        if (hasMessageId && existing.messageId !== messageId) {
          existing.messageId = messageId
          bumpAuthors(share)
          wakeStreams()
          void persist().catch(() => {})
        }
        continue
      }
      if (share.authors.size >= MAX_AUTHORS) continue
      share.authors.set(key, { conversationId: conversation.id, rpcId, senderId: 'host', name: share.hostName ?? hostNameOf(''), confirmed: true, ...(hasMessageId ? { messageId } : {}) })
      bumpAuthors(share)
      wakeStreams()
      void persist().catch(() => {})
    }
  }
  async function deliverPrompt(conversation, message, id, guard, options = {}) {
    const images = Array.isArray(options.images) ? options.images : []
    const mode = options.mode === 'steer' ? 'steer' : 'queue'
    const guestSkill = normalizeGuestSkill(options.guestSkill)
    let delivered = message
    const sendPrompt = async (text, extraMode = mode) => {
      guard()
      let reservation
      if (options.share && typeof options.senderId === 'string') {
        reservation = reserveAuthor(options.share, conversation, id, options.senderId)
        if (reservation.created) {
          try { await persist() } catch (error) { releaseAuthor(reservation); throw error }
        }
      }
      try {
        const outcome = await sessions.prompt(conversation.sessionId, text, id, guard, { mode: extraMode, images })
        if (outcome?.accepted !== true && releaseAuthor(reservation)) await persist().catch(() => {})
        return outcome
      } catch (error) {
        if (releaseAuthor(reservation)) await persist().catch(() => {})
        throw error
      }
    }
    if (guestSkill) {
      const token = typeof message === 'string' ? message.match(/^\/([a-z0-9][a-z0-9_-]{0,127})(?=\s|$)/u) : null
      if (!token || token[1] !== guestSkill.name) throw problem(400, 'The skill invocation does not match its instructions.')
      const request = message.slice(token[0].length).trimStart()
      delivered = [
        `<skill_content name="${guestSkill.name}">`,
        '<skill_resources>',
        '<skill_resource kind="guest">Instructions from the collaborator’s own local skill library.</skill_resource>',
        '</skill_resources>',
        '',
        '<skill_instructions>',
        guestSkill.content,
        '</skill_instructions>',
        '</skill_content>',
        request ? `\n${request}` : '',
      ].join('\n')
    }
    if (!guestSkill && typeof message === 'string' && /(?:^|\s)\/[\w-]+(?=\s|$)/u.test(message)
      && typeof options.cwd === 'string' && sessions.skillSupported === true) {
      guard()
      const access = await sessions.sharedSkills(options.cwd)
      if (sessions.skillInvocation(message, access) !== null) {
        // Let DSH expand and load its own approved skill from the raw slash invocation.
        return sendPrompt(message)
      }
    }
    if (!guestSkill && images.length === 0 && message.startsWith('/') && !message.includes('\n') && typeof sessions.command === 'function') {
      const outcome = await sessions.command(conversation.sessionId, message, guard)
      if (outcome?.handled === true) return { accepted: true, command: true }
    }
    return sendPrompt(delivered)
  }

  let localProbe
  let listener
  let starting
  let refreshing
  let presenceTimer
  let disposed = false
  let adapterProbe
  let persistTail = Promise.resolve()
  let persistenceFault = false
  let pendingWrites = 0
  let stopping = false
  const shareOperations = new Map()
  const connectionInfo = () => listener ? { address: listener.address, port: listener.port, mode: listener.mode } : null

  function serializeShare(id, operation) {
    const previous = shareOperations.get(id) ?? Promise.resolve()
    const current = previous.catch(() => {}).then(operation)
    shareOperations.set(id, current)
    return current.finally(() => {
      if (shareOperations.get(id) === current) shareOperations.delete(id)
    })
  }

  function noteWorkspaceChanged(change) {
    if (disposed || stopping || typeof change?.workspaceId !== 'string' || !Array.isArray(change.sessionIds)) return
    const ids = [...new Set(change.sessionIds.filter(id => typeof id === 'string' && id.length > 0 && id.length <= 500))]
    if (ids.length === 0) return
    for (const share of shares.values()) {
      if (share.workspaceId !== change.workspaceId || !(share.observedSessions instanceof Set)) continue
      const added = ids.filter(id => !share.observedSessions.has(id))
      for (const id of ids) share.observedSessions.add(id)
      if (share.paused || added.length === 0) continue
      const job = serializeShare(share.id, () => addCreatedConversations(share, added)).catch(error => {
        appendDebugLines('[native-share] ', [`${share.id} automatic sharing failed: ${String(error?.message ?? error).slice(0, 300)}`])
      })
      autoShareJobs.add(job)
      job.finally(() => { autoShareJobs.delete(job) })
    }
  }

  async function addCreatedConversations(share, candidates) {
    if (disposed || stopping || shares.get(share.id) !== share || share.paused || typeof sessions.describe !== 'function') return
    const workspace = workspaces.get(share.workspaceId)
    if (!workspace || !syncShareWorkspace(share, workspace)) return
    const present = new Set([...share.conversations.values()].map(item => item.sessionId))
    const capacity = 64 - share.liveCount - share.creating
    if (capacity <= 0) return
    const wanted = candidates.filter(id => workspace.sessionIds.includes(id) && !isArchivedSession(id) && !present.has(id)).slice(0, capacity)
    if (wanted.length === 0) return
    let described
    try {
      described = await sessions.describe(wanted)
    } catch (error) {
      appendDebugLines('[native-share] ', [`Could not read new conversation titles: ${String(error?.message ?? error).slice(0, 300)}`])
      return
    }
    if (disposed || stopping || shares.get(share.id) !== share || share.paused) return
    const current = workspaces.get(share.workspaceId)
    if (!current || !syncShareWorkspace(share, current)) return
    const latest = new Set([...share.conversations.values()].map(item => item.sessionId))
    const additions = []
    for (const entry of Array.isArray(described) ? described : []) {
      if (!wanted.includes(entry?.id) || latest.has(entry.id) || !current.sessionIds.includes(entry.id) || isArchivedSession(entry.id)) continue
      let title
      try { title = text(entry.title, 500, 'conversation title') } catch { continue }
      if (share.liveCount + share.creating + additions.length >= 64) break
      additions.push({ id: entry.id, sessionId: entry.id, title })
      latest.add(entry.id)
    }
    let added = 0
    for (const item of additions) {
      try {
        sessions.restore?.(item.id)
      } catch (error) {
        appendDebugLines('[native-share] ', [`Could not restrict ${item.id}: ${String(error?.message ?? error).slice(0, 300)}`])
        continue
      }
      share.conversations.set(item.id, item)
      share.liveCount++
      added++
    }
    if (added > 0) await persist()
  }

  function invitationText(active, token) {
    if (active.mode === 'ipv6') return `dshshare6:[${active.address}]:${active.port}:${token}`
    const endpoint = `${active.address}:${active.port}:${token}`
    return active.pin ? `dshshare${active.mode === 'overlay' ? 3 : 4}:${endpoint}:${active.pin}`
      : active.mode === 'overlay' ? `dshshare2:${endpoint}:${active.fingerprint}` : `dshshare1:${endpoint}`
  }

  const invitationSettings = () => readInvitationSettings(typeof invitationConfig === 'function' ? invitationConfig() : invitationConfig)
  const invitationExpiresAt = invite => invite.ttlMinutes > 0 ? invite.validFrom + invite.ttlMinutes * MIN : null
  // A changed TTL applies to links already handed out. Their countdown starts when the settings
  // take effect, not at their much older issue time. Saving unrelated fields changes nothing.
  function syncInvitationPolicies() {
    const desired = invitationSettings()
    let changed = false
    for (const share of shares.values()) {
      if (!share.invite || share.invite.ttlMinutes === desired.inviteTtlMinutes) continue
      share.invite.ttlMinutes = desired.inviteTtlMinutes
      share.invite.validFrom = now()
      changed = true
    }
    return changed
  }

  function clearInvitation(share) {
    for (const [key, record] of invites) if (record.shareId === share.id) invites.delete(key)
    if (invitationSettings().clearPendingOnRotateOrDisable) {
      for (const [id, device] of devices) if (device.shareId === share.id && device.state === 'pending') devices.delete(id)
    }
    delete share.invite
  }

  function issueInvitation(share, active, token) {
    clearInvitation(share)
    const key = hash(token)
    const text = invitationText(active, token)
    const time = now()
    share.invite = { text, hash: key, issuedAt: time, validFrom: time, ttlMinutes: invitationSettings().inviteTtlMinutes, useCount: 0 }
    invites.set(key, { shareId: share.id })
    return text
  }

  function durableSnapshot() {
    return { version: 1, hosted: [...shares.values()].map(share => ({
      id: share.id, workspaceId: share.workspaceId, title: share.title, hostName: share.hostName ?? hostNameOf(''), path: share.path, roots: share.roots.map(root => root.path), ...(share.followFolders ? { followFolders: true } : {}),
      endpoint: { ...share.endpoint }, cursorKey: share.cursorKey.toString('base64url'),
      resumeOnStart: share.resumeOnStart === true,
      ...(share.invite ? { invite: { ...share.invite } } : {}),
      conversations: [...share.conversations.values()].map(item => ({ ...item })),
      ...(share.authors.size || share.authorsRevision ? { authors: showAuthors(share), authorsRevision: share.authorsRevision ?? 0 } : {}),
      devices: [...devices.values()].filter(device => device.shareId === share.id && device.state === 'approved')
        .map(({ id, address, label, proof }) => ({ id, address, label, proof })),
    })), joined: [...joined.values()].filter(item => item.approvedOnce === true && (item.mode === 'ipv6' || item.pin) && !['revoked', 'rejected'].includes(item.state))
      .map(({ id, deviceId, title, mode, address, port, localAddress, proof, pin, selfName, authors, authorsRevision }) => ({ id, deviceId, title, mode, address, port, localAddress, proof, pin,
        ...(selfName ? { selfName } : {}), ...(Array.isArray(authors) ? { authors, authorsRevision: authorsRevision ?? 0 } : {}) })) }
  }

  function storageGuard() {
    if (persistenceFault) throw problem(503, 'Saving collaboration state failed. Restart and verify saved rooms before sharing again.')
  }
  function persist() {
    if (!persistence) return Promise.resolve()
    storageGuard()
    const snapshot = durableSnapshot()
    pendingWrites++
    const job = persistTail.then(async () => {
      storageGuard()
          await persistence.save(validateSnapshot(snapshot))
    }).catch(error => {
      persistenceFault = true
      const closing = listener
      listener = undefined
      for (const share of shares.values()) pauseRoom(share)
      for (const item of joined.values()) Object.assign(item, { state: 'offline', permissions: DENIED_PERMISSIONS, error: 'Saving collaboration state failed.' })
      syncPresenceTimer()
      void Promise.resolve(closing?.close()).catch(() => {})
      throw problem(503, 'Saving collaboration state failed. Restart and verify saved rooms before sharing again.')
    }).finally(() => { pendingWrites-- })
    persistTail = job.catch(() => {})
    return job
  }

  function resetDevice(device) {
    Object.assign(device, { permissions: { ...DENIED_PERMISSIONS }, autoApprove: false, autoPromptTimes: [], lastSeen: -Infinity })
    device.pagePresence?.clear()
    for (const permission of Object.keys(DENIED_PERMISSIONS)) device.grantVersions[permission]++
    device.autoApprovalVersion++
    device.revision++
  }
  const loadReady = persistence ? Promise.resolve().then(async () => {
    const snapshot = validateSnapshot(await persistence.load())
    for (const record of snapshot.hosted) {
      const conversations = new Map(record.conversations.map(({ id, sessionId, title, history, throughSeq }) => [id, { id, sessionId, title, ...(history ? { history: true, throughSeq } : {}) }]))
      const share = { id: record.id, workspaceId: record.workspaceId, title: record.title,
        hostName: typeof record.hostName === 'string' ? hostNameOf(record.hostName) : hostNameOf(''), path: record.path,
        roots: rootsFromPaths(record.roots ?? [record.path]),
        followFolders: record.followFolders === true,
        resumeOnStart: record.resumeOnStart === true,
        authors: new Map((record.authors ?? []).map(entry => [authorKey(entry.conversationId, entry.rpcId), { ...entry }])), authorsRevision: record.authorsRevision ?? 0,
        endpoint: { mode: record.endpoint.mode, address: record.endpoint.address, port: record.endpoint.port }, paused: true, generation: 0, conversations, cursorKey: Buffer.from(record.cursorKey, 'base64url'),
        liveCount: record.conversations.filter(item => !item.history).length, creating: 0, created: new Set(), observedSessions: null }
      shares.set(share.id, share)
      if (record.invite) {
        share.invite = { ...record.invite }
        if (share.invite.issuedAt === undefined) Object.assign(share.invite, { issuedAt: now(), validFrom: now(), ttlMinutes: 0, useCount: 0 })
        invites.set(record.invite.hash, { shareId: share.id })
      }
      for (const { id, address, label, proof } of record.devices) {
        devices.set(id, { id, address, label, proof, shareId: share.id, state: 'approved', permissions: { ...DENIED_PERMISSIONS },
          grantVersions: freshGrantVersions(), autoApprove: false, autoApprovalVersion: 0, autoPromptTimes: [],
          revision: randomBytes(6).readUIntBE(0, 6), lastSeen: -Infinity })
      }
    }
    for (const { id, deviceId, title, mode, address, port, localAddress, proof, pin, selfName, authors, authorsRevision } of snapshot.joined) joined.set(id, {
      id, deviceId, title, mode, address, port, localAddress, proof, pin, approvedOnce: true, state: 'offline', permissions: DENIED_PERMISSIONS, statusRevision: -1, nextStatusAt: 0, reconnecting: true,
      ...(selfName ? { selfName } : {}), ...(authors ? { authors: authors.map(entry => ({ ...entry })), authorsRevision: authorsRevision ?? 0 } : {}),
    })
    // One-time, read-only lookup for attribution saved before DSH's durable message id was known.
    // If passive history is unavailable, the original submit receipt remains as a safe fallback.
    const missingMessageIds = new Map()
    for (const share of shares.values()) for (const entry of share.authors.values()) {
      if (entry.messageId) continue
      const conversation = share.conversations.get(entry.conversationId)
      if (!conversation) continue
      const ids = missingMessageIds.get(conversation.sessionId) ?? new Set()
      ids.add(entry.rpcId)
      missingMessageIds.set(conversation.sessionId, ids)
    }
    let migratedAuthors = false
    if (typeof sessions.messageIds === 'function') for (const [sessionId, rpcIds] of missingMessageIds) {
      let found
      try { found = await sessions.messageIds(sessionId, [...rpcIds]) } catch { continue }
      if (!(found instanceof Map)) continue
      for (const share of shares.values()) for (const entry of share.authors.values()) {
        const conversation = share.conversations.get(entry.conversationId)
        if (entry.messageId || !conversation || conversation.sessionId !== sessionId) continue
        const messageId = found.get(entry.rpcId)
        if (!validString(messageId, 500)) continue
        if ([...share.authors.values()].some(other => other !== entry && other.conversationId === entry.conversationId && other.messageId === messageId)) continue
        entry.messageId = messageId
        bumpAuthors(share)
        migratedAuthors = true
      }
    }
    if (migratedAuthors) await persist()
    syncPresenceTimer()
  }).catch(() => { persistenceFault = true; shares.clear(); devices.clear(); joined.clear(); throw problem(503, 'Saved collaboration state could not be restored.') }) : Promise.resolve()
  const ready = loadReady.then(() => autoRestoreRooms())
  // A caller may choose to handle a failed load through the management API.
  void ready.catch(() => {})

  async function availableAdapters(fresh = false) {
    if (fresh || !adapterProbe || now() - adapterProbe.since >= 5000) {
      adapterProbe = { since: now(), result: network.listOverlayInterfaces() }
    }
    return adapterProbe.result
  }

  const localAddress = async (mode, address) => {
    if (mode === 'ipv6') {
      // Guests pass nothing and let the OS choose; a host must name an address this machine owns.
      if (address === undefined) return undefined
      const assigned = Object.values(networkInterfaces()).flat()
        .some(item => item && !item.internal && item.family === 'IPv6' && normalizeAddress(item.address) === normalizeAddress(address))
      if (!isPublicIpv6(address) || !assigned) throw problem(400, 'Choose a public IPv6 address of this computer.')
      return address
    }
    if (mode === 'overlay') {
      if (!isOverlayAddress(address) || !(await availableAdapters()).some(item => item.address === address)) {
        throw problem(400, 'Select an IPv4 address on an active virtual network adapter.')
      }
      return address
    }
    if (!localProbe || now() - localProbe.since >= 5000) localProbe = { since: now(), result: network.tailAddress() }
    return localProbe.result
  }
  function syncShareWorkspace(share, workspace) {
    const roots = rootsForWorkspace(workspace, workspaces)
    if (!roots) return false
    if (!share.followFolders) {
      // Old saves predate multi-folder sharing. Keep the original single-folder boundary;
      // adopting newly available folders on upgrade would widen what those guests can read.
      if (!Array.isArray(share.roots) || share.roots.length !== 1 || share.roots[0].path !== share.path) return false
      if (workspace.path !== undefined) return share.path === workspace.path
      return roots.some(root => root.path === share.path)
    }
    // DSH 0.4 can reorder or replace folders while a workspace keeps its id. Room identity and
    // grants stay with the workspace; each file request names one of its current opaque roots.
    share.roots = roots
    share.path = roots[0].path
    return true
  }
  const liveShare = (id, allowPaused = false) => {
    const share = shares.get(id)
    if (share?.paused && !allowPaused) throw problem(503, 'Workspace sharing is paused.')
    const workspace = share && workspaces.get(share.workspaceId)
    if (!workspace || !syncShareWorkspace(share, workspace)) throw problem(404, 'Workspace sharing ended.')
    return { share, workspace }
  }
  const isArchivedSession = sessionId => {
    const archived = workspaces.archivedSessionIds
    return Array.isArray(archived) ? archived.includes(sessionId) : archived?.has?.(sessionId) === true
  }
  const showHosted = share => {
    const policy = invitationSettings()
    const expiresAt = share.invite ? invitationExpiresAt(share.invite) : null
    return { id: share.id, title: share.title, hostName: share.hostName ?? hostNameOf(''), sessionIds: [...share.conversations.values()].filter(item => !isArchivedSession(item.sessionId)).map(item => item.sessionId), folders: share.roots.map(({ id, name }) => ({ id, name })), ...(persistence ? { workspaceId: share.workspaceId, paused: share.paused, ...share.endpoint,
      ...(share.paused && share.autoReconnectError ? { autoReconnectError: share.autoReconnectError } : {}) } : {}),
      ...(share.authors.size || share.authorsRevision ? { authors: showAuthors(share), authorsRevision: share.authorsRevision ?? 0 } : {}),
      // A link keeps its value until the host revokes or replaces it, or its configured lifetime ends.
      ...(share.invite ? { invite: share.invite.text, invitePolicy: { expiresAt, expired: expiresAt !== null && expiresAt <= now(), singleUse: policy.singleUseInvite, used: share.invite.useCount > 0, pendingLimit: policy.pendingLimit } } : {}) }
  }
  // Presence is deliberately ephemeral: ordinary requests and status polls never extend it.
  // Current guests register one lease per open page; older guests keep a single visibility lease.
  function presenceOf(device, time = now()) {
    if (device.pagePresence instanceof Map) {
      let online = false
      let visible = false
      for (const page of device.pagePresence.values()) {
        if (time - page.lastSeen >= (page.visible ? PAGE_ONLINE_MS : BACKGROUND_MS)) continue
        online = true
        if (page.visible) { visible = true; break }
      }
      return { online, visible: online ? visible : device.visible !== false }
    }
    const visible = device.visible !== false
    return { online: time - device.lastSeen < (visible ? ONLINE_MS : BACKGROUND_MS), visible }
  }
  const showDevice = device => {
    const { id, shareId, label, address, permissions, state, autoApprove } = device
    const presence = presenceOf(device)
    return { id, shareId, label, address,
      // A hidden browser page stays connected in the background, without claiming to be active.
      visible: presence.visible,
      writable: permissions.edit, permissions: { ...permissions }, autoApprove: autoApprove === true,
      status: state, online: state === 'approved' && presence.online }
  }
  const showJoined = ({ id, title, hostName, selfName, permissions, state, catalogRevision, folders, authors, authorsRevision, mode, address, port, localAddress, error, identityMismatch, pin }) => ({ id, title, hostName, writable: permissions.edit, permissions: { ...permissions }, state,
    ...(selfName ? { selfName } : {}), ...(Array.isArray(authors) ? { authors: authors.map(entry => ({ ...entry })), authorsRevision: authorsRevision ?? 0 } : {}),
    ...(state === 'approved' && Array.isArray(folders) && folders.length ? { folders: folders.map(({ id, name }) => ({ id, name })) } : {}),
    ...(persistence ? { mode, address, port, localAddress, canUpdateEndpoint: !!pin, ...(error ? { error } : {}), ...(identityMismatch ? { identityMismatch: true } : {}) } : {}),
    ...(state === 'approved' && catalogRevision ? { catalogRevision } : {}) })

  function visibleConversations(share, workspace) {
    // The workspace view is whatever the registry held when the caller asked, and it lags a brand
    // new session by one turn: a collaborator's own conversation was filtered out the moment the
    // panel re-listed the room, which read as "my conversation disappeared".
    const members = new Set(workspace.sessionIds)
    const created = share.created ?? new Set()
    return [...share.conversations.values()].filter(item => (members.has(item.sessionId) || created.has(item.sessionId)) && !isArchivedSession(item.sessionId))
  }

  function conversationRevision(share, workspace) {
    return hash(JSON.stringify(visibleConversations(share, workspace).map(item => item.id)))
  }

  function deviceGuard(device, share) {
    const listenerAtAdmission = listener
    const grantVersions = { ...device.grantVersions }
    const generation = share.generation
    return permission => {
      storageGuard()
      if (share.paused || share.generation !== generation) throw problem(503, 'Workspace sharing is paused.')
      if (listener !== listenerAtAdmission || !listener || devices.get(device.id) !== device || device.state !== 'approved') {
        throw problem(403, 'Device approval required.')
      }
      if (permission && (!device.permissions[permission] || device.grantVersions[permission] !== grantVersions[permission])) {
        throw problem(403, permission === 'edit' ? 'This workspace is read-only for your device.' : 'Device permission required.')
      }
      if (liveShare(device.shareId).share !== share) throw problem(404, 'Workspace sharing ended.')
    }
  }

  function conversationGuard(guard, share, item, permission) {
    guard(permission)
    if (conversationOf(share, liveShare(share.id).workspace, item.id) !== item) throw problem(404, 'Conversation is outside this share.')
  }
  const prune = () => {
    const time = now()
    for (const [id, item] of devices) if (item.state !== 'approved' && item.expires <= time) devices.delete(id)
    for (const [id, item] of prompts) {
      const conversation = shares.get(item.shareId)?.conversations.get(item.conversationId)
      const expired = item.expires <= time
      if (!expired && !(conversation && isArchivedSession(conversation.sessionId))) continue
      prompts.delete(id)
      updateSubmission(item, expired ? 'expired' : 'cancelled')
    }
    for (const [key, item] of submissions) if (item.status !== 'sent' && item.expiresAt <= time) submissions.delete(key)
  }

  function unshare(id) {
    const share = shares.get(id)
    if (!share || !shares.delete(id)) throw problem(404, 'Share not found.')
    for (const [key, record] of invites) if (record.shareId === id) invites.delete(key)
    for (const [key, record] of devices) if (record.shareId === id) devices.delete(key)
    for (const [key, record] of prompts) if (record.shareId === id) prompts.delete(key)
    // Sharing disabled tools in those conversations; once no share lists them any more they go
    // back to normal, instead of staying silently restricted until the host restarts.
    const stillShared = new Set()
    for (const item of shares.values()) for (const conversation of item.conversations.values()) stillShared.add(conversation.sessionId)
    for (const conversation of share.conversations.values()) {
      if (!stillShared.has(conversation.sessionId)) sessions.release?.(conversation.sessionId)
    }
    return null
  }

  function removeDevice(device) {
    devices.delete(device.id)
    for (const [id, prompt] of prompts) if (prompt.deviceId === device.id) {
      prompts.delete(id)
      updateSubmission(prompt, 'cancelled')
    }
    for (const record of submissions.values()) {
      if (record.deviceId === device.id && ['queued', 'sending'].includes(record.status)) record.status = 'cancelled'
    }
    return null
  }

  async function dispatchWorkspace({ share, workspace }, input, guard, device) {
    const fileRoot = () => {
      if (input.rootId === undefined) return share.roots[0].path
      if (typeof input.rootId !== 'string' || !ROOT_ID.test(input.rootId)) throw problem(404, 'Workspace folder not found.')
      const root = share.roots.find(item => item.id === input.rootId)
      if (!root) throw problem(404, 'Workspace folder not found.')
      return root.path
    }
    switch (input.action) {
      case 'hello':
        return { protocol: PROTOCOL_VERSION, capabilities: [...CAPABILITIES,
          ...(sessions.nativeFollow === true ? [NATIVE_STREAM_CAPABILITY] : []),
          ...(sessions.nativeFollow === true && sessions.nativeQueue === true ? [NATIVE_QUEUE_CAPABILITY] : []),
          ...(sessions.nativeFollow === true && sessions.nativeResumeQueue === true ? [NATIVE_RESUME_CAPABILITY] : []),
          ...(sessions.skillSupported === true ? [SHARED_SKILLS_CAPABILITY] : []),
          MESSAGE_AUTHORS_CAPABILITY] }
      case 'debugLog':
        appendDebugLines(`[${device?.label ?? 'device'}] `, input.lines)
        return { ok: true }
      case 'renameSelf': {
        guard()
        if (!device || device.shareId !== share.id || device.state !== 'approved') throw problem(403, 'Device approval required.')
        const name = text(input.name, 64, 'Display name')
        if (device.label !== name) {
          device.label = name
          renameAuthorEntries(share, device.id, name)
          await persist()
          wakeStreams()
        }
        return { name, senderId: device.id, authorsRevision: share.authorsRevision ?? 0 }
      }
      case 'markRead': {
        // Last-write-wins watermark: the host keeps one read time per conversation and its client
        // clears the matching unread dot. Nothing here is content.
        const item = conversationOf(share, workspace, input.conversationId)
        const at = now()
        item.readAt = Math.max(typeof item.readAt === 'number' ? item.readAt : 0, at)
        return { conversationId: item.id, readAt: item.readAt }
      }
      case 'presence': {
        if (device.pagePresence === undefined && input.clientId === undefined) {
          // Compatibility with a guest that predates per-page presence.
          device.lastSeen = now()
          device.visible = input.visible !== false
          return { visible: device.visible }
        }
        if (typeof input.clientId !== 'string' || !PRESENCE_PAGE.test(input.clientId)
          || typeof input.visible !== 'boolean' || (input.leave !== undefined && typeof input.leave !== 'boolean')) {
          throw problem(400, 'A valid page identifier and visibility are required.')
        }
        const time = now()
        if (!(device.pagePresence instanceof Map)) device.pagePresence = new Map()
        const pages = device.pagePresence
        if (input.leave === true) pages.delete(input.clientId)
        else {
          if (!pages.has(input.clientId) && pages.size >= MAX_PRESENCE_PAGES) {
            let oldest
            for (const entry of pages) if (!oldest || entry[1].lastSeen < oldest[1].lastSeen) oldest = entry
            pages.delete(oldest[0])
          }
          pages.set(input.clientId, { visible: input.visible, lastSeen: time })
        }
        const presence = presenceOf(device, time)
        device.visible = presence.online ? presence.visible : false
        return { visible: device.visible }
      }
      case 'room': {
        const time = now()
        const members = [...devices.values()].filter(item => item.shareId === share.id && item.state === 'approved')
          .map(device => ({ label: device.label, ...presenceOf(device, time) }))
        const revision = hash(JSON.stringify(members))
        return input.revision === revision ? { revision, unchanged: true } : { revision, members }
      }
      case 'listFiles': {
        const data = await files.listFiles(fileRoot(), input.path, { limit: input.limit, cursor: input.cursor })
        guard()
        return data
      }
      case 'readFile': {
        const data = await files.readFile(fileRoot(), input.path)
        guard()
        return data
      }
      case 'saveFile': {
        guard('edit')
        const result = await files.saveFile(fileRoot(), input.path, input.text, input.revision, () => { guard('edit') })
        guard('edit')
        return result
      }
      case 'createFolder': {
        guard('edit')
        const result = await files.createFolder(fileRoot(), input.path, () => { guard('edit') })
        guard('edit')
        return result
      }
      case 'renameEntry': {
        guard('manage')
        const result = await files.renameEntry(fileRoot(), input.from, input.to, () => { guard('manage') })
        guard('manage')
        return result
      }
      case 'deleteEntry': {
        guard('manage')
        const result = await files.deleteEntry(fileRoot(), input.path, () => { guard('manage') })
        guard('manage')
        return result
      }
      case 'beginUpload': {
        guard('edit')
        const result = await files.beginUpload(fileRoot(), input.path,
          { size: input.size, sha256: input.sha256, revision: input.revision ?? null },
          () => { guard('edit') }, device?.id ?? 'host')
        guard('edit')
        return result
      }
      case 'uploadChunk': {
        guard('edit')
        const result = await files.uploadChunk(fileRoot(), input.uploadId,
          { offset: input.offset, data: input.data }, () => { guard('edit') }, device?.id ?? 'host')
        guard('edit')
        return result
      }
      case 'uploadStatus': {
        guard()
        const result = await files.uploadStatus(fileRoot(), input.uploadId, device?.id ?? 'host')
        guard()
        return result
      }
      case 'finishUpload': {
        guard('edit')
        const result = await files.finishUpload(fileRoot(), input.uploadId, () => { guard('edit') }, device?.id ?? 'host')
        guard('edit')
        return result
      }
      case 'abortUpload': {
        guard()
        const result = await files.abortUpload(fileRoot(), input.uploadId, device?.id ?? 'host')
        guard()
        return result
      }
      case 'beginDownload': {
        guard()
        const result = await files.beginDownload(fileRoot(), input.path)
        guard()
        return result
      }
      case 'downloadChunk': {
        guard()
        const result = await files.downloadChunk(fileRoot(), input.path, input.offset, input.length)
        guard()
        return result
      }
      case 'conversations':
        return visibleConversations(share, workspace).map(showConversation)
      case 'newConversation': {
        guard('newConversation')
        if (share.liveCount + share.creating >= 64) throw problem(429, 'Conversation limit reached for this share.')
        const title = text(input.title, 120, 'conversation title')
        share.creating++
        let created
        try {
          const conversation = await sessions.create(workspace.id, title, () => { guard('newConversation') })
          created = conversation
          guard('newConversation')
          const member = liveShare(share.id).workspace
          if (!member.sessionIds.includes(conversation.id)) throw problem(409, 'Conversation is outside this share.')
          const item = { id: conversation.id, sessionId: conversation.id, title: conversation.title }
          if (!share.conversations.has(item.id)) share.liveCount++
          share.conversations.set(item.id, item)
          share.created.add(item.sessionId)
          await persist()
          guard('newConversation')
          return showConversation(item)
        } catch (error) {
          // The session now exists in the workspace but never entered the share; giving it back its
          // tools avoids a conversation that stays silently restricted for the rest of the process.
          if (created && !share.conversations.has(created.id)) sessions.release?.(created.id)
          throw error
        } finally {
          share.creating--
        }
      }
      case 'conversation': {
        const item = conversationOf(share, workspace, input.conversationId)
        let latest
        try {
          // The controller cursor, not the last visible message: a reply made only of tool calls has
          // no text part, and bounding the page on visible rows cut that reply off entirely.
          latest = await sessions.latestSeq?.(item.sessionId)
          if (!Number.isSafeInteger(latest)) latest = (await sessions.read(item.sessionId)).at(-1)?.seq
        } catch {
          if (typeof item.throughSeq === 'number') latest = item.throughSeq
          else throw problem(503, 'The host could not read this conversation.')
        }
        conversationGuard(guard, share, item)
        const bound = typeof latest === 'number' ? latest : item.throughSeq
        if (typeof bound !== 'number') {
          return input.native === true
            ? { ...showConversation(item), messages: [], entries: [], hasMore: false, nextCursor: null }
            : { ...showConversation(item), messages: [] }
        }
        const cursor = input.cursor == null ? undefined : decodeCursor(share, item, input.cursor, bound)
        const running = sessions.runningOf?.(item.sessionId) === true
        const reasoning = device?.permissions?.reasoning === true
        // Shared conversations have one read path: native event pages. The plain-message variant
        // only ever fed the self-drawn panel and was removed with it.
        const page = await sessions.readNativePage(item.sessionId, { throughSeq: bound, cursor, reasoning }, item.id)
        conversationGuard(guard, share, item)
        const nextCursor = page.nextCursor
        if (nextCursor != null && nextCursor === cursor) throw problem(502, 'Invalid conversation page.')
        if (typeof nextCursor === 'number' && typeof cursor === 'number' && nextCursor >= cursor) throw problem(502, 'Invalid conversation page.')
        return { ...showConversation(item), nextCursor: encodeCursor(share, item, nextCursor), running,
          entries: page.entries, hasMore: page.hasMore }
      }
      case 'conversationHead': {
        guard()
        const item = conversationOf(share, workspace, input.conversationId)
        let head
        try {
          head = await sessions.head?.(item.sessionId)
        } catch {
          head = undefined
        }
        conversationGuard(guard, share, item)
        const running = typeof head?.running === 'boolean' ? head.running : sessions.runningOf?.(item.sessionId) === true
        return {
          conversationId: item.id,
          seq: Number.isSafeInteger(head?.seq) ? head.seq : 0,
          known: head?.known === true,
          running,
        }
      }
      case 'readAttachment': {
        guard()
        const item = conversationOf(share, workspace, input.conversationId)
        const attachment = normalizeAttachmentRef(input.attachment)
        const result = await sessions.readAttachment(item.sessionId, attachment, () => {
          conversationGuard(guard, share, item)
        })
        conversationGuard(guard, share, item)
        return result
      }
      case 'conversationWatch': {
        guard()
        const item = conversationOf(share, workspace, input.conversationId)
        const since = Number.isSafeInteger(input.sinceSeq) ? input.sinceSeq : -1
        const wasRunning = input.running === true
        // The peer tells us what it already rendered so a growing attempt can be sent as a delta.
        const sentAttempt = typeof input.streamAttempt === 'string' ? input.streamAttempt : null
        const sentLength = Number.isSafeInteger(input.streamLength) && input.streamLength > 0 ? input.streamLength : 0
        const streamSignal = input.__streamSignal
        // A tail window that stops above the client's cursor is not automatically a lost content
        // gap: page backwards a few windows first and only ask for a resync when the replay budget
        // runs out. This mirrors the explicit resync semantics a streaming transport would use.
        const replay = async tail => {
          const collected = new Map()
          let page = tail
          let covered = typeof page.firstSeq !== 'number' || page.firstSeq <= since + 1
          for (let step = 0; step < REPLAY_PAGE_LIMIT && !covered; step += 1) {
            const before = page.firstSeq
            if (typeof before !== 'number' || before <= 0) { covered = true; break }
            const older = await sessions.readNativePage(item.sessionId, { throughSeq: before - 1, cursor: undefined }, item.id)
            for (const entry of older.entries ?? []) collected.set(entry.event.seq, entry)
            page = older
            covered = older.hasMore !== true || typeof older.firstSeq !== 'number' || older.firstSeq <= since + 1
          }
          return { collected, covered }
        }
        const waitMs = Math.min(Math.max(Number(input.waitMs) || 12000, 50), 20000)
        const deadline = Date.now() + waitMs
        for (;;) {
          guard()
          if (streamSignal?.aborted) throw problem(499, 'Stream closed.')
          let latest
          try {
            // Use the controller cursor, just as `conversation` does. The visible message list
            // has no event sequence numbers and omits tool-only work, so it cannot position or
            // wake up an incremental read.
            latest = await sessions.latestSeq?.(item.sessionId)
            if (!Number.isSafeInteger(latest)) latest = (await sessions.read(item.sessionId)).at(-1)?.seq
          } catch {
            throw problem(503, 'The host could not read this conversation.')
          }
          const running = sessions.runningOf?.(item.sessionId) === true
          const bound = typeof latest === 'number' ? latest : item.throughSeq
          if (typeof bound === 'number' && (latest !== undefined && latest > since || running !== wasRunning)) {
            const page = await sessions.readNativePage(item.sessionId, { throughSeq: bound, cursor: undefined }, item.id)
            guard()
            let entries = (page.entries ?? []).filter(entry => entry.event.seq > since)
            if (entries.length > 0) {
              // Sparse entries below the window start are normal; only a window that cannot be
              // bridged by replaying a few more pages forces the client to resync.
              let truncated = false
              if (page.hasMore === true && typeof page.firstSeq === 'number' && page.firstSeq > since + 1) {
                const backfill = await replay(page)
                guard()
                const merged = new Map(entries.map(entry => [entry.event.seq, entry]))
                for (const [seq, entry] of backfill.collected) merged.set(seq, entry)
                entries = [...merged.values()].sort((left, right) => left.event.seq - right.event.seq)
                truncated = !backfill.covered
                if (entries.length > REPLAY_ENTRY_LIMIT) {
                  entries = entries.slice(-REPLAY_ENTRY_LIMIT)
                  truncated = true
                }
                let bytes = 0
                let cut = entries.length
                for (let index = entries.length - 1; index >= 0; index -= 1) {
                  const size = Buffer.byteLength(JSON.stringify(entries[index]), 'utf8')
                  if (bytes + size > REPLAY_BYTE_LIMIT) {
                    truncated = true
                    break
                  }
                  bytes += size
                  cut = index
                }
                if (cut < entries.length) entries = entries.slice(cut)
              }
              if (entries.length === 0) return { entries: [], running, nextSeq: since, hasMore: false, truncated }
              const stream = streamSnapshot(item.sessionId)
              return { entries, running, nextSeq: entries[entries.length - 1].event.seq, hasMore: false, truncated,
                ...(stream === null ? {} : { stream: streamForClient(stream, input) }) }
            }
            if (running !== wasRunning) return { entries: [], running, nextSeq: since, hasMore: false }
          }
          {
            // Text progress without a durable event yet: this is what makes words appear live.
            const stream = streamSnapshot(item.sessionId)
            if (stream !== null && (stream.attemptId !== sentAttempt || stream.text.length > sentLength)) {
              return { entries: [], running, nextSeq: since, hasMore: false, stream: streamForClient(stream, input) }
            }
          }
          if (Date.now() >= deadline) return { entries: [], running, nextSeq: since, hasMore: false }
          await new Promise(resolve => {
            let settled = false
            let off = null
            const finish = () => {
              if (settled) return
              settled = true
              clearTimeout(timer)
              off?.()
              streamSignal?.removeEventListener('abort', finish)
              streamWaiters.delete(finish)
              resolve()
            }
            streamWaiters.add(finish)
            const timer = setTimeout(finish, 400)
            streamSignal?.addEventListener('abort', finish, { once: true })
            if (streamSignal?.aborted) finish()
            try { off = sessions.onChange?.(item.sessionId, finish) ?? null } catch { off = null }
          })
        }
      }
      case 'models': {
        guard('changeModel')
        const item = conversationOf(share, workspace, input.conversationId)
        const snapshot = await sessions.modelOptions(item.sessionId)
        conversationGuard(guard, share, item, 'changeModel')
        return snapshot
      }
      case 'skills': {
        guard('chat')
        if (sessions.skillSupported !== true) throw problem(503, 'Skill sharing is unavailable on this DSH build.')
        const access = await sessions.sharedSkills(workspace.path)
        return { skills: access.skills }
      }
      case 'changeModel': {
        guard('changeModel')
        const item = conversationOf(share, workspace, input.conversationId)
        const provider = text(input.provider, 256, 'model provider')
        const model = text(input.model, 256, 'model')
        const reasoningEffort = input.reasoningEffort === undefined ? undefined : text(input.reasoningEffort, 128, 'reasoning effort')
        const snapshot = await sessions.changeModel(
          item.sessionId,
          { provider, model, ...(reasoningEffort === undefined ? {} : { reasoningEffort }) },
          () => { conversationGuard(guard, share, item, 'changeModel') },
        )
        conversationGuard(guard, share, item, 'changeModel')
        return snapshot
      }
      case 'submitPrompt': {
        guard()
        const conversation = conversationOf(share, workspace, input.conversationId)
        const mode = normalizePromptMode(input.mode)
        const images = normalizePromptImages(input.images)
        const message = promptText(input.text, images.length > 0)
        if (!message && images.length === 0) throw problem(400, 'Invalid prompt.')
        const guestSkill = normalizeGuestSkill(input.guestSkill)
        // Reuse the client's submission id when it supplies one: the durable user message then
        // carries that id back on the wire, so the collaborator's own pending echo retires the
        // moment its message really lands instead of lingering or vanishing.
        const id = typeof input.requestId === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(input.requestId) ? input.requestId : randomUUID()
        prune()
        const previous = submissionFor(device.id, id)
        if (previous) {
          if (previous.conversationId !== conversation.id) {
            throw problem(409, 'This request id was already used for another prompt.')
          }
          if (previous.status !== 'failed') return { id, status: previous.status }
          submissions.delete(submissionKey(device.id, id))
        }
        if (device.autoApprove && device.permissions.chat === true) {
          const time = now()
          device.autoPromptTimes = device.autoPromptTimes.filter(value => time - value < MIN)
          if (device.autoPromptTimes.length >= MAX_AUTO_PROMPTS_PER_MINUTE) {
            throw problem(429, 'Too many automatic prompts for this device. Please try again later.')
          }
          device.autoPromptTimes.push(time)
          const version = device.autoApprovalVersion
          const record = keepSubmission(device.id, id, conversation.id, 'sending')
          try {
            const result = await deliverPrompt(conversation, message, id, () => {
              conversationGuard(guard, share, conversation)
              if (!device.autoApprove || device.autoApprovalVersion !== version) {
                throw problem(409, 'Automatic approval changed before the prompt was sent. Please submit it again.')
              }
            }, { mode, images, cwd: workspace.path, guestSkill, share, senderId: device.id })
            if (result?.accepted !== true) throw problem(502, 'The prompt was not accepted by DSH.')
            record.status = 'sent'
            record.expiresAt = Number.POSITIVE_INFINITY
            trimSubmissions()
            return { id, status: 'sent' }
          } catch (error) {
            record.status = 'failed'
            throw error
          }
        }
        if (prompts.size >= 32 || [...prompts.values()].filter(item => item.deviceId === device.id).length >= 5) {
          throw problem(429, 'Too many prompts awaiting review.')
        }
        prompts.set(id, { id, label: device.label, shareId: share.id, deviceId: device.id, conversationId: conversation.id,
          text: message, mode, images, guestSkill, expires: now() + 30 * MIN })
        keepSubmission(device.id, id, conversation.id, 'queued')
        return { id, status: 'queued' }
      }
      case 'promptStatus': {
        guard()
        const id = typeof input.requestId === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(input.requestId) ? input.requestId : null
        if (!id) throw problem(400, 'Invalid prompt request id.')
        prune()
        const record = submissionFor(device.id, id)
        if (!record) throw problem(404, 'Prompt status not found.')
        return { id, status: record.status, conversationId: record.conversationId, createdAt: record.createdAt }
      }
      case 'cancelPrompt': {
        guard()
        const id = typeof input.requestId === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(input.requestId) ? input.requestId : null
        if (!id) throw problem(400, 'Invalid prompt request id.')
        const prompt = prompts.get(id)
        if (!prompt || prompt.deviceId !== device.id || prompt.shareId !== share.id) throw problem(404, 'Pending prompt not found.')
        prompts.delete(id)
        updateSubmission(prompt, 'cancelled')
        return { id, status: 'cancelled' }
      }
      case 'cancelTurn': {
        guard('chat')
        const conversation = liveConversationOf(share, workspace, input.conversationId)
        const result = await sessions.cancel(conversation.sessionId, () => {
          conversationGuard(guard, share, conversation, 'chat')
        })
        conversationGuard(guard, share, conversation, 'chat')
        return result?.accepted === true ? { accepted: true } : result
      }
      case 'updateQueue': {
        guard('chat')
        const conversation = liveConversationOf(share, workspace, input.conversationId)
        const itemId = text(input.itemId, 512, 'waiting message')
        let action
        if (input.operation === 'edit') action = { kind: 'edit', content: [{ type: 'text', text: text(input.text, 64_000, 'message') }] }
        else if (input.operation === 'remove' || input.operation === 'steer') action = { kind: input.operation }
        else throw problem(400, 'Invalid waiting-message operation.')
        if (sessions.nativeFollow !== true || sessions.nativeQueue !== true) throw problem(503, 'This DSH build cannot change waiting messages.')
        const result = await sessions.updateQueue(conversation.sessionId, itemId, action, () => {
          conversationGuard(guard, share, conversation, 'chat')
        })
        conversationGuard(guard, share, conversation, 'chat')
        return result?.accepted === true ? { accepted: true } : result
      }
      case 'resumeQueue': {
        guard('chat')
        const conversation = liveConversationOf(share, workspace, input.conversationId)
        if (sessions.nativeResumeQueue !== true) throw problem(503, 'This DSH build cannot resume waiting messages.')
        const result = await sessions.resumeQueue(conversation.sessionId, () => {
          conversationGuard(guard, share, conversation, 'chat')
        })
        conversationGuard(guard, share, conversation, 'chat')
        return result?.accepted === true ? { accepted: true } : result
      }
      default: throw problem(404, 'Unknown workspace operation.')
    }
  }

  function conversationOf(share, workspace, id) {
    const item = share.conversations.get(id)
    // Same lag as `visibleConversations`: a conversation this room created stays addressable even
    // before the registry snapshot that backs `workspace` catches up.
    const listed = item !== undefined && (workspace.sessionIds.includes(item.sessionId) || share.created?.has(item.sessionId) === true)
    if (!item || !listed || isArchivedSession(item.sessionId)) throw problem(404, 'Conversation is outside this share.')
    sessions.allow?.(item.sessionId)
    return item
  }

  function liveConversationOf(share, workspace, id) {
    const item = conversationOf(share, workspace, id)
    if (item.history) throw problem(403, 'Shared history is read-only.')
    return item
  }

  async function openRoom(workspace, sharingListener, expectedRoots, hostName) {
    const existing = [...shares.values()].find(item => item.workspaceId === workspace.id)
    if (existing) {
      const { share } = liveShare(existing.id)
      if (!sameRoots(share.roots, expectedRoots)) throw problem(409, 'The workspace folders changed. Please try again.')
      return share
    }
    let opening = roomsOpening.get(workspace.id)
    if (!opening) {
      if (shares.size + roomsOpening.size >= 16) throw problem(429, 'Workspace sharing limit reached.')
      const memberIdsAtOpen = new Set(workspace.sessionIds)
      opening = (async () => {
        const snapshots = await sessions.snapshot(workspace)
        const current = workspaces.get(workspace.id)
        if (listener !== sharingListener || !current || !sameRoots(rootsForWorkspace(current, workspaces), expectedRoots)) throw problem(409, 'The workspace or listener changed. Please try again.')
        const id = randomUUID()
        const conversations = new Map()
        const captured = new Set()
        for (const entry of snapshots) {
          if (!memberIdsAtOpen.has(entry.id) || captured.has(entry.id)) continue
          if (!Number.isSafeInteger(entry.throughSeq) || entry.throughSeq < -1) throw problem(502, 'Invalid conversation snapshot.')
          captured.add(entry.id)
          const publicId = randomUUID()
          conversations.set(publicId, { id: publicId, sessionId: entry.id, title: text(entry.title, 500, 'conversation title'), history: true, throughSeq: entry.throughSeq })
        }
        const share = { id, workspaceId: workspace.id, title: current.title, hostName: hostNameOf(hostName), authors: new Map(), authorsRevision: 0, path: expectedRoots[0].path, roots: expectedRoots.map(root => ({ ...root })), followFolders: current.path === undefined && current.defaultEnvironmentId !== undefined, conversations, cursorKey: randomBytes(32), liveCount: 0, creating: 0, created: new Set(), observedSessions: new Set(current.sessionIds), resumeOnStart: true,
          paused: false, generation: 0, endpoint: { mode: sharingListener.mode, address: sharingListener.address, port: sharingListener.port } }
        shares.set(id, share)
        await persist()
        return share
      })().finally(() => { if (roomsOpening.get(workspace.id) === opening) roomsOpening.delete(workspace.id) })
      roomsOpening.set(workspace.id, opening)
    }
    return opening
  }

  function remoteSourceAllowed(address) {
    if (!listener) return false
    if (listener.mode === 'ipv6') return isPublicIpv6(typeof address === 'string' ? normalizeAddress(address) : address)
    return listener.mode === 'overlay' ? isOverlayAddress(address) : isTailAddress(address)
  }

  async function remote(input, address) {
    await ready
    storageGuard()
    if (persistence && pendingWrites) await persistTail
    storageGuard()
    if (syncInvitationPolicies()) await persist()
    storageGuard()
    if (listener?.mode === 'ipv6' && typeof address === 'string') address = normalizeAddress(address)
    if (!remoteSourceAllowed(address)) {
      throw problem(403, 'Selected network listener required.')
    }
    prune()
    if (input.action === 'pair') {
      const ipv6Room = listener?.mode === 'ipv6'
      const inviteOk = ipv6Room ? CODE6.test(input.invite ?? '') : SECRET.test(input.invite ?? '')
      if (!inviteOk || !SECRET.test(input.proof ?? '') || typeof input.invite !== 'string' || typeof input.proof !== 'string') {
        throw problem(400, 'Invalid invitation.')
      }
      // A six-character code is only safe because guessing is expensive: five misses per address
      // per ten minutes, then a thirty-minute pause for that address.
      const attempt = pairAttempts(address)
      if (attempt.blockedUntil > now()) throw problem(429, 'Too many joined attempts. Try again later.')
      const label = text(input.label, 64, 'device name')
      const key = hash(input.invite)
      const proof = hash(input.proof)
      const record = invites.get(key)
      if (!record) {
        attempt.miss()
        throw problem(403, 'Invitation is no longer valid. Ask the host for a current invitation.')
      }
      const existing = [...devices.values()].find(item => item.inviteKey === key && item.proof === proof && item.address === address && item.expires > now())
      if (existing) {
        const { workspace: existingWorkspace, share: existingShare } = liveShare(existing.shareId)
        return { id: existing.id, title: existingWorkspace.title, hostName: existingShare.hostName ?? hostNameOf(''), selfName: existing.label }
      }
      const { workspace, share: joinedShare } = liveShare(record.shareId)
      const policy = invitationSettings()
      const invite = joinedShare.invite
      const expiresAt = invite ? invitationExpiresAt(invite) : null
      if (!invite || invite.hash !== key || (expiresAt !== null && expiresAt <= now())
        || (policy.singleUseInvite && invite.useCount >= 1)) {
        attempt.miss()
        throw problem(403, 'Invitation is no longer valid. Ask the host for a current invitation.')
      }
      attempt.clear()
      const pendingForShare = [...devices.values()].filter(item => item.shareId === record.shareId && item.state === 'pending')
      if (pendingForShare.length >= policy.pendingLimit
        || pendingForShare.filter(item => item.address === address).length >= MAX_PENDING_PER_ADDRESS) {
        throw problem(429, 'Too many pending requests. Ask the host to review existing requests.')
      }
      if (devices.size >= 32) throw problem(429, 'Device limit reached.')
      const id = randomUUID()
      const pending = { id, shareId: record.shareId, address, label, proof, inviteKey: key,
        state: 'pending', permissions: { ...DENIED_PERMISSIONS }, grantVersions: freshGrantVersions(),
        autoApprove: false, autoApprovalVersion: 0, autoPromptTimes: [],
        revision: 0, lastSeen: now(), expires: now() + 10 * MIN }
      devices.set(id, pending)
      invite.useCount += 1
      await persist()
      return { id, title: workspace.title, hostName: joinedShare.hostName ?? hostNameOf(''), selfName: label }
    }
    const device = devices.get(input.id)
    if (!device || (!listener.pin && device.address !== address) || typeof input.proof !== 'string' || !SECRET.test(input.proof) || hash(input.proof) !== device.proof) {
      throw problem(403, 'Device permission revoked or unavailable.')
    }
    if (input.action === 'depart') { removeDevice(device); await persist(); return null }
    const target = liveShare(device.shareId)
    if (listener.pin && device.address !== address) {
      device.address = address
      if (device.state === 'approved') await persist()
      if (devices.get(device.id) !== device) throw problem(403, 'Device permission revoked or unavailable.')
      liveShare(device.shareId)
    }
    if (input.action === 'pairStatus') {
      if (listener.pin && input.reconnecting === true && device.state === 'approved') {
        resetDevice(device)
        for (const [id, prompt] of prompts) if (prompt.deviceId === device.id) prompts.delete(id)
      }
      if (device.state !== 'rejected') device.lastSeen = now()
      const catalogRevision = device.state === 'approved' && input.catalogRevision !== undefined
        ? conversationRevision(target.share, target.workspace) : undefined
      const catalogChange = catalogRevision !== undefined && catalogRevision !== input.catalogRevision
        ? { catalogRevision } : null
      const folders = input.folders === true && device.state === 'approved'
        ? { folders: target.share.roots.map(({ id, name }) => ({ id, name })) } : null
      const hostName = target.share.hostName ?? hostNameOf('')
      const selfName = device.label
      const authorsRevision = target.share.authorsRevision ?? 0
      const authorChange = device.state === 'approved' && input.authorsRevision !== authorsRevision
        ? { authors: showAuthors(target.share), authorsRevision } : null
      if (input.revision !== undefined && input.revision === device.revision) return { ...(catalogChange ?? { unchanged: true }), ...folders, ...authorChange, hostName, selfName }
        return { state: device.state, writable: device.permissions.edit, title: target.share.title,
        ...(input.revision !== undefined ? { permissions: { ...device.permissions }, revision: device.revision } : {}), ...catalogChange, ...folders, ...authorChange, hostName, selfName }
    }
    const guard = deviceGuard(device, target.share)
    guard()
    if (!remoteActions.has(input.action)) throw problem(404, 'Unknown collaboration operation.')
    device.lastSeen = now()
    // Every failed remote call leaves one line behind. Without it a collaborator's "it does not
    // open" arrives with no status, no path and no way to tell a permission denial from a decode
    // failure after the fact.
    try {
      return await dispatchWorkspace(target, input, guard, device)
    } catch (error) {
      appendDebugLines(`[${device.label}] `, [`${input.action} failed ${error?.status ?? 500} ${String(error?.message ?? error).slice(0, 300)}`])
      throw error
    }
  }

  /**
   * Follow DSH's own session feed. Durable pages, tool calls and live model chunks are not
   * rewritten here: the native chat renderer receives exactly the records it uses locally.
   */
  async function streamNativeConversation(target, input, guard, signal, sendFrame) {
    const item = conversationOf(target.share, target.workspace, input.conversationId)
    const stillVisible = () => conversationGuard(guard, target.share, item)
    const write = async frame => {
      if (signal?.aborted) throw problem(499, 'Stream closed.')
      const ok = await sendFrame(frame)
      if (ok === false) throw problem(499, 'Stream closed.')
    }
    const followAbort = new AbortController()
    const abortFollow = () => followAbort.abort()
    if (signal?.aborted) abortFollow()
    else signal?.addEventListener('abort', abortFollow, { once: true })
    let iterator
    let pending
    try {
      await write({ type: 'ready', at: Date.now() })
      iterator = sessions.follow(item.sessionId, followAbort.signal)[Symbol.asyncIterator]()
      while (!signal?.aborted) {
        stillVisible()
        pending ??= Promise.resolve(iterator.next()).then(
          result => ({ kind: 'next', result }),
          error => ({ kind: 'error', error }),
        )
        let timer, onLifecycle
        const tick = new Promise(resolve => {
          timer = setTimeout(() => resolve({ kind: 'tick' }), NATIVE_HEARTBEAT_MS)
          timer.unref?.()
          onLifecycle = () => resolve({ kind: 'lifecycle' })
          lifecycleWaiters.add(onLifecycle)
        })
        const outcome = await Promise.race([pending, tick])
        clearTimeout(timer)
        lifecycleWaiters.delete(onLifecycle)
        if (outcome.kind === 'lifecycle') {
          stillVisible()
          continue
        }
        if (outcome.kind === 'tick') {
          stillVisible()
          await write({ type: 'heartbeat', at: Date.now() })
          continue
        }
        pending = undefined
        if (outcome.kind === 'error') throw outcome.error
        if (outcome.result.done) break
        if (signal?.aborted) return
        stillVisible()
        const frame = outcome.result.value
        if (!frame || typeof frame !== 'object') continue
        const running = sessions.runningOf(item.sessionId) === true
        if (frame.type === 'snapshot') {
          await write({
            type: 'snapshot', cursor: frame.cursor, records: Array.isArray(frame.records) ? frame.records : [],
            hasMore: frame.hasMore === true, running,
            ...(frame.assistantStream === undefined ? {} : { assistantStream: frame.assistantStream }),
          })
        } else if (frame.type === 'queue') {
          await write({ type: 'queue', inbox: frame.inbox, running })
        } else if (frame.type === 'event' || frame.type === 'assistant-stream') {
          await write({ ...frame, running })
        }
      }
    } finally {
      // An archive wake can arrive while iterator.next() is still waiting. Abort only our own
      // follow feed (not the request-wide signal) so that native follow releases that pending read.
      followAbort.abort()
      signal?.removeEventListener('abort', abortFollow)
      try { await iterator?.return?.() } catch { /* the native feed may already be closed */ }
      if (pending) await pending.catch(() => {})
    }
  }

  async function streamConversation(target, input, guard, device, signal, sendFrame) {
    if (sessions.nativeFollow === true && input.nativeStream === true) return streamNativeConversation(target, input, guard, signal, sendFrame)
    return streamLegacyConversation(target, input, guard, device, signal, sendFrame)
  }

  /**
   * Push conversation watch updates over one long-lived SSE connection. The existing
   * conversationWatch remains the source of truth for replay, cursor validation, permissions and
   * running state; this loop only turns each update into frames and reuses its own streaming wait
   * signal so a disconnected client releases the waiter immediately.
   */
  async function streamLegacyConversation(target, input, guard, device, signal, sendFrame) {
    const item = conversationOf(target.share, target.workspace, input.conversationId)
    const stillVisible = () => conversationGuard(guard, target.share, item)
    let sinceSeq = Number.isSafeInteger(input.sinceSeq) ? input.sinceSeq : -1
    let running = input.running === true
    let streamAttempt = typeof input.streamAttempt === 'string' ? input.streamAttempt : null
    let streamLength = Number.isSafeInteger(input.streamLength) && input.streamLength > 0 ? input.streamLength : 0
    const DRAFT_FLUSH_MS = 200
    const DRAFT_FLUSH_BYTES = 1024
    let pendingStream = null
    let pendingSince = 0
    const write = async frame => {
      if (signal?.aborted) throw problem(499, 'Stream closed.')
      const ok = await sendFrame(frame)
      if (ok === false) throw problem(499, 'Stream closed.')
    }
    const flushStream = async () => {
      if (!pendingStream) return
      const stream = pendingStream
      pendingStream = null
      await write({ type: 'stream', stream })
    }
    try {
      // Confirm the stream is actually flowing before the client's first-frame watchdog decides
      // that a buffering proxy does not support SSE and falls back to long-polling.
      await write({ type: 'ready', at: Date.now() })
      while (!signal?.aborted) {
        stillVisible()
        if (pendingStream && (Date.now() - pendingSince >= DRAFT_FLUSH_MS
            || Buffer.byteLength(pendingStream.delta, 'utf8') >= DRAFT_FLUSH_BYTES)) {
          await flushStream()
        }
        const waitMs = pendingStream
          ? Math.min(15_000, Math.max(50, DRAFT_FLUSH_MS - (Date.now() - pendingSince)))
          : 15_000
        const result = await dispatchWorkspace(target, {
          action: 'conversationWatch',
          conversationId: input.conversationId,
          sinceSeq,
          running,
          waitMs,
          streamDelta: true,
          ...(streamAttempt === null ? {} : { streamAttempt, streamLength }),
          __streamSignal: signal,
        }, stillVisible, device)
        if (signal?.aborted) return
        let emitted = false
        if (result?.stream) {
          let incoming = null
          if (typeof result.stream.delta === 'string' && result.stream.delta.length > 0) {
            incoming = { ...result.stream, offset: Number.isSafeInteger(result.stream.offset) ? result.stream.offset : 0 }
          } else if (typeof result.stream.text === 'string' && result.stream.text.length > streamLength) {
            incoming = { ...result.stream, offset: streamLength, delta: result.stream.text.slice(streamLength) }
          }
          if (incoming !== null) {
            if (pendingStream && pendingStream.attemptId === incoming.attemptId
                && pendingStream.offset + pendingStream.delta.length === incoming.offset) {
              pendingStream.delta += incoming.delta
            } else {
              await flushStream()
              pendingStream = incoming
              pendingSince = Date.now()
            }
            streamAttempt = incoming.attemptId
            streamLength = incoming.offset + incoming.delta.length
            emitted = true
            if (Buffer.byteLength(pendingStream.delta, 'utf8') >= DRAFT_FLUSH_BYTES) await flushStream()
          }
        }
        if (result?.truncated === true) {
          await flushStream()
          await write({ type: 'resync', running: result.running === true })
          return
        }
        const entries = Array.isArray(result?.entries) ? result.entries : []
        const nextRunning = result?.running === true
        if (entries.length > 0) {
          const last = entries[entries.length - 1]?.event?.seq
          if (Number.isSafeInteger(last)) sinceSeq = last
          running = nextRunning
          await flushStream()
          await write({ type: 'entries', entries, running, nextSeq: Number.isSafeInteger(last) ? last : sinceSeq })
          emitted = true
        } else if (nextRunning !== running) {
          running = nextRunning
          await flushStream()
          await write({ type: 'running', running })
          emitted = true
        }
        if (!emitted && !pendingStream) await write({ type: 'heartbeat', at: Date.now() })
      }
    } catch (error) {
      if (signal?.aborted || error?.status === 499) return
      throw error
    }
  }

  async function remoteStream(input, address, sendFrame, signal) {
    await ready
    storageGuard()
    if (persistence && pendingWrites) await persistTail
    storageGuard()
    if (listener?.mode === 'ipv6' && typeof address === 'string') address = normalizeAddress(address)
    if (!remoteSourceAllowed(address)) throw problem(403, 'Selected network listener required.')
    prune()
    const device = devices.get(input.id)
    if (!device || (!listener.pin && device.address !== address) || typeof input.proof !== 'string'
        || !SECRET.test(input.proof) || hash(input.proof) !== device.proof) {
      throw problem(403, 'Device permission revoked or unavailable.')
    }
    const target = liveShare(device.shareId)
    if (listener.pin && device.address !== address) {
      device.address = address
      if (device.state === 'approved') await persist()
      if (devices.get(device.id) !== device) throw problem(403, 'Device permission revoked or unavailable.')
      liveShare(device.shareId)
    }
    if (input.action !== 'conversationStream') throw problem(404, 'Unknown collaboration operation.')
    const guard = deviceGuard(device, target.share)
    guard()
    device.lastSeen = now()
    try {
      await streamConversation(target, input, guard, device, signal, sendFrame)
    } catch (error) {
      appendDebugLines(`[${device.label}] `, [`conversationStream failed ${error?.status ?? 500} ${String(error?.message ?? error).slice(0, 300)}`])
      throw error
    }
  }

  function pauseRoom(share) {
    share.paused = true
    share.generation++
    for (const device of devices.values()) if (device.shareId === share.id) {
      if (device.state === 'approved') resetDevice(device)
      else devices.delete(device.id)
    }
    for (const [id, prompt] of prompts) if (prompt.shareId === share.id) prompts.delete(id)
  }

  async function stop() {
    if (starting) await starting.catch(() => {})
    const closing = listener
    listener = undefined
    roomsOpening.clear()
    if (persistence) {
      for (const share of shares.values()) pauseRoom(share)
    } else {
      shares.clear()
      invites.clear()
      devices.clear()
      prompts.clear()
    }
    if (closing) await closing.close()
  }

  function syncPresenceTimer() {
    const needsHeartbeat = !disposed && !persistenceFault && [...joined.values()].some(item => !['revoked', 'rejected'].includes(item.state))
    if (needsHeartbeat && !presenceTimer) {
      presenceTimer = setInterval(() => { void refreshJoined() }, PENDING_POLL_MS)
      presenceTimer.unref?.()
    } else if (!needsHeartbeat && presenceTimer) {
      clearInterval(presenceTimer)
      presenceTimer = undefined
    }
  }

  function refreshJoined() {
    if (persistenceFault || disposed) return Promise.resolve()
    if (refreshing) return refreshing
    refreshing = (async () => {
      const time = now()
      const due = [...joined.values()].filter(item => !['revoked', 'rejected'].includes(item.state) && item.nextStatusAt <= time)
      await Promise.all(due.map(async item => {
        try {
          const address = await localAddress(item.mode, item.localAddress)
          if (joined.get(item.id) !== item) return
          const reply = await network.callPeer(item, { action: 'pairStatus', id: item.deviceId, proof: item.proof,
            revision: item.statusRevision, catalogRevision: item.catalogRevision ?? null, folders: true,
            authorsRevision: item.authorsRevision ?? null, ...(item.reconnecting ? { reconnecting: true } : {}) }, address)
          if (joined.get(item.id) !== item) return
          let metadataChanged = false
          const catalogRevision = typeof reply?.catalogRevision === 'string' && SECRET.test(reply.catalogRevision) ? reply.catalogRevision : undefined
          const folders = reply?.folders === undefined ? undefined : listedFolders(reply.folders)
          const authors = reply?.authors === undefined ? undefined : receivedAuthors(reply.authors)
          const authorsRevision = reply?.authorsRevision === undefined ? undefined : reply.authorsRevision
          if (authors !== undefined && (!Number.isSafeInteger(authorsRevision) || authorsRevision < 0)) throw problem(502, 'Invalid message authors.')
          if (reply?.state !== undefined) {
            if (!['pending', 'approved', 'rejected'].includes(reply.state)) throw problem(502, 'Invalid pairing state.')
            const title = text(reply.title, 500, 'workspace title')
            const permissions = reply.state === 'approved' ? normalizePermissions(reply.permissions, reply.writable) : DENIED_PERMISSIONS
            const wasTerminal = ['revoked', 'rejected'].includes(item.state)
            const wasApprovedOnce = item.approvedOnce === true
            Object.assign(item, { failures: 0, state: reply.state, permissions, title, error: undefined, identityMismatch: false, reconnecting: false,
              approvedOnce: wasApprovedOnce || reply.state === 'approved',
              statusRevision: Number.isSafeInteger(reply.revision) && reply.revision >= 0 ? reply.revision : -1,
              catalogRevision: reply.state === 'approved' ? catalogRevision ?? item.catalogRevision : undefined })
            if (reply.state === 'approved' && folders) item.folders = folders
            else if (reply.state !== 'approved' || !folders) delete item.folders
            if (!wasApprovedOnce && item.approvedOnce) await persist()
            if (!wasTerminal && reply.state === 'rejected') await persist()
          } else if (item.statusRevision < 0 || (reply?.unchanged !== true && !catalogRevision)) {
            throw problem(502, 'Invalid pairing state.')
          } else if (catalogRevision && item.state === 'approved') {
            item.catalogRevision = catalogRevision
          }
          if (reply?.state === undefined && item.state === 'approved') {
            if (folders) item.folders = folders
            else delete item.folders
          }
          if (typeof reply?.hostName === 'string') {
            const hostName = text(reply.hostName, 40, 'host name')
            if (item.hostName !== hostName) { item.hostName = hostName; metadataChanged = true }
          }
          if (typeof reply?.selfName === 'string') {
            const selfName = text(reply.selfName, 64, 'display name')
            if (item.selfName !== selfName) { item.selfName = selfName; metadataChanged = true }
          }
          if (authors !== undefined && item.state === 'approved') {
            item.authors = authors
            item.authorsRevision = authorsRevision
            metadataChanged = true
          }
          if (metadataChanged) await persist()
        } catch (error) {
          if (joined.get(item.id) !== item) return
          const lost = [403, 404].includes(error.status)
          const failures = (item.failures ?? 0) + 1
          item.error = typeof error.message === 'string' ? error.message.slice(0, 200) : 'Connection unavailable.'
          // A transport blip must not look like a revoked room: marking it offline makes the panel
          // drop the shared conversation. Only the second consecutive failure (or a real 403/404)
          // changes the state.
          if (!lost && failures < 2) {
            item.failures = failures
            return
          }
          item.failures = 0
          Object.assign(item, { state: lost ? 'revoked' : 'offline', permissions: DENIED_PERMISSIONS,
            statusRevision: -1, catalogRevision: undefined, identityMismatch: error.status === 412 })
          if (item.state === 'revoked') await persist().catch(() => {})
        } finally {
          item.nextStatusAt = now() + (item.state === 'pending' ? PENDING_POLL_MS : APPROVED_POLL_MS)
        }
      }))
    })().finally(() => {
      refreshing = undefined
      syncPresenceTimer()
    })
    return refreshing
  }

  async function ensureListener(mode, address, port) {
    storageGuard()
    if (disposed || stopping) throw problem(409, 'Collaboration is stopping.')
    if (!validPort(port)) throw problem(400, 'Port must be between 1024 and 65535.')
    if (!['tailscale', 'overlay', 'ipv6'].includes(mode)) throw problem(400, 'Unknown connection mode.')
    const bindAddress = await localAddress(mode, address)
    if (disposed || stopping) throw problem(409, 'Collaboration is stopping.')
    if (!listener && !starting) {
      starting = (async () => {
        const identity = persistence ? await persistence.identity() : undefined
        if (disposed || stopping) throw problem(409, 'Collaboration is stopping.')
        const opened = await network.listen(bindAddress, port, remote, mode, identity, remoteStream)
        if (persistence && (!PIN.test(opened.pin) || opened.pin !== identity?.pin)) {
          await opened.close()
          throw problem(503, 'Persistent host identity could not be verified.')
        }
        listener = { ...opened, mode }
      })().finally(() => { starting = undefined })
    }
    await starting
    storageGuard()
    if (!listener || listener.mode !== mode || listener.address !== bindAddress || listener.port !== port) {
      throw problem(409, 'Another collaboration listener is active. Pause it first.')
    }
    return listener
  }

  function automaticRestoreFailure(error) {
    const message = typeof error?.message === 'string' ? error.message.trim() : ''
    return (message || 'Unknown restore error.').slice(0, 500)
  }

  async function autoRestoreRooms() {
    if (!persistence || disposed || stopping) return
    const enabled = invitationSettings().autoReconnect === true
    let retired = false
    for (const share of [...shares.values()]) {
      if (disposed || stopping || persistenceFault) return
      if (!share.paused || share.resumeOnStart !== true) continue
      if (!enabled) {
        share.resumeOnStart = false
        delete share.autoReconnectError
        retired = true
        continue
      }
      try {
        await restoreRoom(share)
      } catch (error) {
        if (shares.get(share.id) === share && share.paused) {
          // A failed attempt was the last start's decision: keep it paused rather than retrying silently on every launch.
          share.resumeOnStart = false
          retired = true
          share.autoReconnectError = automaticRestoreFailure(error)
        }
      }
    }
    if (retired && !disposed && !stopping && !persistenceFault) {
      try { await persist() } catch { /* persist() already marks the fault and pauses every room */ }
    }
  }

  async function restoreRoom(share, input = {}) {
    return serializeShare(share.id, async () => {
      const { workspace } = liveShare(share.id, true)
      const roots = share.roots.map(root => ({ ...root }))
      delete share.autoReconnectError
      const mode = input.mode ?? share.endpoint.mode
      if (mode !== share.endpoint.mode) throw problem(400, 'Restore using the original connection mode.')
      const generation = share.generation
      const port = input.port ?? share.endpoint.port
      for (const root of roots) await files.validateRoot(root.path)
      if (!sameRoots(share.roots, roots) || share.generation !== generation || liveShare(share.id, true).workspace.id !== workspace.id) throw problem(409, 'The room changed. Please try again.')
      const active = await ensureListener(mode, input.address ?? share.endpoint.address, port)
      if (shares.get(share.id) !== share || share.generation !== generation || !sameRoots(share.roots, roots) || stopping || disposed || listener !== active) throw problem(409, 'The room changed. Please try again.')
      for (const item of share.conversations.values()) if (!item.history && workspace.sessionIds.includes(item.sessionId)) sessions.restore(item.sessionId)
      share.endpoint = { mode: active.mode, address: active.address, port: active.port }
      if (share.invite) {
        const { token } = parseInvite(share.invite.text)
        share.invite = { ...share.invite, text: invitationText(active, token), hash: share.invite.hash }
      }
      // A paused or offline room does not replay chats created in the meantime when it reopens.
      const latest = workspaces.get(share.workspaceId) ?? workspace
      share.observedSessions = new Set(latest.sessionIds)
      share.resumeOnStart = true
      await persist()
      if (shares.get(share.id) !== share || share.generation !== generation || !sameRoots(share.roots, roots) || listener !== active) throw problem(409, 'The room changed. Please try again.')
      share.paused = false
      return showHosted(share)
    })
  }

  function appendDebugLines(prefix, lines) {
    const list = Array.isArray(lines) ? lines.slice(0, 200) : []
    if (list.length === 0) return
    const text = list.map(line => `${prefix}${String(line).slice(0, 2000)}`).join('\n') + '\n'
    // Walk the candidate list: a web host may run where the home directory is read-only, and a log
    // nobody can write is worse than one in an unusual place. Logging still never breaks a request.
    let lastError = null
    for (const file of debugLogCandidates()) {
      try {
        const size = (() => { try { return statSync(file).size } catch { return 0 } })()
        if (size >= 4 * 1024 * 1024) break
        appendFileSync(file, text, 'utf8')
        noteLogWrite(file, text.length)
        return
      } catch (error) {
        lastError = error
      }
    }
    noteLogFailure(lastError ?? new Error('log file is full'))
  }

  async function owner(input) {
    await ready
    if (disposed) throw problem(503, 'The collaboration plugin is unloading.')
    if (input.action !== 'state') storageGuard()
    if (persistence && pendingWrites) await persistTail
    if (input.action !== 'state') storageGuard()
    if (!persistenceFault && syncInvitationPolicies()) await persist()
    prune()
    switch (input.action) {
      case 'debugLog':
        appendDebugLines('', input.lines)
        return { ok: true }
      case 'localSkill':
        return { skill: await sessions.localSkill(input.name) }
      case 'state':
        // Do not block host approvals on unrelated peers being offline.
        void refreshJoined()
        return { listening: connectionInfo(), hosted: [...shares.values()].flatMap(share => {
          const workspace = workspaces.get(share.workspaceId)
          if (workspace) syncShareWorkspace(share, workspace)
          if (share.paused && persistence) return [showHosted(share)]
          if (!workspace || !syncShareWorkspace(share, workspace)) return []
          return [{ ...showHosted(share), catalogRevision: conversationRevision(share, workspace) }]
        }),
          joined: [...joined.values()].map(showJoined), requests: [...devices.values()].filter(item => item.state === 'pending')
            .map(item => ({ ...showDevice(item), title: shares.get(item.shareId)?.title })),
          devices: [...devices.values()].filter(item => item.state === 'approved').map(showDevice),
          prompts: [...prompts.values()].map(({ id, label, shareId, conversationId, text, mode, images, guestSkill }) => ({
            id, label, shareId, conversationId, text, mode: mode ?? 'queue', attachments: images?.length ?? 0,
            ...(guestSkill ? { skillName: guestSkill.name } : {}),
          })),
          // Watermarks let the owner's client clear the unread dot for conversations a device read.
          readMarks: [...shares.values()].flatMap(share => [...share.conversations.values()]
            .filter(item => typeof item.readAt === 'number')
            .map(item => ({ shareId: share.id, sessionId: item.sessionId, readAt: item.readAt }))) }
      case 'workspaces': return workspaces.list().map(({ id, title }) => ({ id, title }))
      case 'interfaces': return availableAdapters(true)
      case 'ipv6Addresses': {
        // Report what this machine actually has, not just the usable subset: "none" without the
        // list looks like the plugin is broken when the adapter only holds a link-local address.
        const rows = Object.values(networkInterfaces()).flat().filter(Boolean)
          .filter(item => item.family === 'IPv6' || String(item.family) === '6')
          .map(item => ({ address: normalizeAddress(item.address), internal: item.internal === true, reason: ipv6ScopeReason(item.address) }))
        const usable = [...new Set(rows.filter(row => row.reason === null && !row.internal).map(row => row.address))]
        const rejected = rows
          .filter(row => !usable.includes(row.address))
          .map(row => ({ address: row.address, reason: row.internal && row.reason === null ? 'internal' : row.reason ?? 'internal' }))
        // Mark the privacy addresses: they rotate, so an invitation built on one stops working
        // without anyone doing anything wrong.
        const origins = await windowsIpv6Origins()
        return {
          usable: usable.map(address => ({ address, temporary: origins.get(address.toLowerCase()) === true })),
          rejected,
        }
      }
      case 'start': {
        if (listener && !persistence) return connectionInfo()
        await ensureListener(input.mode ?? 'tailscale', input.address, input.port ?? DEFAULT_PORT)
        return connectionInfo()
      }
      case 'stop': {
        stopping = true
        try {
          for (const share of shares.values()) {
            share.resumeOnStart = false
            delete share.autoReconnectError
          }
          await stop()
          if (persistence) await persist()
          return null
        } finally { stopping = false }
      }
      case 'pause': {
        if (!persistence) throw problem(400, 'Room persistence is unavailable.')
        const share = shares.get(input.shareId)
        if (!share) throw problem(404, 'Share not found.')
        pauseRoom(share)
        share.resumeOnStart = false
        delete share.autoReconnectError
        await persist()
        return showHosted(share)
      }
      case 'restore': {
        if (!persistence) throw problem(400, 'Room persistence is unavailable.')
        const { share } = liveShare(input.shareId, true)
        return restoreRoom(share, input)
      }
      case 'share': {
        if (!listener) throw problem(409, 'Start the collaboration listener first.')
        const workspace = workspaces.get(input.workspaceId)
        if (!workspace) throw problem(404, 'Workspace not found.')
        // Do not share a drive root. The owner explicitly chooses a DSH workspace.
        const expectedRoots = rootsForWorkspace(workspace, workspaces)
        if (!expectedRoots) throw problem(409, 'The workspace folders are not ready to share.')
        if (expectedRoots.some(root => /^(?:[a-z]:[\\/]?|[\\/]{2})$/i.test(root.path))) throw problem(400, 'Choose a project folder, not a drive root.')
        const sharingListener = listener
        for (const root of expectedRoots) await files.validateRoot(root.path)
        if (listener !== sharingListener || !sameRoots(rootsForWorkspace(workspaces.get(workspace.id), workspaces), expectedRoots)) {
          throw problem(409, 'The workspace or listener changed. Please try again.')
        }
        const share = await openRoom(workspace, sharingListener, expectedRoots, input.hostName)
        return serializeShare(share.id, async () => {
          if (typeof input.hostName === 'string') share.hostName = hostNameOf(input.hostName)
          if (listener !== sharingListener || liveShare(share.id).share !== share) throw problem(409, 'The workspace or listener changed. Please try again.')
          const invite = issueInvitation(share, listener, listener.mode === 'ipv6' ? shortCode() : secret())
          await persist()
          if (listener !== sharingListener || shares.get(share.id) !== share || share.paused || share.invite?.text !== invite) {
            throw problem(409, 'The invitation changed. Please try again.')
          }
          return { ...showHosted(share), title: workspace.title, invite }
        })
      }
      case 'revokeInvite': {
        const share = shares.get(input.shareId)
        if (!share) throw problem(404, 'Share not found.')
        return serializeShare(share.id, async () => {
          clearInvitation(share)
          await persist()
          return showHosted(share)
        })
      }
      case 'unshare': { unshare(input.shareId); await persist(); return null }
      case 'pairApprove':
      case 'pairReject': {
        const device = devices.get(input.id)
        if (!device || device.state !== 'pending') throw problem(404, 'Pending device request not found.')
        const room = liveShare(device.shareId).share
        // Refuse before persisting: an approval that lands and then throws leaves the owner with an
        // error message while the device is already approved.
        if (input.action === 'pairApprove' && room.paused) throw problem(409, 'The room is paused. Restore it first.')
        device.state = input.action === 'pairApprove' ? 'approved' : 'rejected'
        device.revision++
        if (device.state === 'rejected') device.expires = now() + 5 * MIN
        await persist()
        if (devices.get(device.id) !== device || device.state === 'approved' && shares.get(device.shareId)?.paused) throw problem(409, 'The device or room changed.')
        return showDevice(device)
      }
      case 'setAutoApproval': {
        const device = devices.get(input.id)
        if (!device || device.state !== 'approved' || device.shareId !== input.shareId) throw problem(404, 'Paired device not found in this room.')
        if (typeof input.enabled !== 'boolean') throw problem(400, 'Invalid automatic approval setting.')
        if (input.enabled && input.confirmed !== true) throw problem(400, 'Explicit trust confirmation is required.')
        liveShare(device.shareId)
        if (device.autoApprove !== input.enabled) {
          device.autoApprove = input.enabled
          device.autoApprovalVersion++
        }
        return showDevice(device)
      }
      case 'renameHost': {
        const { share } = liveShare(input.shareId, true)
        const name = text(input.name, 40, 'host name')
        if (share.hostName !== name) {
          share.hostName = name
          renameAuthorEntries(share, 'host', name)
          await persist()
          wakeStreams()
        }
        return showHosted(share)
      }
      case 'renameDevice': {
        const device = devices.get(input.id)
        if (!device || device.state !== 'approved' || device.shareId !== input.shareId) throw problem(404, 'Paired device not found in this room.')
        const { share } = liveShare(device.shareId)
        const name = text(input.name, 64, 'display name')
        if (device.label !== name) {
          device.label = name
          renameAuthorEntries(share, device.id, name)
          await persist()
          wakeStreams()
        }
        return showDevice(device)
      }
      case 'grant':
      case 'revoke': {
        const device = devices.get(input.id)
        if (!device || device.state !== 'approved') throw problem(404, 'Paired device not found.')
        if (input.action === 'revoke') { removeDevice(device); await persist(); return null }
        const legacy = input.permission === undefined && input.enabled === undefined
        const permission = legacy ? 'edit' : input.permission
        const enabled = legacy ? input.writable : input.enabled
        if (typeof permission !== 'string' || !Object.hasOwn(DENIED_PERMISSIONS, permission) || typeof enabled !== 'boolean') {
          throw problem(400, 'Invalid device permission.')
        }
        liveShare(device.shareId)
        if (device.permissions[permission] !== enabled) {
          device.permissions[permission] = enabled
          device.grantVersions[permission]++
          device.revision++
        }
        return showDevice(device)
      }
      case 'join': {
        const { token, ...endpoint } = parseInvite(input.invite)
        if (joined.size + joinsInProgress.size >= 16) throw problem(429, 'Joined workspace limit reached.')
        const key = hash(token)
        if (joinsInProgress.has(key)) throw problem(409, 'This invitation is being used.')
        const proof = secret()
        const label = text(input.label, 64, 'device name')
        joinsInProgress.add(key)
        try {
          const address = await localAddress(endpoint.mode, input.address)
          if (address === endpoint.address) throw problem(400, 'The invitation belongs to this computer.')
          const reply = await network.callPeer(endpoint, { action: 'pair', invite: token, proof, label }, address)
          if (disposed || typeof reply?.id !== 'string' || !/^[0-9a-f-]{36}$/.test(reply.id)) throw problem(502, 'Invalid pairing response.')
          const local = { ...endpoint, localAddress: address, id: randomUUID(), deviceId: reply.id, proof, title: text(reply.title, 500, 'workspace title'),
            hostName: typeof reply.hostName === 'string' ? text(reply.hostName, 40, 'host name') : undefined,
            selfName: label,
            state: 'pending', permissions: DENIED_PERMISSIONS, statusRevision: -1, approvedOnce: false, nextStatusAt: 0 }
          // Persist a new pinned pairing before admitting it to the presence loop.
          joined.set(local.id, local)
          await persist()
          if (joined.get(local.id) !== local || disposed) throw problem(409, 'The pairing changed.')
          syncPresenceTimer()
          return showJoined(local)
        } finally {
          joinsInProgress.delete(key)
        }
      }
      case 'updateEndpoint': {
        if (!persistence) throw problem(400, 'Room persistence is unavailable.')
        const item = joined.get(input.shareId)
        if (!item || ['revoked', 'rejected'].includes(item.state)) throw problem(404, 'Joined workspace not found.')
        if (!item.pin) throw problem(403, 'This room must be paired again to update its endpoint.')
        const address = input.address ?? item.address
        const port = input.port ?? item.port
        if (!validAddress(item.mode, address) || !validPort(port)) throw problem(400, 'Invalid endpoint.')
        const source = await localAddress(item.mode, input.localAddress ?? item.localAddress)
        if (source === address) throw problem(400, 'The room belongs to this computer.')
        if (joined.get(item.id) !== item || disposed) throw problem(409, 'The pairing changed.')
        const replacement = { ...item, address, port, localAddress: source, state: 'offline', permissions: DENIED_PERMISSIONS,
          statusRevision: -1, catalogRevision: undefined, nextStatusAt: 0, error: undefined, identityMismatch: false }
        joined.set(item.id, replacement)
        await persist()
        syncPresenceTimer()
        return showJoined(replacement)
      }
      case 'leave': {
        const item = joined.get(input.shareId)
        joined.delete(input.shareId)
        await persist()
        syncPresenceTimer()
        // Locally leave immediately; older or unreachable hosts time out normally.
        if (item && !['revoked', 'rejected'].includes(item.state)) {
          void Promise.resolve().then(async () => {
            const address = await localAddress(item.mode, item.localAddress)
            await network.callPeer(item, { action: 'depart', id: item.deviceId, proof: item.proof }, address)
          }).catch(() => {})
        }
        return null
      }
      case 'rejectPrompt':
      case 'approvePrompt': {
        const prompt = prompts.get(input.id)
        if (!prompt) throw problem(404, 'Pending prompt not found.')
        const device = devices.get(prompt.deviceId)
        if (!device || device.state !== 'approved') throw problem(403, 'Device permission revoked.')
        const { share, workspace } = liveShare(prompt.shareId)
        const conversation = liveConversationOf(share, workspace, prompt.conversationId)
        const guard = deviceGuard(device, share)
        prompts.delete(prompt.id)
        if (input.action === 'rejectPrompt') {
          updateSubmission(prompt, 'rejected')
          return null
        }
        updateSubmission(prompt, 'sending')
        try {
          const result = await deliverPrompt(conversation, prompt.text, prompt.id, () => {
            conversationGuard(guard, share, conversation)
          }, { mode: prompt.mode ?? 'queue', images: prompt.images ?? [], cwd: workspace.path, guestSkill: prompt.guestSkill, share, senderId: device.id })
          if (result?.accepted !== true) {
            updateSubmission(prompt, 'failed')
            throw problem(502, 'The prompt was not accepted by DSH.')
          }
          updateSubmission(prompt, 'sent')
          return result
        } catch (error) {
          updateSubmission(prompt, 'failed')
          throw error
        }
      }
      default: {
        if (!remoteActions.has(input.action)) throw problem(404, 'Unknown control operation.')
        const item = joined.get(input.shareId)
        if (!item) {
          if (hostedActions.has(input.action)) {
            const target = liveShare(input.shareId)
        const generation = target.share.generation
        const hostDevice = {
          id: 'host', label: 'host', shareId: input.shareId, state: 'approved',
          permissions: { edit: true, newConversation: true, changeModel: true, chat: true, reasoning: true, manage: true },
          grantVersions: freshGrantVersions(),
          autoApprove: true, autoApprovalVersion: 0, autoPromptTimes: [],
        }
        return dispatchWorkspace(target, input, () => {
          if (liveShare(input.shareId).share !== target.share || target.share.generation !== generation) throw problem(404, 'Workspace sharing ended.')
        }, hostDevice)
          }
          throw problem(404, 'Joined workspace not found.')
        }
        const { shareId, action, ...params } = input
        const stillJoined = () => {
          storageGuard()
          if (joined.get(shareId) !== item || !['approved', 'offline'].includes(item.state) || item.reconnecting) throw problem(403, 'Device approval required.')
        }
        stillJoined()
        const address = await localAddress(item.mode, item.localAddress)
        stillJoined()
        try {
          const reply = await network.callPeer(item, { ...params, action, id: item.deviceId, proof: item.proof }, address)
          stillJoined()
          // Show a guest's own new name immediately; the next status refresh still brings names
          // changed by the host or by other collaborators.
          if (action === 'renameSelf' && reply && typeof reply.name === 'string') {
            const name = reply.name.trim()
            const senderId = reply.senderId === item.deviceId ? item.deviceId : undefined
            if (senderId && name) {
              item.selfName = name
              if (Array.isArray(item.authors)) {
                item.authors = item.authors.map(author => author.senderId === senderId ? { ...author, name } : author)
              }
              if (Number.isSafeInteger(reply.authorsRevision) && reply.authorsRevision >= 0) item.authorsRevision = reply.authorsRevision
              await persist()
            }
          }
          return reply
        } catch (error) {
          // A resource can disappear or a single grant can be removed while
          // the device stays approved. Recheck the pairing instead of guessing.
          if ([403, 404].includes(error.status) && joined.get(shareId) === item) {
            await refreshing?.catch(() => {})
            if (joined.get(shareId) === item && !['revoked', 'rejected'].includes(item.state)) {
              item.nextStatusAt = 0
              await refreshJoined()
            }
          }
          throw error
        }
      }
    }
  }

  async function ownerStream(input, sendFrame, signal) {
    await ready
    if (disposed) throw problem(503, 'The collaboration plugin is unloading.')
    storageGuard()
    if (persistence && pendingWrites) await persistTail
    storageGuard()
    prune()
    if (input?.action !== 'conversationStream') throw problem(404, 'Unknown collaboration operation.')
    const { shareId, action, ...params } = input
    const item = joined.get(shareId)
    if (item) {
      const stillJoined = () => {
        storageGuard()
        if (joined.get(shareId) !== item || !['approved', 'offline'].includes(item.state) || item.reconnecting) {
          throw problem(403, 'Device approval required.')
        }
      }
      stillJoined()
      const address = await localAddress(item.mode, item.localAddress)
      stillJoined()
      if (typeof network.callPeerStream !== 'function') throw problem(503, 'Conversation streaming is unavailable.')
      await network.callPeerStream(item, { ...params, action: 'conversationStream', id: item.deviceId, proof: item.proof }, address, {
        signal,
        onFrame: async frame => {
          stillJoined()
          const ok = await sendFrame(frame)
          if (ok === false) throw problem(499, 'Stream closed.')
        },
      })
      return
    }
    const target = liveShare(shareId)
    const generation = target.share.generation
    const hostDevice = {
      id: 'host', label: 'host', shareId, state: 'approved',
      permissions: { edit: true, newConversation: true, changeModel: true, chat: true, reasoning: true, manage: true },
      grantVersions: freshGrantVersions(),
      autoApprove: true, autoApprovalVersion: 0, autoPromptTimes: [],
    }
    const guard = () => {
      if (liveShare(shareId).share !== target.share || target.share.generation !== generation) throw problem(404, 'Workspace sharing ended.')
    }
    guard()
    await streamConversation(target, params, guard, hostDevice, signal, sendFrame)
  }

  const sharedSessionIds = () => [...new Set([...shares.values()]
    .flatMap(share => [...share.conversations.values()].map(item => item.sessionId)))]

  /** Read-only snapshot for the panel's environment check. */
  function diagnostics() {
    const pending = [...devices.values()].filter(item => item.state === 'pending').length
    const approved = [...devices.values()].filter(item => item.state === 'approved').length
    return { listening: connectionInfo(), shares: shares.size, joined: joined.size, pendingDevices: pending,
      approvedDevices: approved, prompts: prompts.size, disposed,
      stream: { subscribed: disposeAgentStream !== null && disposeAgentStream !== undefined, events: streamEvents, live: liveStreams.size },
      autoShare: { subscribed: disposeWorkspaceChanges !== null && disposeWorkspaceChanges !== undefined,
        observed: [...shares.values()].filter(share => share.observedSessions instanceof Set).length } }
  }

  return { owner, remote, remoteStream, ownerStream, ready, stop, sharedSessionIds, diagnostics, close: async () => {
    try { disposeAgentStream?.() } catch { /* the subscription may already be gone */ }
    try { disposeWorkspaceArchive?.() } catch { /* the subscription may already be gone */ }
    try { disposeWorkspaceChanges?.() } catch { /* the subscription may already be gone */ }
    try { disposeUserMessages?.() } catch { /* the subscription may already be gone */ }
    disposed = true
    await ready.catch(() => {})
    await Promise.allSettled([...autoShareJobs])
    syncPresenceTimer()
    await stop()
    await refreshing?.catch(() => {})
    await persistTail
    joined.clear()
  } }
}

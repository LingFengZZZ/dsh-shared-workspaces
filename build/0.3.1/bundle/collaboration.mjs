import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto'
import { DEFAULT_PORT, callPeer, isOverlayAddress, isTailAddress, listOverlayInterfaces, listen, problem, tailAddress, validPort } from './transport.mjs'

const MIN = 60_000
const ONLINE_MS = 45_000
const PENDING_POLL_MS = 3_000
const APPROVED_POLL_MS = 15_000
const MAX_AUTO_PROMPTS_PER_MINUTE = 5
const SECRET = /^[A-Za-z0-9_-]{43}$/
const secret = () => randomBytes(32).toString('base64url')
const hash = value => createHash('sha256').update(value).digest('base64url')
const DENIED_PERMISSIONS = Object.freeze({ edit: false, newConversation: false, changeModel: false })
const remoteActions = new Set(['listFiles', 'readFile', 'saveFile', 'conversations', 'newConversation', 'conversation', 'submitPrompt', 'models', 'changeModel', 'room'])
const hostedActions = new Set([...remoteActions].filter(action => action !== 'submitPrompt'))

function normalizePermissions(permissions, writable) {
  return { edit: permissions?.edit === true || (permissions == null && writable === true),
    newConversation: permissions?.newConversation === true, changeModel: permissions?.changeModel === true }
}

function showConversation({ id, title, history }) {
  return { id, title, ...(history ? { history: true } : {}) }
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

function decodeCursor(share, item, token) {
  if (token === undefined || token === null) return undefined
  if (typeof token !== 'string' || token.length > 1100 || !/^[A-Za-z0-9_-]+$/.test(token)) throw problem(400, 'Invalid conversation cursor.')
  try {
    const data = Buffer.from(token, 'base64url')
    if (data.length <= 28 || data.toString('base64url') !== token) throw new Error('Invalid token.')
    const cipher = createDecipheriv('aes-256-gcm', share.cursorKey, data.subarray(0, 12))
    cipher.setAAD(Buffer.from(item.id))
    cipher.setAuthTag(data.subarray(-16))
    const cursor = JSON.parse(Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]).toString('utf8'))
    if (typeof cursor === 'number' && (!Number.isSafeInteger(cursor) || cursor < 0 || cursor > item.throughSeq)) throw new Error('Invalid sequence.')
    if (typeof cursor === 'string' && cursor.length > 0 && cursor.length <= 128) return cursor
    if (typeof cursor === 'number') return cursor
    throw new Error('Invalid cursor.')
  } catch {
    throw problem(400, 'Invalid conversation cursor.')
  }
}

function text(value, max, field) {
  if (typeof value !== 'string' || value.length > max || !value.trim()) throw problem(400, `Invalid ${field}.`)
  return value.trim()
}

export function parseInvite(value) {
  if (typeof value !== 'string' || value.length > 160) throw problem(400, 'Invalid invitation.')
  const parts = /^dshshare([12]):(\d{1,3}(?:\.\d{1,3}){3}):(\d{4,5}):([A-Za-z0-9_-]{43})(?::([a-f0-9]{64}))?$/.exec(value.trim())
  if (!parts) throw problem(400, 'Invalid invitation.')
  const [, version, address, portText, token, fingerprint] = parts
  const mode = version === '2' ? 'overlay' : 'tailscale'
  const port = Number(portText)
  const valid = mode === 'overlay' ? fingerprint && isOverlayAddress(address) : !fingerprint && isTailAddress(address)
  if (!valid || !validPort(port)) throw problem(400, 'Invalid invitation.')
  return mode === 'overlay' ? { mode, address, port, token, fingerprint } : { mode, address, port, token }
}

export function createCollaboration({ workspaces, files, sessions, network = { tailAddress, listOverlayInterfaces, listen, callPeer }, now = Date.now }) {
  const shares = new Map()
  const roomsOpening = new Map()
  const invites = new Map()
  const devices = new Map()
  const joined = new Map()
  const joinsInProgress = new Set()
  const prompts = new Map()
  let localProbe
  let listener
  let starting
  let refreshing
  let presenceTimer
  let disposed = false
  let adapterProbe
  const connectionInfo = () => listener ? { address: listener.address, port: listener.port, mode: listener.mode } : null

  async function availableAdapters(fresh = false) {
    if (fresh || !adapterProbe || now() - adapterProbe.since >= 5000) {
      adapterProbe = { since: now(), result: network.listOverlayInterfaces() }
    }
    return adapterProbe.result
  }

  const localAddress = async (mode, address) => {
    if (mode === 'overlay') {
      if (!isOverlayAddress(address) || !(await availableAdapters()).some(item => item.address === address)) {
        throw problem(400, 'Select an IPv4 address on an active virtual network adapter.')
      }
      return address
    }
    if (!localProbe || now() - localProbe.since >= 5000) localProbe = { since: now(), result: network.tailAddress() }
    return localProbe.result
  }
  const liveShare = id => {
    const share = shares.get(id)
    const workspace = share && workspaces.get(share.workspaceId)
    if (!workspace || workspace.path !== share.path) throw problem(404, 'Workspace sharing ended.')
    return { share, workspace }
  }
  const showDevice = ({ id, shareId, label, address, permissions, state, lastSeen, autoApprove }) => ({ id, shareId, label, address,
    writable: permissions.edit, permissions: { ...permissions }, autoApprove: autoApprove === true,
    status: state, online: state === 'approved' && now() - lastSeen < ONLINE_MS })
  const showJoined = ({ id, title, permissions, state, catalogRevision }) => ({ id, title, writable: permissions.edit, permissions: { ...permissions }, state,
    ...(state === 'approved' && catalogRevision ? { catalogRevision } : {}) })

  function visibleConversations(share, workspace) {
    const members = new Set(workspace.sessionIds)
    return [...share.conversations.values()].filter(item => members.has(item.sessionId))
  }

  function conversationRevision(share, workspace) {
    return hash(JSON.stringify(visibleConversations(share, workspace).map(item => item.id)))
  }

  function deviceGuard(device, share) {
    const listenerAtAdmission = listener
    const grantVersions = { ...device.grantVersions }
    return permission => {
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
    for (const [id, item] of invites) if (item.expires <= time) invites.delete(id)
    for (const [id, item] of devices) if (item.state !== 'approved' && item.expires <= time) devices.delete(id)
    for (const [id, item] of prompts) if (item.expires <= time) prompts.delete(id)
  }

  function unshare(id) {
    if (!shares.delete(id)) throw problem(404, 'Share not found.')
    for (const [key, record] of invites) if (record.shareId === id) invites.delete(key)
    for (const [key, record] of devices) if (record.shareId === id) devices.delete(key)
    for (const [key, record] of prompts) if (record.shareId === id) prompts.delete(key)
    return null
  }

  function removeDevice(device) {
    devices.delete(device.id)
    for (const [id, prompt] of prompts) if (prompt.deviceId === device.id) prompts.delete(id)
    return null
  }

  async function dispatchWorkspace({ share, workspace }, input, guard, device) {
    switch (input.action) {
      case 'room': {
        const time = now()
        const members = [...devices.values()].filter(item => item.shareId === share.id && item.state === 'approved')
          .map(({ label, lastSeen }) => ({ label, online: time - lastSeen < ONLINE_MS }))
        const revision = hash(JSON.stringify(members))
        return input.revision === revision ? { revision, unchanged: true } : { revision, members }
      }
      case 'listFiles': {
        const data = await files.listFiles(workspace.path, input.path)
        guard()
        return data
      }
      case 'readFile': {
        const data = await files.readFile(workspace.path, input.path)
        guard()
        return data
      }
      case 'saveFile': {
        guard('edit')
        const result = await files.saveFile(workspace.path, input.path, input.text, input.revision, () => { guard('edit') })
        guard('edit')
        return result
      }
      case 'conversations':
        return visibleConversations(share, workspace).map(showConversation)
      case 'newConversation': {
        guard('newConversation')
        if (share.liveCount + share.creating >= 64) throw problem(429, 'Conversation limit reached for this share.')
        const title = text(input.title, 120, 'conversation title')
        share.creating++
        try {
          const conversation = await sessions.create(workspace.id, title, () => { guard('newConversation') })
          guard('newConversation')
          const member = liveShare(share.id).workspace
          if (!member.sessionIds.includes(conversation.id)) throw problem(409, 'Conversation is outside this share.')
          const item = { id: conversation.id, sessionId: conversation.id, title: conversation.title }
          if (!share.conversations.has(item.id)) share.liveCount++
          share.conversations.set(item.id, item)
          return showConversation(item)
        } finally {
          share.creating--
        }
      }
      case 'conversation': {
        const item = conversationOf(share, workspace, input.conversationId)
        if (item.history) {
          const cursor = decodeCursor(share, item, input.cursor)
          const { messages, nextCursor } = await sessions.readPage(item.sessionId, { throughSeq: item.throughSeq, cursor })
          conversationGuard(guard, share, item)
          if ((nextCursor != null && nextCursor === cursor)
              || (typeof nextCursor === 'number' && (nextCursor > item.throughSeq || (typeof cursor === 'number' && nextCursor >= cursor)))) {
            throw problem(502, 'Invalid conversation page.')
          }
          return { ...showConversation(item), messages, nextCursor: encodeCursor(share, item, nextCursor) }
        }
        if (input.cursor != null) throw problem(400, 'Live conversations do not use a history cursor.')
        const messages = await sessions.read(item.sessionId)
        conversationGuard(guard, share, item)
        return { ...showConversation(item), messages }
      }
      case 'models': {
        guard('changeModel')
        const item = liveConversationOf(share, workspace, input.conversationId)
        const options = await sessions.modelOptions(item.sessionId)
        conversationGuard(guard, share, item, 'changeModel')
        return options.map(({ id, label }) => ({ id, label }))
      }
      case 'changeModel': {
        guard('changeModel')
        const item = liveConversationOf(share, workspace, input.conversationId)
        const modelId = text(input.modelId, 2048, 'model identifier')
        const selected = await sessions.changeModel(item.sessionId, modelId, () => { conversationGuard(guard, share, item, 'changeModel') })
        conversationGuard(guard, share, item, 'changeModel')
        return { id: selected.id, label: selected.label }
      }
      case 'submitPrompt': {
        const conversation = liveConversationOf(share, workspace, input.conversationId)
        const message = text(input.text, 6000, 'prompt')
        const id = randomUUID()
        if (device.autoApprove) {
          const time = now()
          device.autoPromptTimes = device.autoPromptTimes.filter(value => time - value < MIN)
          if (device.autoPromptTimes.length >= MAX_AUTO_PROMPTS_PER_MINUTE) {
            throw problem(429, 'Too many automatic prompts for this device. Please try again later.')
          }
          device.autoPromptTimes.push(time)
          const version = device.autoApprovalVersion
          const result = await sessions.prompt(conversation.sessionId, message, id, () => {
            conversationGuard(guard, share, conversation)
            if (!device.autoApprove || device.autoApprovalVersion !== version) {
              throw problem(409, 'Automatic approval changed before the prompt was sent. Please submit it again.')
            }
          })
          if (result?.accepted !== true) throw problem(502, 'The prompt was not accepted by DSH.')
          return { id, status: 'sent' }
        }
        if (prompts.size >= 32 || [...prompts.values()].filter(item => item.deviceId === device.id).length >= 5) {
          throw problem(429, 'Too many prompts awaiting review.')
        }
        prompts.set(id, { id, label: device.label, shareId: share.id, deviceId: device.id, conversationId: conversation.id,
          text: message, expires: now() + 30 * MIN })
        return { id }
      }
      default: throw problem(404, 'Unknown workspace operation.')
    }
  }

  function conversationOf(share, workspace, id) {
    const item = share.conversations.get(id)
    if (!item || !workspace.sessionIds.includes(item.sessionId)) throw problem(404, 'Conversation is outside this share.')
    return item
  }

  function liveConversationOf(share, workspace, id) {
    const item = conversationOf(share, workspace, id)
    if (item.history) throw problem(403, 'Shared history is read-only.')
    return item
  }

  async function openRoom(workspace, sharingListener, expectedPath) {
    const existing = [...shares.values()].find(item => item.workspaceId === workspace.id)
    if (existing) {
      if (existing.path !== expectedPath) throw problem(409, 'The workspace path changed. Stop sharing it before opening a new room.')
      return liveShare(existing.id).share
    }
    let opening = roomsOpening.get(workspace.id)
    if (!opening) {
      if (shares.size + roomsOpening.size >= 16) throw problem(429, 'Workspace sharing limit reached.')
      const memberIdsAtOpen = new Set(workspace.sessionIds)
      opening = (async () => {
        const snapshots = await sessions.snapshot(workspace)
        const current = workspaces.get(workspace.id)
        if (listener !== sharingListener || !current || current.path !== expectedPath) throw problem(409, 'The workspace or listener changed. Please try again.')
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
        const share = { id, workspaceId: workspace.id, title: current.title, path: expectedPath, conversations, cursorKey: randomBytes(32), liveCount: 0, creating: 0 }
        shares.set(id, share)
        return share
      })().finally(() => { if (roomsOpening.get(workspace.id) === opening) roomsOpening.delete(workspace.id) })
      roomsOpening.set(workspace.id, opening)
    }
    return opening
  }

  async function remote(input, address) {
    if (!listener || !(listener.mode === 'overlay' ? isOverlayAddress(address) : isTailAddress(address))) {
      throw problem(403, 'Selected network listener required.')
    }
    prune()
    if (input.action === 'pair') {
      if (!SECRET.test(input.invite ?? '') || !SECRET.test(input.proof ?? '') || typeof input.invite !== 'string' || typeof input.proof !== 'string') {
        throw problem(400, 'Invalid invitation.')
      }
      const label = text(input.label, 64, 'device name')
      const key = hash(input.invite)
      const proof = hash(input.proof)
      const existing = [...devices.values()].find(item => item.inviteKey === key && item.proof === proof && item.address === address && item.expires > now())
      if (existing) return { id: existing.id, title: liveShare(existing.shareId).workspace.title }
      const record = invites.get(key)
      if (!record) throw problem(403, 'Invitation expired or already used.')
      const { workspace } = liveShare(record.shareId)
      if (devices.size >= 32) throw problem(429, 'Device limit reached.')
      invites.delete(key)
      const id = randomUUID()
      devices.set(id, { id, shareId: record.shareId, address, label, proof, inviteKey: key,
        state: 'pending', permissions: { ...DENIED_PERMISSIONS }, grantVersions: { edit: 0, newConversation: 0, changeModel: 0 },
        autoApprove: false, autoApprovalVersion: 0, autoPromptTimes: [],
        revision: 0, lastSeen: now(), expires: now() + 10 * MIN })
      return { id, title: workspace.title }
    }
    const device = devices.get(input.id)
    if (!device || device.address !== address || typeof input.proof !== 'string' || !SECRET.test(input.proof) || hash(input.proof) !== device.proof) {
      throw problem(403, 'Device permission revoked or unavailable.')
    }
    if (input.action === 'depart') return removeDevice(device)
    const target = liveShare(device.shareId)
    if (input.action === 'pairStatus') {
      if (device.state !== 'rejected') device.lastSeen = now()
      const catalogRevision = device.state === 'approved' && input.catalogRevision !== undefined
        ? conversationRevision(target.share, target.workspace) : undefined
      const catalogChange = catalogRevision !== undefined && catalogRevision !== input.catalogRevision
        ? { catalogRevision } : null
      if (input.revision !== undefined && input.revision === device.revision) return catalogChange ?? { unchanged: true }
        return { state: device.state, writable: device.permissions.edit, title: target.share.title,
        ...(input.revision !== undefined ? { permissions: { ...device.permissions }, revision: device.revision } : {}), ...catalogChange }
    }
    const guard = deviceGuard(device, target.share)
    guard()
    if (!remoteActions.has(input.action)) throw problem(404, 'Unknown collaboration operation.')
    device.lastSeen = now()
    return dispatchWorkspace(target, input, guard, device)
  }

  async function stop() {
    if (starting) await starting.catch(() => {})
    const closing = listener
    listener = undefined
    shares.clear()
    roomsOpening.clear()
    invites.clear()
    devices.clear()
    prompts.clear()
    if (closing) await closing.close()
  }

  function syncPresenceTimer() {
    const needsHeartbeat = !disposed && [...joined.values()].some(item => !['revoked', 'rejected'].includes(item.state))
    if (needsHeartbeat && !presenceTimer) {
      presenceTimer = setInterval(() => { void refreshJoined() }, PENDING_POLL_MS)
      presenceTimer.unref?.()
    } else if (!needsHeartbeat && presenceTimer) {
      clearInterval(presenceTimer)
      presenceTimer = undefined
    }
  }

  function refreshJoined() {
    if (refreshing) return refreshing
    refreshing = (async () => {
      const time = now()
      const due = [...joined.values()].filter(item => !['revoked', 'rejected'].includes(item.state) && item.nextStatusAt <= time)
      await Promise.all(due.map(async item => {
        try {
          const address = await localAddress(item.mode, item.localAddress)
          if (joined.get(item.id) !== item) return
          const reply = await network.callPeer(item, { action: 'pairStatus', id: item.deviceId, proof: item.proof,
            revision: item.statusRevision, catalogRevision: item.catalogRevision ?? null }, address)
          if (joined.get(item.id) !== item) return
          const catalogRevision = typeof reply?.catalogRevision === 'string' && SECRET.test(reply.catalogRevision) ? reply.catalogRevision : undefined
          if (reply?.state !== undefined) {
            if (!['pending', 'approved', 'rejected'].includes(reply.state)) throw problem(502, 'Invalid pairing state.')
            const title = text(reply.title, 500, 'workspace title')
            const permissions = reply.state === 'approved' ? normalizePermissions(reply.permissions, reply.writable) : DENIED_PERMISSIONS
            Object.assign(item, { state: reply.state, permissions, title,
              statusRevision: Number.isSafeInteger(reply.revision) && reply.revision >= 0 ? reply.revision : -1,
              catalogRevision: reply.state === 'approved' ? catalogRevision ?? item.catalogRevision : undefined })
          } else if (item.statusRevision < 0 || (reply?.unchanged !== true && !catalogRevision)) {
            throw problem(502, 'Invalid pairing state.')
          } else if (catalogRevision && item.state === 'approved') {
            item.catalogRevision = catalogRevision
          }
        } catch (error) {
          Object.assign(item, { state: [403, 404].includes(error.status) ? 'revoked' : 'offline', permissions: DENIED_PERMISSIONS,
            statusRevision: -1, catalogRevision: undefined })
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

  async function owner(input) {
    if (disposed) throw problem(503, 'The collaboration plugin is unloading.')
    prune()
    switch (input.action) {
      case 'state':
        // Do not block host approvals on unrelated peers being offline.
        void refreshJoined()
        return { listening: connectionInfo(), hosted: [...shares.values()].flatMap(share => {
          const workspace = workspaces.get(share.workspaceId)
          if (!workspace || workspace.path !== share.path) return []
          return [{ id: share.id, title: share.title, catalogRevision: conversationRevision(share, workspace) }]
        }),
          joined: [...joined.values()].map(showJoined), requests: [...devices.values()].filter(item => item.state === 'pending')
            .map(item => ({ ...showDevice(item), title: shares.get(item.shareId)?.title })),
          devices: [...devices.values()].filter(item => item.state === 'approved').map(showDevice),
          prompts: [...prompts.values()].map(({ id, label, shareId, conversationId, text }) => ({ id, label, shareId, conversationId, text })) }
      case 'workspaces': return workspaces.list().map(({ id, title }) => ({ id, title }))
      case 'interfaces': return availableAdapters(true)
      case 'start': {
        if (!listener && !starting) {
          const port = input.port ?? DEFAULT_PORT
          const mode = input.mode ?? 'tailscale'
          if (!validPort(port)) throw problem(400, 'Port must be between 1024 and 65535.')
          if (mode !== 'tailscale' && mode !== 'overlay') throw problem(400, 'Unknown connection mode.')
          starting = (async () => {
            const address = await localAddress(mode, input.address)
            listener = { ...await network.listen(address, port, remote, mode), mode }
          })().finally(() => { starting = undefined })
        }
        await starting
        return connectionInfo()
      }
      case 'stop': await stop(); return null
      case 'share': {
        if (!listener) throw problem(409, 'Start the collaboration listener first.')
        const workspace = workspaces.get(input.workspaceId)
        if (!workspace) throw problem(404, 'Workspace not found.')
        // Do not share a drive root. The owner explicitly chooses a DSH workspace.
        const expectedPath = workspace.path
        if (/^(?:[a-z]:[\\/]?|[\\/]{2})$/i.test(expectedPath)) throw problem(400, 'Choose a project folder, not a drive root.')
        const sharingListener = listener
        await files.validateRoot(expectedPath)
        if (listener !== sharingListener || workspaces.get(workspace.id)?.path !== expectedPath) {
          throw problem(409, 'The workspace or listener changed. Please try again.')
        }
        const share = await openRoom(workspace, sharingListener, expectedPath)
        if (listener !== sharingListener || liveShare(share.id).share !== share) throw problem(409, 'The workspace or listener changed. Please try again.')
        for (const [key, record] of invites) if (record.shareId === share.id) invites.delete(key)
        const token = secret()
        invites.set(hash(token), { shareId: share.id, expires: now() + 10 * MIN })
        const endpoint = `${listener.address}:${listener.port}:${token}`
        const invite = listener.mode === 'overlay' ? `dshshare2:${endpoint}:${listener.fingerprint}` : `dshshare1:${endpoint}`
        return { id: share.id, title: workspace.title, invite }
      }
      case 'unshare': return unshare(input.shareId)
      case 'pairApprove':
      case 'pairReject': {
        const device = devices.get(input.id)
        if (!device || device.state !== 'pending') throw problem(404, 'Pending device request not found.')
        liveShare(device.shareId)
        device.state = input.action === 'pairApprove' ? 'approved' : 'rejected'
        device.revision++
        if (device.state === 'rejected') device.expires = now() + 5 * MIN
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
      case 'grant':
      case 'revoke': {
        const device = devices.get(input.id)
        if (!device || device.state !== 'approved') throw problem(404, 'Paired device not found.')
        if (input.action === 'revoke') return removeDevice(device)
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
            state: 'pending', permissions: DENIED_PERMISSIONS, statusRevision: -1, nextStatusAt: 0 }
          joined.set(local.id, local)
          syncPresenceTimer()
          return showJoined(local)
        } finally {
          joinsInProgress.delete(key)
        }
      }
      case 'leave': {
        const item = joined.get(input.shareId)
        joined.delete(input.shareId)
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
        if (input.action === 'rejectPrompt') return null
        return sessions.prompt(conversation.sessionId, prompt.text, prompt.id, () => { conversationGuard(guard, share, conversation) })
      }
      default: {
        if (!remoteActions.has(input.action)) throw problem(404, 'Unknown control operation.')
        const item = joined.get(input.shareId)
        if (!item) {
          if (hostedActions.has(input.action)) {
            const target = liveShare(input.shareId)
            return dispatchWorkspace(target, input, () => {
              if (liveShare(input.shareId).share !== target.share) throw problem(404, 'Workspace sharing ended.')
            })
          }
          throw problem(404, 'Joined workspace not found.')
        }
        const { shareId, action, ...params } = input
        const stillJoined = () => {
          if (joined.get(shareId) !== item || !['approved', 'offline'].includes(item.state)) throw problem(403, 'Device approval required.')
        }
        stillJoined()
        const address = await localAddress(item.mode, item.localAddress)
        stillJoined()
        try {
          const reply = await network.callPeer(item, { ...params, action, id: item.deviceId, proof: item.proof }, address)
          stillJoined()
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

  return { owner, remote, stop, close: async () => { disposed = true; joined.clear(); syncPresenceTimer(); await stop() } }
}

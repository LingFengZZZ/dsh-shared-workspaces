import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { DEFAULT_PORT, callPeer, isOverlayAddress, isTailAddress, listOverlayInterfaces, listen, problem, tailAddress, validPort } from './transport.mjs'

const MIN = 60_000
const SECRET = /^[A-Za-z0-9_-]{43}$/
const secret = () => randomBytes(32).toString('base64url')
const hash = value => createHash('sha256').update(value).digest('base64url')
const remoteActions = new Set(['listFiles', 'readFile', 'saveFile', 'conversations', 'newConversation', 'conversation', 'submitPrompt'])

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
  const invites = new Map()
  const devices = new Map()
  const joined = new Map()
  const joinsInProgress = new Set()
  const prompts = new Map()
  let localProbe
  let listener
  let starting
  let refreshing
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
  const showDevice = ({ id, shareId, label, address, writable, state }) => ({ id, shareId, label, address, writable, status: state })
  const showJoined = ({ id, title, writable, state }) => ({ id, title, writable, state })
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
      case 'saveFile':
        guard(true)
        return files.saveFile(workspace.path, input.path, input.text, input.revision, () => guard(true))
      case 'conversations':
        return [...share.conversations.values()].filter(item => workspace.sessionIds.includes(item.id))
      case 'newConversation': {
        if (share.conversations.size + share.creating >= 64) throw problem(429, 'Conversation limit reached for this share.')
        const title = text(input.title, 120, 'conversation title')
        share.creating++
        try {
          const conversation = await sessions.create(workspace.id, title)
          guard()
          share.conversations.set(conversation.id, conversation)
          return conversation
        } finally {
          share.creating--
        }
      }
      case 'conversation': {
        const item = conversationOf(share, workspace, input.conversationId)
        const messages = await sessions.read(item.id)
        guard()
        return { ...item, messages }
      }
      case 'submitPrompt': {
        const conversation = conversationOf(share, workspace, input.conversationId)
        if (prompts.size >= 32 || [...prompts.values()].filter(item => item.deviceId === device.id).length >= 5) {
          throw problem(429, 'Too many prompts awaiting review.')
        }
        const id = randomUUID()
        prompts.set(id, { id, label: device.label, shareId: share.id, deviceId: device.id, conversationId: conversation.id,
          text: text(input.text, 6000, 'prompt'), expires: now() + 30 * MIN })
        return { id }
      }
      default: throw problem(404, 'Unknown workspace operation.')
    }
  }

  function conversationOf(share, workspace, id) {
    const item = share.conversations.get(id)
    if (!item || !workspace.sessionIds.includes(id)) throw problem(404, 'Conversation is outside this share.')
    return item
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
        state: 'pending', writable: false, expires: now() + 10 * MIN })
      return { id, title: workspace.title }
    }
    const device = devices.get(input.id)
    if (!device || device.address !== address || typeof input.proof !== 'string' || !SECRET.test(input.proof) || hash(input.proof) !== device.proof) {
      throw problem(403, 'Device permission revoked or unavailable.')
    }
    const target = liveShare(device.shareId)
    if (input.action === 'pairStatus') return { state: device.state, writable: device.writable, title: target.workspace.title }
    const guard = (requiresWrite = false) => {
      if (!listener || devices.get(device.id) !== device || device.state !== 'approved') throw problem(403, 'Device approval required.')
      if (requiresWrite && !device.writable) throw problem(403, 'This workspace is read-only for your device.')
      liveShare(device.shareId)
    }
    guard()
    if (!remoteActions.has(input.action)) throw problem(404, 'Unknown collaboration operation.')
    return dispatchWorkspace(target, input, guard, device)
  }

  async function stop() {
    if (starting) await starting.catch(() => {})
    const closing = listener
    listener = undefined
    shares.clear()
    invites.clear()
    devices.clear()
    prompts.clear()
    if (closing) await closing.close()
  }

  function refreshJoined() {
    if (refreshing) return refreshing
    refreshing = (async () => {
      const active = [...joined.values()].filter(item => !['revoked', 'rejected'].includes(item.state))
      if (!active.length) return
      await Promise.all(active.map(async item => {
        try {
          const address = await localAddress(item.mode, item.localAddress)
          const reply = await network.callPeer(item, { action: 'pairStatus', id: item.deviceId, proof: item.proof }, address)
          if (!['pending', 'approved', 'rejected'].includes(reply?.state)) throw problem(502, 'Invalid pairing state.')
          Object.assign(item, { state: reply.state, writable: reply.state === 'approved' && reply.writable === true,
            title: text(reply.title, 500, 'workspace title') })
        } catch (error) {
          Object.assign(item, { state: [403, 404].includes(error.status) ? 'revoked' : 'offline', writable: false })
        }
      }))
    })().finally(() => { refreshing = undefined })
    return refreshing
  }

  async function owner(input) {
    if (disposed) throw problem(503, 'The collaboration plugin is unloading.')
    prune()
    switch (input.action) {
      case 'state':
        // Do not block host approvals on unrelated peers being offline.
        void refreshJoined()
        return { listening: connectionInfo(), hosted: [...shares.values()].map(({ id, title }) => ({ id, title })),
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
        if (!listener) throw problem(409, 'Start the Tailscale listener first.')
        const workspace = workspaces.get(input.workspaceId)
        if (!workspace) throw problem(404, 'Workspace not found.')
        // Do not share a drive root. The owner explicitly chooses a DSH workspace.
        if (/^(?:[a-z]:[\\/]?|[\\/]{2})$/i.test(workspace.path)) throw problem(400, 'Choose a project folder, not a drive root.')
        const sharingListener = listener
        await files.validateRoot(workspace.path)
        if (listener !== sharingListener) throw problem(409, 'The Tailscale listener changed. Please try again.')
        let share = [...shares.values()].find(item => item.workspaceId === workspace.id)
        if (!share) {
          if (shares.size >= 16) throw problem(429, 'Workspace sharing limit reached.')
          const id = randomUUID()
          share = { id, workspaceId: workspace.id, title: workspace.title, path: workspace.path, conversations: new Map(), creating: 0 }
          shares.set(id, share)
        }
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
        if (device.state === 'rejected') device.expires = now() + 5 * MIN
        return showDevice(device)
      }
      case 'grant':
      case 'revoke': {
        const device = devices.get(input.id)
        if (!device || device.state !== 'approved') throw problem(404, 'Paired device not found.')
        if (input.action === 'revoke') return removeDevice(device)
        if (typeof input.writable !== 'boolean') throw problem(400, 'Invalid write permission.')
        liveShare(device.shareId)
        device.writable = input.writable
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
            state: 'pending', writable: false }
          joined.set(local.id, local)
          return showJoined(local)
        } finally {
          joinsInProgress.delete(key)
        }
      }
      case 'leave': joined.delete(input.shareId); return null
      case 'rejectPrompt':
      case 'approvePrompt': {
        const prompt = prompts.get(input.id)
        if (!prompt) throw problem(404, 'Pending prompt not found.')
        const device = devices.get(prompt.deviceId)
        if (!device || device.state !== 'approved') throw problem(403, 'Device permission revoked.')
        const { share, workspace } = liveShare(prompt.shareId)
        const conversation = conversationOf(share, workspace, prompt.conversationId)
        prompts.delete(prompt.id)
        if (input.action === 'rejectPrompt') return null
        return sessions.prompt(conversation.id, prompt.text, prompt.id, () => {
          if (!listener || devices.get(device.id) !== device || device.state !== 'approved') throw problem(403, 'Device permission revoked.')
          const target = liveShare(prompt.shareId)
          conversationOf(target.share, target.workspace, prompt.conversationId)
        })
      }
      default: {
        if (!remoteActions.has(input.action)) throw problem(404, 'Unknown control operation.')
        const item = joined.get(input.shareId)
        if (!item) {
          if (['conversations', 'conversation'].includes(input.action)) {
            const target = liveShare(input.shareId)
            return dispatchWorkspace(target, input, () => liveShare(input.shareId))
          }
          throw problem(404, 'Joined workspace not found.')
        }
        const { shareId, action, ...params } = input
        if (item.state !== 'approved' && item.state !== 'offline') throw problem(403, 'Device approval required.')
        return network.callPeer(item, { ...params, action, id: item.deviceId, proof: item.proof }, await localAddress(item.mode, item.localAddress))
      }
    }
  }

  return { owner, remote, stop, close: async () => { disposed = true; joined.clear(); await stop() } }
}

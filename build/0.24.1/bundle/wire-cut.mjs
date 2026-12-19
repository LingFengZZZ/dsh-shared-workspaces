/**
 * Shared conversation wire-cut: the single place that decides what a shared transcript and live
 * stream may carry. Text and (only with the reasoning permission) reasoning leave the host; tool
 * arguments, tool results, file/image blocks and write/edit diffs never do. The public history
 * extractor and the live assistant stream both call into this module.
 */
export const WIRE_LIMITS = Object.freeze({
  liveMessageChars: 12_000,
  streamTextChars: 20_000,
  historyPageMessages: 24,
  historyPageChars: 48_000,
  reasoningChars: 4_000,
})

function toolNamesOf(content) {
  const names = []
  for (const part of content) {
    if (part?.type !== 'tool-call' && part?.type !== 'tool_call') continue
    const name = typeof part.name === 'string' ? part.name : typeof part.toolName === 'string' ? part.toolName : ''
    if (name && !names.includes(name)) names.push(name)
  }
  return names
}

function imageBlocksOf(content) {
  const images = []
  for (const part of content) {
    if (part?.type !== 'image') continue
    const attachment = part.attachment && typeof part.attachment === 'object' ? part.attachment : null
    const attachmentId = typeof attachment?.attachmentId === 'string'
      ? attachment.attachmentId
      : typeof part.attachmentId === 'string' ? part.attachmentId : ''
    const mediaType = typeof part.mediaType === 'string' ? part.mediaType
      : typeof attachment?.mediaType === 'string' ? attachment.mediaType : ''
    if (!attachmentId || !mediaType) continue
    const ref = { attachmentId, mediaType }
    for (const key of ['width', 'height', 'bytes']) {
      const value = Number.isFinite(part[key]) ? part[key] : attachment?.[key]
      if (Number.isFinite(value) && value > 0) ref[key] = value
    }
    const image = { type: 'image', mediaType, attachment: ref }
    if (typeof part.name === 'string' && part.name.trim()) image.name = part.name.trim().slice(0, 200)
    images.push(image)
  }
  return images
}

/**
 * Turn one raw DSH message event into the only shape that may cross the share boundary:
 * user/assistant text, optional reasoning, and the user submission rpcId. Assistant turns that
 * only ran tools become a small visible placeholder with tool names, never arguments or results.
 */
export function transcriptMessage(event, limit = Infinity, includeReasoning = false) {
  if (event?.type !== 'user/message' && event?.type !== 'assistant/message') return
  if (event.surfaceOp !== undefined && event.surfaceOp !== 'append') return
  const role = event.type === 'user/message' ? 'user' : 'assistant'
  const message = role === 'user' ? event.data : event.data?.message
  if (message?.role !== role || message.source?.kind !== (role === 'user' ? 'user' : 'model') || !Array.isArray(message.content)) return
  const images = imageBlocksOf(message.content)
  let text = ''
  let reasoning = ''
  let first = true
  for (const part of message.content) {
    if (includeReasoning && part?.type === 'reasoning' && typeof part.text === 'string') {
      reasoning += part.text.slice(0, WIRE_LIMITS.reasoningChars - reasoning.length)
      continue
    }
    if (part?.type !== 'text' || typeof part.text !== 'string') continue
    if (!first) text += '\n'
    text += part.text.slice(0, limit - text.length)
    first = false
    if (text.length >= limit) break
  }
  // Do not put half of a UTF-16 surrogate pair on the wire at the live limit.
  if (text.length === limit && /[\uD800-\uDBFF]$/.test(text)) text = text.slice(0, -1)
  if (reasoning.length === WIRE_LIMITS.reasoningChars && /[\uD800-\uDBFF]$/.test(reasoning)) reasoning = reasoning.slice(0, -1)
  const rpcId = role === 'user' && typeof message.source?.rpcId === 'string' ? message.source.rpcId : undefined
  if (!text.trim() && role === 'assistant' && images.length === 0) {
    const names = toolNamesOf(message.content)
    if (names.length > 0) {
      const shown = names.slice(0, 3).join(', ')
      const more = names.length > 3 ? ` +${names.length - 3}` : ''
      return { role, text: `已调用工具：${shown}${more}` }
    }
  }
  if (text.trim() || images.length > 0) {
    return {
      role, text,
      ...(reasoning.trim() ? { reasoning } : {}),
      ...(images.length > 0 ? { images } : {}),
      ...(rpcId === undefined ? {} : { rpcId }),
    }
  }
}

/**
 * Live assistant frames: only the visible text delta is allowed. Reasoning deltas, tool-call
 * deltas (which carry full file contents in write/edit calls), tool result payloads and empty
 * control frames are dropped here before the per-attempt text buffer sees them.
 */
export function cutAssistantChunk(frame, currentLength, maxChars = WIRE_LIMITS.streamTextChars) {
  if (frame?.type !== 'chunk' || frame.chunk?.type !== 'text-delta' || typeof frame.chunk.text !== 'string' || frame.chunk.text.length === 0) return null
  if (!Number.isSafeInteger(currentLength) || currentLength < 0 || currentLength >= maxChars) return null
  const room = maxChars - currentLength
  const text = frame.chunk.text.slice(0, room)
  return text.length > 0 ? text : null
}

/** Content blocks emitted for a synthesized native message: never tool arguments or raw files. */
export function cutMessageContent(text, reasoning) {
  return reasoning ? [{ type: 'reasoning', text: reasoning }, { type: 'text', text }] : [{ type: 'text', text }]
}

import { problem } from './transport.mjs'

export function visibleMessages(records) {
  const messages = []
  for (const { event } of records) {
    if (event?.type !== 'user/message' && event?.type !== 'assistant/message') continue
    const role = event.type === 'user/message' ? 'user' : 'assistant'
    const message = role === 'user' ? event.data : event.data?.message
    if (message?.role !== role || message.source?.kind !== (role === 'user' ? 'user' : 'model') || !Array.isArray(message.content)) continue
    const text = message.content.filter(part => part?.type === 'text' && typeof part.text === 'string')
      .map(part => part.text).join('\n').slice(0, 12_000)
    if (text.trim()) messages.push({ role, text })
  }
  return messages.slice(-60)
}

export function createSessions(ctx) {
  const controller = ctx.sessionController
  const restricted = new Set()
  const masks = new Map()
  const stopGuard = ctx.tools.guard(execution => restricted.has(execution.agent?.id)
    ? 'Tools are disabled in a shared workspace conversation.' : undefined)

  return {
    async create(workspaceId, title) {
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
    async read(sessionId) {
      const { records } = await controller.events({ address: { kind: 'session', sessionId }, maxMessages: 60 }, AbortSignal.timeout(5000))
      return visibleMessages(records)
    },
    async prompt(sessionId, text, requestId, assertApproved) {
      if (!restricted.has(sessionId)) throw problem(403, 'Only conversations created for this share can run approved prompts.')
      const { agent } = await controller.resolveAgent(sessionId)
      if (!agent?.ctx?.tools) throw problem(503, 'The tool restriction could not be applied to this conversation.')
      if (!masks.has(agent)) masks.set(agent, agent.ctx.tools.restrict({ allow: [] }))
      assertApproved()
      return controller.prompt({ sessionId, requestId, mode: 'queue', content: [{ type: 'text', text }] }, AbortSignal.timeout(8000))
    },
    close() {
      for (const sessionId of restricted) {
        try { controller.cancel({ sessionId }) } catch { /* the session may no longer be live */ }
      }
      for (const dispose of masks.values()) dispose?.()
      masks.clear()
      stopGuard()
    },
  }
}

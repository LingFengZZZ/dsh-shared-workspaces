// Invitation preferences are owned by DSH's plugin configuration. These pure helpers keep the
// same defaults available to the host runtime and to tests without reading the profile on disk.
export const DEFAULT_INVITATION_SETTINGS = Object.freeze({
  inviteTtlMinutes: 0,
  singleUseInvite: false,
  pendingLimit: 8,
  clearPendingOnRotateOrDisable: true,
  autoReconnect: false,
})

export const MAX_INVITE_TTL_MINUTES = 43_200
export const MAX_PENDING_INVITATIONS = 32

/** Read a fresh plain snapshot, unwrapping DSH's volatile configuration when connected. */
export function readInvitationSettings(config) {
  let raw = config
  try {
    if (raw && typeof raw.get === 'function') raw = raw.get()
  } catch {
    raw = undefined
  }
  const value = key => {
    const item = raw?.[key]
    try { return item && typeof item.get === 'function' ? item.get() : item } catch { return undefined }
  }
  const ttl = value('inviteTtlMinutes')
  const pending = value('pendingLimit')
  const singleUse = value('singleUseInvite')
  const clearPending = value('clearPendingOnRotateOrDisable')
  const autoReconnect = value('autoReconnect')
  return {
    inviteTtlMinutes: Number.isInteger(ttl) && ttl >= 0 && ttl <= MAX_INVITE_TTL_MINUTES
      ? ttl : DEFAULT_INVITATION_SETTINGS.inviteTtlMinutes,
    singleUseInvite: typeof singleUse === 'boolean' ? singleUse : DEFAULT_INVITATION_SETTINGS.singleUseInvite,
    pendingLimit: Number.isInteger(pending) && pending >= 1 && pending <= MAX_PENDING_INVITATIONS
      ? pending : DEFAULT_INVITATION_SETTINGS.pendingLimit,
    clearPendingOnRotateOrDisable: typeof clearPending === 'boolean'
      ? clearPending : DEFAULT_INVITATION_SETTINGS.clearPendingOnRotateOrDisable,
    autoReconnect: typeof autoReconnect === 'boolean' ? autoReconnect : DEFAULT_INVITATION_SETTINGS.autoReconnect,
  }
}

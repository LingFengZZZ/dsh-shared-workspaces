import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DEFAULT_INVITATION_SETTINGS, MAX_INVITE_TTL_MINUTES, MAX_PENDING_INVITATIONS } from './invitation-settings.mjs'

// The desktop profile owns DSH's schema package; development tests run outside that package tree.
let Schema
try {
  Schema = (await import('@deepseek-ai/schemastery')).default
} catch {
  const profile = process.env.DSH_HOME || join(homedir(), '.dsh')
  Schema = (await import(pathToFileURL(join(profile, 'profiles', 'desktop', 'node_modules', '@deepseek-ai', 'schemastery', 'lib', 'index.mjs')).href)).default
}

export const Config = Schema.object({
  inviteTtlMinutes: Schema.number().min(0).max(MAX_INVITE_TTL_MINUTES).step(1).default(DEFAULT_INVITATION_SETTINGS.inviteTtlMinutes)
    .description('邀请链接有效期（分钟）。0 表示永久有效；保存后现有邀请按新时长从现在重新计时。'),
  singleUseInvite: Schema.boolean().default(DEFAULT_INVITATION_SETTINGS.singleUseInvite)
    .description('每张邀请只接受一台新设备。已加入和正在等待批准的设备不受影响。'),
  pendingLimit: Schema.number().min(1).max(MAX_PENDING_INVITATIONS).step(1).default(DEFAULT_INVITATION_SETTINGS.pendingLimit)
    .description('每个房间同时等待批准的数量上限。调小后只限制新申请，已有申请仍可处理。'),
  clearPendingOnRotateOrDisable: Schema.boolean().default(DEFAULT_INVITATION_SETTINGS.clearPendingOnRotateOrDisable)
    .description('换码或停用邀请码时清除待批准申请。关闭后已有申请保留，仍可手动批准或拒绝。'),
  autoReconnect: Schema.boolean().default(DEFAULT_INVITATION_SETTINGS.autoReconnect)
    .description('退出后自动重连。默认关闭；开启后，重新打开 DSH 时自动恢复退出前仍在共享的房间。手动暂停或主动停听不会恢复，待批设备仍需手动批准，已加入设备保持只读。'),
}).volatile()

window.__ModuleLoader__.load({
  id: 'dsh-shared-workspaces',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { Button: NativeButton, ImageLightbox, Input, Modal, Switch: NativeSwitch, Tooltip: NativeTooltip } = require('@deepseek-ai/dsh-client-ui-primitives')
    const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } = React

    const NS = 'sharedWorkspaces'
    const PANEL_ID = 'dsh-shared-workspaces'
    // Rendered in the panel header so a stale client bundle (changes land only after a full DSH
    // restart) is obvious at a glance instead of looking like a broken feature.
const PLUGIN_VERSION = '0.35.0'
    const API_PATH = '/api/shared-workspaces/control'
    const API_MARKER = 'X-DSH-Shared-Workspaces'

    // Dynamic Client modules cannot import their bundle's JSON locale assets.
    // Keep the two UI dictionaries registered with the native locale service;
    // locale/en.json and locale/zh.json provide the bundle metadata.
    const en = {
      manageNetwork: 'Network', manageDiagnostics: 'Diagnostics', manageActivity: 'Activity',
      manageDrawerClose: 'Close management',
      settingsSummary: 'Link lifetime, reuse, waiting requests, cleanup and automatic reconnect',
      settingsSummaryActive: 'Invitations: {duration} · One device per link: {single} · Pending limit: {limit} · Clear waiting requests on replace/disable: {clear} · Reconnect automatically after exit: {autoReconnect}',
      settingsTitle: 'Shared workspaces',
      settingsIntro: 'These rules apply to invitations issued by this DSH. Changes are saved automatically; open the help icon to see when each one takes effect.',
      settingsExpiryLabel: 'Invitation validity (minutes)',
      settingsExpiryHint: 'Enter 0 for permanent invitations. After you change the validity, existing invitations count down again from the time you save. Devices already approved keep their access.',
      settingsSingleUse: 'One-time invitations',
      settingsSingleUseHint: 'When enabled, an invitation is accepted once. Turning it off lets the same invitation be used for new devices again.',
      settingsPendingLimit: 'Pending request limit',
      settingsPendingLimitHint: 'The maximum number of waiting requests kept for each room. New requests beyond this limit are not kept. Requests already waiting stay when you lower the limit.',
      settingsClearPending: 'Clear pending requests on replace or disable',
      settingsClearPendingHint: 'On by default. When off, replacing or disabling the invitation keeps existing waiting requests so you can still approve or reject them. Devices already approved stay unaffected.',
      settingsAutoReconnect: 'Reconnect after DSH exits',
      settingsAutoReconnectHint: 'Off by default; changes apply after the next full DSH restart. When on, only rooms that were still being shared at exit are restored. Approved devices reconnect read-only and new devices still need your approval. Rooms you paused or stopped the listener for stay paused. If automatic restore fails, the room stays paused and shows the reason so you can restore it manually.',
      settingsHelp: 'View help for this setting', settingsSaving: 'Saving…',
      settingsRestoreDefaults: 'Restore defaults',
      settingsSaved: 'Settings saved automatically.', settingsRejected: 'Settings changed elsewhere. The latest values are shown now; try your change again.',
      settingsUnavailable: 'These settings are currently unavailable.', settingsLoading: 'Loading settings…', settingsReadOnly: 'These settings are read-only in this session.',
      settingsError: 'Could not save: {error}', settingsForever: 'Permanent', settingsOn: 'On', settingsOff: 'Off',
      settingsMinutes: '{minutes} minutes', settingsHours: '{hours} hours', settingsDays: '{days} days',
      settingsInvalid: 'Enter whole minutes from 0 to 43200 for invitation validity and a pending limit from 1 to 32. Changes are not saved until both are valid.',
      manageCheckIdle: 'Read-only check of the host', manageCheckRun: 'Run check', manageCheckLoading: 'Checking…', doctorCheckUpdated: 'Last checked at {time}',
      manageLogOpen: 'View log', manageLogRefresh: 'Refresh', manageLogCopy: 'Copy logs', manageLogCopied: 'Copied',
      manageLogEmpty: 'No log lines yet.', manageCopyFailed: 'Clipboard is unavailable in this browser',
      managePatchReady: 'Ready', managePatchMissing: 'Needs installation', managePatchUnsupported: 'Needs attention',
      managePatchChecking: 'Checking…', manageDetails: 'Details', manageDebugHint: 'Save diagnostic events on the host',
      manageClose: 'Close details', manageBack: 'Back to management', managePauseWarning: 'Pausing temporarily disconnects rooms.', manageWorking: 'Working…',
      corePatchClientAdapter: 'DSH 0.3 uses the built-in shared-session adapter in this plugin; no core patch is needed.',
      sharedReadOnlyReason: 'This shared conversation is read-only.',
      newConversation: 'New conversation', newConversationTitle: 'New conversation', allowChat: 'Chat in host conversations', allowReasoning: 'Show thinking process', sharedWorkspaceBadge: 'Shared by you', hostNameField: 'Host name', hostNamePlaceholder: 'e.g. Study desktop', hostNameShown: '{name} (host)', hostNameFallback: 'Host', ipv6MoreShow: 'Enter address', ipv6MoreHide: 'Fewer options', tailscaleReady: 'Once both machines share the network, start the listener.', debugMode: 'Debug mode (writes logs silently)', doctorTitle: 'Environment check', doctorHint: 'Read-only: plugin version, DSH version, core patch state, listener and log.', doctorRun: 'Check now', doctorPlugin: 'Plugin', doctorDsh: 'DSH', doctorPatch: 'Core patch', doctorPatchComplete: '{installed}/{total} files match', doctorPatchPartial: '{installed}/{total} files match - reinstall', doctorListener: 'Listener', doctorListenerOff: 'Stopped', doctorRooms: 'Rooms / joined', doctorLog: 'Log', doctorLogMissing: 'No log yet', logView: 'View recent log', sectionExpand: 'Expand {title}', sectionCollapse: 'Collapse {title}', logEmpty: 'No log lines yet.', logWriteFailed: 'The host could not write its log: {error}', logFallback: 'Writing to a fallback path because the home directory is not writable.', logHint: 'Debug lines live on the computer running DSH. Read them here when the browser cannot open that file.', corePatchTitle: 'Core patch', corePatchHint: 'A shared conversation needs external Session support in DSH itself. The patch ships inside this package: install it on this machine, then restart DSH.', corePatchInstall: 'Install core patch', corePatchDone: 'Installed {count} files. Restart DSH to finish.', corePatchAlreadyCurrent: 'This machine was already up to date. Nothing was written.', corePatchDoneWeb: 'Installed {count} files. Restart the process running DSH to finish.', remoteBrowserNotice: 'Managing from a remote browser: this session is authenticated as the owner, but it is not running on the host machine.', copyManual: 'Copying is blocked by this browser (plain http). The invitation is selected - press Ctrl+C.', corePatchCheck: 'Check again', corePatchInstalled: 'Installed on this machine ({installed}/{total}). Nothing to install in this state.', corePatchMissing: 'Not installed yet ({installed}/{total}).', corePatchUnsupported: 'Cannot install here: {reason}', corePatchPath: 'DSH directory: {path}', corePatchPathSource: 'from environment variable {name}', corePatchRootField: 'DSH install directory (optional)', corePatchRootHint: 'Leave empty to detect automatically. Fill it when DSH lives somewhere unusual, for example E:\\deepseek\\DSH Desktop\\resources\\app\\dsh.', corePatchReasonNotRoot: 'That folder is not a DSH install directory', corePatchTried: 'Searched: {paths}', corePatchReasonRootMissing: 'DSH install directory not found', corePatchReasonPacked: 'The running DSH is packed into app.asar; the resources/app folder on disk is only a copy, so writing there changes nothing', corePatchReasonVersion: 'Unsupported DSH build: the patch targets the official 0.2.2-rc.5 only', corePatchNative: 'This DSH build already ships the external Session API, so no patch is needed. Modified builds are not supported.', corePatchVersionDetail: 'Found DSH {dsh}, the patch is built for {patch}.', corePatchReasonPayload: 'This package carries no patch payload', debugPathHint: 'Logs go to $DSH_HOME/shared-workspaces-debug.log - on Windows usually C:\\Users\\<you>\\.dsh\\shared-workspaces-debug.log', nativeRequired: 'Update DSH to open this shared conversation in its native chat.', conversationUnavailable: 'This conversation cannot be opened. It may have been removed, or this device lost access.', corePatchRequired: 'This DSH build has no external Session API, so shared conversations cannot open here. Install the core patch for this DSH version on this device, then restart DSH. Browsing files still works.',
      navLabel: 'Shared workspaces', title: 'Shared workspaces', subtitle: 'Work on a host-owned workspace through an approved connection.',
      createRoom: 'Create room', joinRoom: 'Join room', quickCreate: 'Create', quickJoin: 'Join', roomList: 'Rooms', overviewTab: 'Overview', membersTab: 'Members', filesTab: 'Files', roomSections: 'Room details', advancedPort: 'Advanced options', myHosted: 'Rooms I host', myJoined: 'Rooms I joined', activeRoom: 'Sharing', startOnCreate: 'Creating a room starts the listener. Manage it under Manage.', pendingCount: '{count} pending',
      manageTab: 'Manage', joinTab: 'Join', listener: 'Connection listener', listenerOnline: 'Listening', listenerOffline: 'Stopped',
      listenerAddress: 'Address', port: 'Port (optional)', startListener: 'Start listener', stopListener: 'Pause listener',
      connectionMode: 'Connection method', modeTailscale: 'NAT traversal', modeOverlay: 'Virtual networking', modeCustomServer: 'Custom server', modeUnavailable: 'Not available yet', modeIpv6: 'IPv6 direct', ipv6Instructions: 'Both computers need a public IPv6 address, and the firewall here must allow the chosen port.', ipv6Field: 'This computer\'s public IPv6', ipv6None: 'This computer has no public IPv6 address, so this method cannot be used.', ipv6InviteHint: 'The host must approve each new device. Ask the host if the invitation is not accepted.', inviteReusable: 'Each new device needs your approval. Invitation availability can vary with the host version.', revokeInvite: 'Disable invitation', revokeInviteConfirm: 'Disable this invitation now? Devices already in the room keep their access.', inviteDisabled: 'Invitation disabled.', ipv6Placeholder: 'Choose an address', ipv6Temporary: ' (temporary, changes)', ipv6TemporaryHint: 'This is a temporary privacy address: it changes on reboot or after a day, and the invitation has to be sent again. The unmarked address on the same adapter is stable.', ipv6Found: 'IPv6 on this computer: {list}', ipv6Manual: 'Or type a public IPv6 address by hand', ipv6ReasonLinkLocal: 'link-local, cannot cross a network', ipv6ReasonLoopback: 'loopback', ipv6ReasonUniqueLocal: 'private', ipv6ReasonIpv4Mapped: 'IPv4-mapped', ipv6ReasonOther: 'not globally routable', ipv6ReasonInternal: 'internal interface', ipv6Check: 'Check that the router has IPv6 enabled and that this network hands out a public address.', selectIpv6Address: 'Choose this computer\'s public IPv6 address first.',
      tailscaleInstructions: 'Connect both computers to the same Tailscale network.', overlayInstructions: 'Both computers must join the same virtual network first, using virtual networking software.', interfaceField: 'Local virtual IPv4', chooseInterface: 'Choose a local virtual IPv4', refreshInterfaces: 'Refresh interfaces', interfacesUnavailable: 'No supported virtual IPv4 interfaces found. Join the same overlay network on both computers first.', selectOverlayAddress: 'Select your virtual IPv4 address first.',
      workspaceToShare: 'Workspace', chooseWorkspace: 'Choose a workspace', shareWorkspace: 'Share workspace', noWorkspaces: 'No workspaces are available.',
      hostedTitle: 'Shared workspaces', hostedEmpty: 'No workspaces are being shared.', invite: 'Invitation', copyInvite: 'Copy invitation', inviteCopied: 'Invitation copied.', copyFailed: 'Could not copy the invitation.',
      pauseSharing: 'Pause sharing', restoreSharing: 'Restore sharing', statusPaused: 'Paused',
      sharedPaused: 'Sharing is paused. Saved device pairings are retained.', sharedRestored: 'Sharing restored. Paired devices reconnect with read-only access; automatic approval is off.',
      autoReconnectFailed: 'Automatic restore did not finish: {error}. The room stays paused; resolve the problem and restore it manually.',
      pauseRoomAction: 'Pause room',
      deleteRoom: 'Delete room', confirmDeleteRoom: 'Delete this room and its saved device pairings? Workspace files and conversations are kept.',
      savedInterface: 'Use saved IPv4 ({address})', savedPort: 'Saved port: {port}', endpointHost: 'Host IPv4 address', updateEndpoint: 'Update address and reconnect',
      waitingForHost: 'Waiting for the host to restore sharing. The device pairing is still saved.',
      endpointUpdated: 'Connection settings updated. Reconnecting…', invalidEndpointAddress: 'Enter a valid host IPv4 address.',
      hostIdentityMismatch: 'The host identity does not match this pairing. Check the address. If the host identity changed, pair again using a new invitation.',
      cancel: 'Cancel',
      viewImage: 'View image', viewImageShort: 'View', viewImageLoading: 'Opening…', viewImageLoadingShort: 'Loading',
      viewImageFailed: 'The image could not be loaded. Click to retry.', viewImageFailedShort: 'Retry', viewImageRetry: 'Try again',
      viewImagePreview: 'Image preview', viewImageClose: 'Close image preview', viewImageAlt: 'Shared conversation image',
      requestsTitle: 'Pairing requests', requestsEmpty: 'No pairing requests.', requestFrom: 'Request from {label}', approve: 'Approve', reject: 'Reject',
      devicesTitle: 'Paired devices', devicesEmpty: 'No paired devices.', deviceAt: '{label} · {address}', writeAccess: 'Allow file changes', readOnly: 'Read only', writable: 'Can edit files', revoke: 'Revoke access',
      autoApproval: 'Automatic approval', autoApprovalOn: 'Automatic approval on', confirmAutoApproval: 'Enable automatic approval?',
      trustCollaborator: 'I trust this collaborator', autoApprovalExplain: 'New AI prompts from {label} will go straight to AI in this room. Pending prompts still need your approval. Model tools stay disabled.',
      autoApprovalEnabled: 'Automatic approval enabled.', autoApprovalDisabled: 'Automatic approval disabled.', promptsTitle: 'Prompts awaiting approval', promptsEmpty: 'No prompts are waiting for approval.', promptFrom: 'From {label}', promptText: 'Prompt', approvePrompt: 'Approve prompt', rejectPrompt: 'Reject prompt',
      aiApprovalWarning: 'Prompts require host approval unless automatic approval is enabled for your device. Model tools stay disabled in shared conversations.',
      joinHeading: 'Join a shared workspace', inviteField: 'Invitation', invitePlaceholder: 'Paste the invitation from the host', labelField: 'Your display name', labelPlaceholder: 'Name shown to the host', join: 'Request to join', joinedTitle: 'Your shared workspaces', joinedEmpty: 'You have not joined a workspace.',
      statusPending: 'Pending approval', statusApproved: 'Connected', statusRejected: 'Rejected', statusRevoked: 'Access revoked', statusOffline: 'Host offline', statusUnknown: 'Unknown status',
      pairingError: 'Connection error: {error}', leave: 'Leave workspace', openFiles: 'Browse files', openConversations: 'Discussions', filesHeading: 'Workspace files', rootFolder: 'Workspace root', folderPath: 'Folder path', workspaceFolders: 'Workspace folders', fileNameColumn: 'Name', fileSizeColumn: 'Size', fileModifiedColumn: 'Modified', formatLocale: 'en', emptyFolder: 'This folder is empty.', directoryLoadFailed: 'Could not load this folder.', skippedEntries: 'Skipped {count} entries that cannot be shown: links, denied or non-regular files.', newFile: 'New file', newFileName: 'File name', newFilePlaceholder: 'example.txt', fileCreated: 'File created.', invalidFileName: 'Enter a file name without path separators.',
      invalidPortRange: 'Port must be between 1024 and 65535.',
      conversationsEmpty: 'No discussions yet.', fileHeading: 'File', fileText: 'File contents', saveFile: 'Save file', fileSaved: 'File saved.', closeDetail: 'Back to shared workspaces',
      manageFiles: 'Allow rename and delete', download: 'Download', upload: 'Upload', uploadPreparing: 'Preparing {name} ({loaded}/{total})…', uploading: 'Uploading {name} ({loaded}/{total})…', transferInvalid: 'The transfer response was invalid. Please try again.', uploadCancelled: 'Upload cancelled.', downloadCancelled: 'Download cancelled.', cancelTransfer: 'Cancel', uploaded: 'Uploaded {name}.', uploadTooLarge: 'Files are limited to 500 MiB.', binaryFileHint: 'This is a binary file. Use Download to save it.', newFolder: 'New folder', folderName: 'Folder name', folderPlaceholder: 'e.g. docs', folderCreated: 'Folder created.', rename: 'Rename', renameTo: 'Rename to', renameDone: 'Renamed.', delete: 'Delete', confirmDeleteEntry: 'Delete "{name}"? This cannot be undone.', deleted: 'Deleted.', loadMore: 'Load more', fileConflict: 'The file changed on the host. Reload it, overwrite it, or save a copy.', overwrite: 'Overwrite', saveCopy: 'Save copy', copiedFile: 'Saved as {name}.', downloadDone: 'Downloaded {name}.', checksumFailed: 'The downloaded file failed its checksum.', promptWaiting: 'Waiting for the host to approve…', cancelPrompt: 'Withdraw',
      loading: 'Loading…', reload: 'Refresh', actionFailed: 'Action failed: {error}', noListenerForShare: 'Start the listener before sharing a workspace.',
      shareReady: 'Workspace shared. Send the invitation to the collaborator.', noInvite: 'Paste an invitation first.', noLabel: 'Enter a display name first.', noWorkspace: 'Choose a workspace first.',
      roleOwner: 'Host', room: 'Room', enterRoom: 'Open room', openRoomNamed: 'Open room {name}', chooseRoom: 'Choose a shared workspace to open its room.', noRooms: 'No shared workspaces yet.', roomUnavailable: 'This room is no longer available.',
      workspaceMore: 'More actions for {title}', viewFolder: 'View folder', memberOnline: 'Online', memberOffline: 'Offline', memberBackground: 'Background tab', roomPermissions: 'Your room permissions',
      allowNewConversation: 'Allow new discussions', allowChangeModel: 'Allow model changes', enabled: 'Allowed', notEnabled: 'Not allowed',
      historyShareNotice: 'Creating a room shares the existing discussions as read-only text. Later messages in the original discussions are not shared.',
      backToConversations: 'All discussions',
      historySnapshot: 'Read-only history', backToLocal: 'Return to previous chat',
      renamePerson: 'Change name', nameLabel: 'Name', renameHostTitle: 'Change host name', renameSelfTitle: 'Change your name', renameDeviceTitle: 'Change collaborator name',
      renameSelfHint: 'Messages you sent earlier will also show the new name.', renameDeviceHint: 'Messages this collaborator sent earlier will also show the new name.',
      invalidName: 'Enter a name with at most {max} characters.', nameChanged: 'Name changed.', saveName: 'Save',
      permissionEdit: 'Edit files', permissionManage: 'Rename and delete', permissionNewConversation: 'Start conversations', permissionChat: 'Speak in shared chat', permissionChangeModel: 'Change model', permissionReasoning: 'View thinking', permissionsAllowedCount: '{count} allowed',
    }
    const zh = {
      manageNetwork: '网络', manageDiagnostics: '诊断', manageActivity: '运行记录',
      manageDrawerClose: '关闭管理',
      settingsSummary: '邀请有效期、使用次数、待批数量、清理方式及自动重连',
      settingsSummaryActive: '邀请有效期：{duration} · 每个链接仅限一台设备：{single} · 待批上限：{limit} · 换码或停用时清除待批：{clear} · 退出后自动重连：{autoReconnect}',
      settingsTitle: '共享工作区',
      settingsIntro: '这里的规则适用于这台 DSH 发出的邀请。修改会自动保存，生效时间请看各项说明。',
      settingsExpiryLabel: '邀请有效期（分钟）',
      settingsExpiryHint: '填 0 表示永久有效。修改有效期后，现有邀请会从现在重新计时。已经加入的设备不受影响。',
      settingsSingleUse: '一次性邀请',
      settingsSingleUseHint: '开启后，邀请成功使用一次就失效。关闭后，同一个邀请可以继续邀请新设备。',
      settingsPendingLimit: '待批准申请上限',
      settingsPendingLimitHint: '达到上限后，新申请不再保留；调小上限不会移除已经等待的申请。',
      settingsClearPending: '换码或停用时清空待批准申请',
      settingsClearPendingHint: '默认开启。关闭后，换码或停用邀请码会保留已有待批申请，仍可手动批准或拒绝；已加入设备始终不受影响。',
      settingsAutoReconnect: '退出后自动重连',
      settingsAutoReconnectHint: '默认关闭，切换后下次完整重启 DSH 才生效。开启后只恢复退出前仍在共享的房间，已批准设备重连后为只读，新设备仍需你手动批准。手动暂停共享或暂停监听不会自动恢复；恢复失败的房间保持暂停并显示原因，可手动恢复。',
      settingsHelp: '查看此项说明', settingsSaving: '正在保存…',
      settingsRestoreDefaults: '恢复默认设置',
      settingsSaved: '设置已自动保存。', settingsRejected: '设置已在别处更新，已恢复为最新值，请重新修改。',
      settingsUnavailable: '暂时读不到这些设置。', settingsLoading: '正在读取设置…', settingsReadOnly: '当前会话只能查看这些设置。',
      settingsError: '保存失败：{error}', settingsForever: '永久有效', settingsOn: '开启', settingsOff: '关闭',
      settingsMinutes: '{minutes} 分钟', settingsHours: '{hours} 小时', settingsDays: '{days} 天',
      settingsInvalid: '有效期请填 0 到 43200 的整数分钟，待批准上限请填 1 到 32 的整数。改正前不会自动保存。',
      manageCheckIdle: '只读检查主机运行环境', manageCheckRun: '运行自检', manageCheckLoading: '检查中…', doctorCheckUpdated: '上次检查：{time}',
      manageLogOpen: '查看日志', manageLogRefresh: '刷新日志', manageLogCopy: '复制日志', manageLogCopied: '已复制',
      manageLogEmpty: '还没有日志内容。', manageCopyFailed: '当前浏览器无法复制',
      managePatchReady: '已就绪', managePatchMissing: '需要安装', managePatchUnsupported: '需要查看原因',
      managePatchChecking: '正在检测', manageDetails: '详情', manageDebugHint: '在主机保存排查信息',
      manageClose: '关闭详情', manageBack: '返回管理', managePauseWarning: '暂停后，房间会暂时断开。', manageWorking: '处理中…',
      corePatchClientAdapter: '当前 DSH 0.3 使用插件内置的共享会话适配，无需安装核心补丁。',
      sharedReadOnlyReason: '此共享对话为只读，无法发送消息。',
      newConversation: '新建对话', newConversationTitle: '新对话', allowChat: '可以在主机对话', allowReasoning: '允许查看思考过程', sharedWorkspaceBadge: '你共享的工作区', hostNameField: '主机名称', hostNamePlaceholder: '例如：书房的台式机', hostNameShown: '{name}（主机）', hostNameFallback: '主机', ipv6MoreShow: '手动填地址', ipv6MoreHide: '收起更多', tailscaleReady: '两台电脑在同一网络后，点「启动监听」即可。', debugMode: '调试模式（后台静默记录日志）', doctorTitle: '环境自检', doctorHint: '只读检查：插件版本、DSH 版本、核心补丁状态、监听与日志。', doctorRun: '立即检查', doctorPlugin: '插件', doctorDsh: 'DSH', doctorPatch: '核心补丁', doctorPatchComplete: '{installed}/{total} 个文件匹配', doctorPatchPartial: '{installed}/{total} 个文件匹配，建议重装', doctorListener: '监听', doctorListenerOff: '已停止', doctorRooms: '房间 / 已加入', doctorLog: '日志', doctorLogMissing: '还没有日志', logView: '查看最近日志', sectionExpand: '展开「{title}」', sectionCollapse: '收起「{title}」', logEmpty: '还没有日志内容。', logWriteFailed: '宿主写日志失败：{error}', logFallback: 'home 目录不可写，已改写到备用路径。', logHint: '日志在运行 DSH 的那台电脑上；浏览器打不开那个文件时，可以在这里直接看。', corePatchTitle: '核心补丁', corePatchHint: '共享对话依赖 DSH 自身的外部会话接口。补丁已随这个插件一起分发：在这台机器上装完后重启 DSH 即可。', corePatchInstall: '安装核心补丁', corePatchDone: '已安装 {count} 个文件，重启 DSH 后生效。', corePatchAlreadyCurrent: '本机本来就是最新，这次没有写入任何文件。', corePatchDoneWeb: '已安装 {count} 个文件，重启运行 DSH 的那个进程后生效。', remoteBrowserNotice: '正在用远程浏览器管理：这次会话已确认是房主身份，但不是在本机打开的。', copyManual: '这个浏览器（http）不允许自动复制，邀请码已帮你选中，按 Ctrl+C 即可。', corePatchCheck: '重新检测', corePatchInstalled: '本机已安装（{installed}/{total}），无需再装。', corePatchMissing: '尚未安装（{installed}/{total}）。', corePatchUnsupported: '这台机器装不了：{reason}', corePatchPath: 'DSH 目录：{path}', corePatchPathSource: '来自环境变量 {name}', corePatchRootField: 'DSH 安装目录（可选）', corePatchRootHint: '留空就自动查找；装在非常规位置时填这里，例如 E:\\deepseek\\DSH Desktop\\resources\\app\\dsh。', corePatchReasonNotRoot: '这个目录不是 DSH 安装目录', corePatchTried: '已查找：{paths}', corePatchReasonRootMissing: '没找到 DSH 安装目录', corePatchReasonPacked: '运行中的 DSH 打包在 app.asar 里；磁盘上那份 resources/app 只是副本，写进去不生效', corePatchReasonVersion: '只支持官方版 DSH 0.2.2-rc.5，这台不是', corePatchNative: '这台 DSH 已自带所需接口，不需要装补丁（第三方修改版不在支持范围内）。', corePatchVersionDetail: '检测到 DSH {dsh}，补丁针对 {patch}。', corePatchReasonPayload: '这个安装包没有随带补丁', debugPathHint: '日志在 $DSH_HOME/shared-workspaces-debug.log，Windows 下通常是 C:\\Users\\<你的用户名>\\.dsh\\shared-workspaces-debug.log', nativeRequired: '请更新 DSH，才能用原生聊天打开这个共享对话。', conversationUnavailable: '打不开这个对话：它可能已被移除，或这台设备已失去权限。', corePatchRequired: '这台设备的 DSH 没有外部会话接口（需要装对应版本的核心补丁），暂时打不开共享对话；浏览文件和收发消息不受影响，装好补丁重启 DSH 即可。',
      navLabel: '共享工作区', title: '共享工作区', subtitle: '通过获准的连接协作使用主机持有的工作区。',
      createRoom: '创建房间', joinRoom: '加入房间', quickCreate: '创建', quickJoin: '加入', roomList: '房间列表', overviewTab: '概览', membersTab: '成员', filesTab: '文件', roomSections: '房间内容', advancedPort: '高级选项', myHosted: '我创建的房间', myJoined: '我加入的房间', activeRoom: '共享中', startOnCreate: '创建房间时将启动监听，可在「管理」中暂停。', pendingCount: '{count} 条待处理',
      manageTab: '管理', joinTab: '加入', listener: '连接监听', listenerOnline: '正在监听', listenerOffline: '已停止',
      listenerAddress: '地址', port: '端口（可选）', startListener: '启动监听', stopListener: '暂停监听',
      connectionMode: '连接方式', modeTailscale: '内网穿透', modeOverlay: '虚拟组网', modeCustomServer: '自配置服务器', modeUnavailable: '暂未开放', modeIpv6: 'IPv6 直连', ipv6Instructions: '两台电脑都要有公网 IPv6，并且这台机器的防火墙要放行所选端口。', ipv6Field: '本机公网 IPv6', ipv6None: '这台电脑没有公网 IPv6，这个方式用不了。', ipv6InviteHint: '每台新设备均需主人批准。若邀请码无法使用，请联系主人确认。', inviteReusable: '每台新设备都需由你批准。邀请码规则可能因主机版本而异。', revokeInvite: '停用邀请码', revokeInviteConfirm: '停用后，这个邀请码立即失效；已经加入的设备不受影响。', inviteDisabled: '邀请码已停用。', ipv6Placeholder: '选择一个地址', ipv6Temporary: '（临时，会变）', ipv6TemporaryHint: '这是临时地址：重启或隔天会自动更换，届时邀请需要重新发。同一网卡上没标“临时”的那条更稳定。', ipv6Found: '本机现有 IPv6：{list}', ipv6Manual: '或手动填入公网 IPv6 地址', ipv6ReasonLinkLocal: '链路本地，不能跨网', ipv6ReasonLoopback: '回环', ipv6ReasonUniqueLocal: '私有地址', ipv6ReasonIpv4Mapped: 'IPv4 映射', ipv6ReasonOther: '不可公网路由', ipv6ReasonInternal: '内部接口', ipv6Check: '请确认路由器已开启 IPv6，且当前网络分配的是公网地址。', selectIpv6Address: '请先选择本机公网 IPv6 地址。',
      tailscaleInstructions: '先让两台电脑加入同一个 Tailscale 网络。', overlayInstructions: '两台电脑必须先加入同一个虚拟网络（使用虚拟组网软件）。', interfaceField: '本机虚拟 IPv4 地址', chooseInterface: '选择本机虚拟 IPv4 地址', refreshInterfaces: '刷新网卡', interfacesUnavailable: '没有找到支持的虚拟 IPv4 网卡。请先让两台电脑加入同一个虚拟网络。', selectOverlayAddress: '请先选择本机虚拟 IPv4 地址。',
      workspaceToShare: '工作区', chooseWorkspace: '选择工作区', shareWorkspace: '共享工作区', noWorkspaces: '没有可用的工作区。',
      hostedTitle: '已共享工作区', hostedEmpty: '当前没有共享的工作区。', invite: '邀请信息', copyInvite: '复制邀请', inviteCopied: '邀请信息已复制。', copyFailed: '无法复制邀请信息。',
      pauseSharing: '暂停共享', restoreSharing: '恢复共享', statusPaused: '已暂停',
      sharedPaused: '共享已暂停，已保存的设备配对仍保留。', sharedRestored: '共享已恢复。已配对设备以只读权限重连，自动审批已关闭。',
      autoReconnectFailed: '退出后自动重连没有成功：{error}。房间仍保持暂停，请处理问题后手动恢复。',
      pauseRoomAction: '暂停房间',
      deleteRoom: '删除房间', confirmDeleteRoom: '删除此房间和已保存的设备配对？工作区文件及对话会保留。',
      savedInterface: '使用已保存的 IPv4（{address}）', savedPort: '上次使用的端口：{port}', endpointHost: '主机 IPv4 地址', updateEndpoint: '更新地址并重连',
      waitingForHost: '等待主机恢复共享。设备配对仍保留。',
      endpointUpdated: '已更新连接设置，正在重新连接…', invalidEndpointAddress: '请输入有效的主机 IPv4 地址。',
      hostIdentityMismatch: '主机身份与此配对不符。请核对地址；若主机身份确实变更，请使用新邀请重新配对。',
      cancel: '取消',
      viewImage: '查看图片', viewImageShort: '查看', viewImageLoading: '载入中…', viewImageLoadingShort: '载入中',
      viewImageFailed: '图片加载失败，点击重试', viewImageFailedShort: '重试', viewImageRetry: '点击重试',
      viewImagePreview: '图片预览', viewImageClose: '关闭图片预览', viewImageAlt: '共享会话图片',
      requestsTitle: '配对请求', requestsEmpty: '没有配对请求。', requestFrom: '来自 {label} 的请求', approve: '批准', reject: '拒绝',
      devicesTitle: '已配对设备', devicesEmpty: '没有已配对设备。', deviceAt: '{label} · {address}', writeAccess: '允许修改文件', readOnly: '只读', writable: '可修改文件', revoke: '撤销访问',
      autoApproval: '自动审批', autoApprovalOn: '自动审批已开启', confirmAutoApproval: '开启自动审批？',
      trustCollaborator: '我信任此协作者', autoApprovalExplain: '开启后，设备「{label}」在本房间新提交的 AI 提示词会直接发送给 AI。已有待审批请求仍需手动批准，模型工具仍禁用。',
      autoApprovalEnabled: '自动审批已开启。', autoApprovalDisabled: '自动审批已关闭。', promptsTitle: '待批准的提示词', promptsEmpty: '没有待批准的提示词。', promptFrom: '来自 {label}', promptText: '提示词', approvePrompt: '批准提示词', rejectPrompt: '拒绝提示词',
      aiApprovalWarning: '提示词默认由主机审批。主机为此设备开启自动审批后，新提示词会直接发送给 AI。共享对话中的模型工具始终禁用。',
      joinHeading: '加入共享工作区', inviteField: '邀请信息', invitePlaceholder: '粘贴主机提供的邀请信息', labelField: '你的显示名称', labelPlaceholder: '显示给主机的名称', join: '申请加入', joinedTitle: '已加入的共享工作区', joinedEmpty: '你还没有加入工作区。',
      statusPending: '等待批准', statusApproved: '已连接', statusRejected: '已拒绝', statusRevoked: '访问已撤销', statusOffline: '主机离线', statusUnknown: '未知状态',
      pairingError: '连接错误：{error}', leave: '离开工作区', openFiles: '浏览文件', openConversations: '对话', filesHeading: '工作区文件', rootFolder: '工作区根目录', folderPath: '目录路径', workspaceFolders: '工作区文件夹', fileNameColumn: '名称', fileSizeColumn: '大小', fileModifiedColumn: '修改时间', formatLocale: 'zh-CN', emptyFolder: '此文件夹为空。', directoryLoadFailed: '无法读取此文件夹。', skippedEntries: '已跳过 {count} 个条目（链接、无权限或非普通文件，不会列出）。', newFile: '新建文件', newFileName: '文件名', newFilePlaceholder: '例如：说明.txt', fileCreated: '文件已创建。', invalidFileName: '请输入不带路径分隔符的文件名。',
      invalidPortRange: '端口必须介于 1024 和 65535 之间。',
      conversationsEmpty: '还没有对话。', fileHeading: '文件', fileText: '文件内容', saveFile: '保存文件', fileSaved: '文件已保存。', closeDetail: '返回共享工作区',
      manageFiles: '允许重命名和删除', download: '下载', upload: '上传', uploadPreparing: '正在准备 {name}（{loaded}/{total}）…', uploading: '正在上传 {name}（{loaded}/{total}）…', transferInvalid: '传输响应异常，请重试。', uploadCancelled: '已取消上传。', downloadCancelled: '已取消下载。', cancelTransfer: '取消', uploaded: '已上传 {name}。', uploadTooLarge: '单个文件最大 500 MiB。', binaryFileHint: '这是二进制文件，请点「下载」保存。', newFolder: '新建文件夹', folderName: '文件夹名称', folderPlaceholder: '例如：资料', folderCreated: '文件夹已创建。', rename: '重命名', renameTo: '重命名为', renameDone: '已重命名。', delete: '删除', confirmDeleteEntry: '确定删除「{name}」？无法恢复。', deleted: '已删除。', loadMore: '加载更多', fileConflict: '文件已在主机上发生变化。可以重新加载、覆盖保存或另存副本。', overwrite: '覆盖保存', saveCopy: '另存副本', copiedFile: '已另存为 {name}。', downloadDone: '已下载 {name}。', checksumFailed: '下载文件校验失败。', promptWaiting: '等待主机审批…', cancelPrompt: '撤回',
      loading: '加载中…', reload: '刷新', actionFailed: '操作失败：{error}', noListenerForShare: '请先启动监听，再共享工作区。',
      shareReady: '工作区已共享，可以把邀请信息发给协作者。', noInvite: '请先粘贴邀请信息。', noLabel: '请填写显示名称。', noWorkspace: '请先选择工作区。',
      roleOwner: '主机', room: '房间', enterRoom: '进入房间', openRoomNamed: '进入房间：{name}', chooseRoom: '选择一个共享工作区，进入对应房间。', noRooms: '暂无共享工作区。', roomUnavailable: '这个房间已不可用。',
      workspaceMore: '{title}的更多操作', viewFolder: '查看文件夹', memberOnline: '在线', memberOffline: '离线', memberBackground: '标签页在后台', roomPermissions: '我的房间权限',
      allowNewConversation: '允许新建对话', allowChangeModel: '允许改模型', enabled: '已允许', notEnabled: '未允许',
      historyShareNotice: '创建房间会共享此工作区已有对话的只读正文，原对话以后新增的消息不会自动共享。',
      backToConversations: '返回对话列表',
      historySnapshot: '只读历史', backToLocal: '返回之前的本地对话',
      renamePerson: '改名', nameLabel: '名字', renameHostTitle: '修改主机名字', renameSelfTitle: '修改我的名字', renameDeviceTitle: '修改协作者名字',
      renameSelfHint: '你之前发过的消息也会显示新名字。', renameDeviceHint: '这位协作者之前发过的消息也会显示新名字。',
      invalidName: '名字不能为空，且不能超过 {max} 个字符。', nameChanged: '名字已修改。', saveName: '保存',
      permissionEdit: '修改文件', permissionManage: '重命名和删除', permissionNewConversation: '新建对话', permissionChat: '在共享对话中发言', permissionChangeModel: '切换模型', permissionReasoning: '查看思考过程', permissionsAllowedCount: '已允许 {count} 项',
    }

    const styles = {
      page: { boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', minHeight: 0, overflowY: 'auto', padding: '0 clamp(20px, 4vw, 48px) 40px', color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-base)' },
      conversationPage: { boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'stretch', height: '100%', minHeight: 0, overflow: 'hidden', padding: 0, color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-base)' },
      body: { width: '100%', maxWidth: 960, paddingTop: 28, display: 'flex', flexDirection: 'column', gap: 20, boxSizing: 'border-box' },
      roomRow: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 0', borderBottom: '1px solid var(--dsw-alias-border-l2)' },
      manageRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, padding: '12px 0', borderBottom: '1px solid var(--dsw-alias-border-l2)' },
      manageRowMain: { display: 'flex', alignItems: 'center', gap: 12, flex: '1 1 230px', minWidth: 0 },
      manageIcon: { width: 34, height: 34, display: 'grid', placeItems: 'center', borderRadius: 9, background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-secondary)', flex: 'none' },
      manageActions: { display: 'flex', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
      manageLog: { maxHeight: 'min(54vh, 480px)', overflow: 'auto', padding: 12, borderRadius: 9, background: 'var(--dsw-alias-bg-layer-2)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 12 },
      roomName: { display: 'flex', flex: '1 1 180px', minWidth: 0, gap: 9, alignItems: 'center', fontSize: 14, overflowWrap: 'anywhere' },
      title: { margin: 0, fontSize: 20, lineHeight: '28px', fontWeight: 500 },
      selectedTab: { background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)', boxShadow: '0 1px 2px rgba(0,0,0,.08)' },
      panelTablist: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingBottom: 8, borderBottom: '1px solid var(--dsw-alias-border-l2)' },
      panelTab: { appearance: 'none', outline: 'none', border: '1px solid transparent', borderRadius: 8, padding: '7px 11px', minHeight: 34, background: 'transparent', color: 'var(--dsw-alias-label-secondary)', font: 'inherit', cursor: 'pointer' },
      panelTabSelected: { background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)' },
      panelTabKeyboardFocus: { outline: '1px solid var(--dsw-alias-state-business-primary)', outlineOffset: 1 },
      createFields: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 16 },
      dialogBody: { display: 'grid', gap: 14, gridTemplateColumns: 'minmax(0, 1fr)', overflowY: 'auto', maxHeight: 'max(96px, calc(100dvh - 244px))', overflowWrap: 'anywhere', padding: 2 },
      section: { display: 'flex', flexDirection: 'column', gap: 12 },
      sectionHeading: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: 0, fontSize: 15, lineHeight: '22px', fontWeight: 500 },
      card: { display: 'flex', flexDirection: 'column', gap: 12, padding: 16, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 12, background: 'var(--dsw-alias-bg-layer-1)' },
      permissionListing: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 1, overflow: 'hidden', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 12, background: 'var(--dsw-alias-border-l2)' },
      permissionItem: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minWidth: 0, minHeight: 46, boxSizing: 'border-box', padding: '11px 14px', background: 'var(--dsw-alias-bg-layer-1)' },
      permissionName: { minWidth: 0, color: 'var(--dsw-alias-label-primary)', fontSize: 13, lineHeight: '20px', overflowWrap: 'anywhere' },
      permissionState: { display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, flexShrink: 0, color: 'var(--dsw-alias-label-tertiary)', fontSize: 12, lineHeight: '18px', whiteSpace: 'nowrap' },
      permissionStateAllowed: { color: 'var(--dsw-alias-state-success-primary)' },
      permissionMark: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 14, height: 14, boxSizing: 'border-box', flexShrink: 0, borderRadius: '50%', border: '1px solid currentColor', fontSize: 10, fontWeight: 700, lineHeight: 1 },
      permissionMarkAllowed: { color: 'var(--dsw-alias-state-success-primary)' },
      permissionCount: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, lineHeight: '18px', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
      roomFooter: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 10, paddingTop: 12, borderTop: '1px solid var(--dsw-alias-border-l2)' },
      row: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
      spread: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
      stack: { display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 },
      label: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: 'var(--dsw-alias-label-secondary)' },
      input: { boxSizing: 'border-box', width: '100%', minWidth: 0, height: 36, padding: '0 10px', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)', font: 'inherit', fontSize: 14 },
      textarea: { boxSizing: 'border-box', width: '100%', minWidth: 0, padding: 10, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)', font: 'inherit', fontSize: 14, lineHeight: 1.55, resize: 'vertical' },
      muted: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13, lineHeight: 1.55 },
      subtle: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 12, lineHeight: 1.5 },
      warning: { padding: '10px 12px', borderRadius: 8, color: 'var(--dsw-alias-state-warn-label)', background: 'var(--dsw-alias-state-warn-tertiary)', fontSize: 13, lineHeight: 1.5 },
      error: { padding: '10px 12px', borderRadius: 8, color: 'var(--dsw-alias-state-error-primary)', background: 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent)', fontSize: 13, lineHeight: 1.5 },
      success: { padding: '10px 12px', borderRadius: 8, color: 'var(--dsw-alias-state-success-primary)', background: 'var(--dsw-alias-state-success-tertiary)', fontSize: 13, lineHeight: 1.5 },
      badge: { display: 'inline-flex', alignItems: 'center', width: 'fit-content', padding: '3px 8px', borderRadius: 999, background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-secondary)', fontSize: 12, lineHeight: '18px', whiteSpace: 'nowrap' },
      treeButton: { display: 'flex', alignItems: 'center', gap: 9, width: '100%', minHeight: 34, padding: '5px 8px', border: 0, borderRadius: 7, background: 'transparent', color: 'var(--dsw-alias-label-primary)', font: 'inherit', fontSize: 13, textAlign: 'left', cursor: 'pointer' },
      fileGrid: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(47px, 15%) minmax(86px, 30%)', alignItems: 'center', gap: 8, paddingInline: 8, boxSizing: 'border-box' },
      fileMeta: { fontSize: 12, lineHeight: 1.5, fontVariantNumeric: 'tabular-nums', color: 'var(--dsw-alias-label-secondary)' },
      fileRow: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 },
      fileMain: { flex: '1 1 auto', minWidth: 0 },
      fileActions: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 4, flex: 'none' },
      message: { padding: 12, borderRadius: 9, background: 'var(--dsw-alias-bg-layer-2)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 13, lineHeight: 1.6 },
      code: { overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 12 },
      drawerBackdrop: { position: 'fixed', top: 'var(--dsh-frame-chrome-top, var(--dsh-frame-overlay-top, 0px))', right: 0, bottom: 0, left: 0, zIndex: 1200, display: 'flex', justifyContent: 'flex-end', background: 'rgba(0,0,0,.32)' },
      drawerPanel: { boxSizing: 'border-box', width: 'min(560px, 100vw)', height: '100%', maxHeight: '100dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)', borderLeft: '1px solid var(--dsw-alias-border-l2)', boxShadow: '-12px 0 36px rgba(0,0,0,.18)', outline: 'none' },
      drawerHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '18px 20px', borderBottom: '1px solid var(--dsw-alias-border-l2)', flex: 'none' },
      drawerBody: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '16px 20px 24px', boxSizing: 'border-box' },
      settingsPage: { width: '100%', maxWidth: 760, display: 'flex', flexDirection: 'column', gap: 16, color: 'var(--dsw-alias-label-primary)' },
      settingsCard: { boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12, padding: '16px 18px', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 14, background: 'var(--dsw-alias-bg-layer-1)' },
      settingsCardHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 24 },
      settingsCardHeading: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: '1 1 auto' },
      settingsCardTitle: { margin: 0, fontSize: 16, lineHeight: '24px', fontWeight: '700', color: 'var(--dsw-alias-label-primary)', overflowWrap: 'anywhere' },
      settingsHelp: { boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', width: 18, height: 18, padding: 0, border: '1px solid var(--dsw-alias-label-tertiary)', borderRadius: '50%', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, lineHeight: 1, cursor: 'help' },
      settingsHelpMark: { display: 'block', fontSize: 12, lineHeight: '16px', pointerEvents: 'none' },
      settingsActions: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    }

    const MOTION_STYLE_ID = 'dsh-shared-workspaces-motion'
    const MOTION_CSS = `
.dsh-sw-button,
.dsh-sw-input,
.dsh-sw-control,
.dsh-sw-switch,
.dsh-sw-hit,
.dsh-sw-checkbox,
.dsh-sw-dialog {
  transition-property: background-color, border-color, color, box-shadow, filter, opacity, transform;
  transition-duration: 150ms;
  transition-timing-function: ease;
  -webkit-tap-highlight-color: transparent;
}
@media (hover: hover) and (pointer: fine) {
  .dsh-sw-button:not(:disabled):hover { filter: brightness(1.07); }
  .dsh-sw-hit:not(:disabled):hover { background-color: var(--dsw-alias-interactive-bg-hover) !important; }
  .dsh-sw-tab:hover { background-color: var(--dsw-alias-interactive-bg-hover) !important; color: var(--dsw-alias-label-primary) !important; }
  .dsh-sw-input:hover:not(:focus-within):not(:has(input:disabled)),
  .dsh-sw-control:hover:not(:disabled):not(:focus) {
    border-color: var(--dsw-alias-state-business-primary);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
  }
  .dsh-sw-switch:not(:disabled):hover {
    filter: brightness(1.1);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
  }
  .dsh-sw-checkbox:not(:disabled):hover {
    outline: 3px solid color-mix(in srgb, var(--dsw-alias-state-business-primary) 18%, transparent);
    outline-offset: 1px;
  }
}
.dsh-sw-button:not(:disabled):active { transform: translateY(1px) scale(.985); filter: brightness(.95); }
.dsh-sw-hit:not(:disabled):active {
  background-color: var(--dsw-alias-interactive-bg-active, var(--dsw-alias-interactive-bg-hover)) !important;
  transform: translateY(1px) scale(.985);
}
.dsh-sw-tab:not(:disabled):active { transform: translateY(1px) scale(.985); }
.dsh-sw-switch:not(:disabled):active { transform: scale(.96); }
.dsh-sw-menu { animation: dsh-sw-pop-in 140ms ease-out both; transform-origin: top left; }
.dsh-sw-dialog { animation: dsh-sw-dialog-in 150ms ease-out both; }
@keyframes dsh-sw-pop-in {
  from { opacity: 0; transform: translateY(-4px) scale(.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes dsh-sw-dialog-in {
  from { opacity: 0; transform: translateY(6px) scale(.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-sw-button,
  .dsh-sw-input,
  .dsh-sw-control,
  .dsh-sw-switch,
  .dsh-sw-hit,
  .dsh-sw-checkbox,
  .dsh-sw-dialog,
  .dsh-sw-menu {
    transition: none !important;
    animation: none !important;
  }
  .dsh-sw-button:not(:disabled):active,
  .dsh-sw-hit:not(:disabled):active,
  .dsh-sw-tab:not(:disabled):active,
  .dsh-sw-switch:not(:disabled):active {
    transform: none !important;
  }
}
`
    function installInteractionMotion() {
      const doc = typeof document === 'undefined' ? null : document
      if (!doc || typeof doc.createElement !== 'function') return () => {}
      let style = typeof doc.getElementById === 'function' ? doc.getElementById(MOTION_STYLE_ID) : null
      const created = !style
      if (!style) {
        style = doc.createElement('style')
        style.id = MOTION_STYLE_ID
        style.textContent = MOTION_CSS
        const parent = doc.head || doc.body || doc.documentElement
        if (!parent || typeof parent.appendChild !== 'function') return () => {}
        parent.appendChild(style)
      }
      return () => { if (created) { if (typeof style.remove === 'function') style.remove(); else style.parentNode?.removeChild?.(style) } }
    }

    // Shared conversations are read-only, so their original images are never sent with composer
    // previews. Only durable originals above this limit wait for an explicit click. Everything else
    // stays with the native gallery, including automatically loading local previews.
    const DEFERRED_IMAGE_LIMIT = 6 * 1024 * 1024
    const SHARED_IMAGE_SLOTS = [
      'conversation.chat.user.images',
      'conversation.chat.message.images',
      'conversation.trajectory.images',
      'tool.call.images',
    ]

    function isDeferredSharedImage(image) {
      return Boolean(image && typeof image === 'object' && 'attachment' in image
        && Number.isFinite(image.attachment?.bytes) && image.attachment.bytes > DEFERRED_IMAGE_LIMIT)
    }

    function DeferredSharedImage({ image, loadImage, variant, t }) {
      const [view, setView] = useState({ phase: 'idle', src: null, open: false })
      const alive = useRef(true)
      const opening = useRef(false)
      useEffect(() => {
        alive.current = true
        return () => { alive.current = false }
      }, [])
      const close = useCallback(() => {
        setView(current => current.src ? { ...current, open: false } : current)
      }, [])
      const attachment = image.attachment
      const size = formatBytes(attachment.bytes)
      const loading = view.phase === 'loading'
      const failed = view.phase === 'error'
      const compact = variant !== 'single'
      const tiny = variant === 'thumbnail'

      async function open() {
        if (opening.current) return
        if (view.src) {
          setView(current => current.src ? { ...current, open: true } : current)
          return
        }
        opening.current = true
        setView(current => ({ ...current, phase: 'loading' }))
        try {
          const src = await loadImage(attachment)
          if (typeof src !== 'string' || src.length === 0) throw new Error('image source missing')
          if (alive.current) setView({ phase: 'ready', src, open: true })
        } catch {
          if (alive.current) setView(current => ({ ...current, phase: 'error', open: false }))
        } finally {
          opening.current = false
        }
      }

      const label = failed ? t('viewImageFailed') : loading ? t('viewImageLoading') : `${t('viewImage')} · ${size}`
      const main = failed ? (compact ? t('viewImageFailedShort') : t('viewImageFailed'))
        : loading ? (tiny ? t('viewImageLoadingShort') : t('viewImageLoading'))
        : tiny ? t('viewImageShort') : t('viewImage')
      const detail = tiny ? null : failed ? (compact ? t('viewImageRetry') : null) : loading ? null : size
      const dimensions = tiny ? 48 : 64
      const style = compact ? {
        width: dimensions, height: dimensions, minWidth: dimensions, minHeight: dimensions,
        flex: '0 0 auto', boxSizing: 'border-box', flexDirection: 'column', gap: 1,
        padding: tiny ? '4px 2px' : '5px 3px', overflow: 'hidden', whiteSpace: 'normal', textAlign: 'center',
        fontSize: tiny ? 10 : 12, lineHeight: tiny ? '13px' : '16px',
        borderRadius: 'var(--dsw-radius-xl)',
        ...(failed ? { color: 'var(--dsw-alias-state-error-primary)' } : {}),
      } : {
        minHeight: 36, height: 'auto', maxWidth: '100%', padding: '6px 12px', gap: 6, whiteSpace: 'nowrap',
        ...(failed ? { color: 'var(--dsw-alias-state-error-primary)' } : {}),
      }

      return h(React.Fragment, null,
        h(NativeButton, {
          variant: 'outline', size: 'sm', disabled: loading, style, className: 'dsh-sw-button',
          title: label, 'aria-label': label, 'aria-busy': loading || undefined,
          onClick: () => { void open() },
        }, h('span', { key: 'main' }, main),
        detail ? h('span', { key: 'detail', style: { fontSize: compact ? 10 : 12, lineHeight: '14px', whiteSpace: 'nowrap' } }, detail) : null),
        view.open && view.src ? h(ImageLightbox, {
          src: view.src,
          alt: image.label || attachment.name || t('viewImageAlt'),
          labels: { dialog: t('viewImagePreview'), close: t('viewImageClose') },
          onClose: close,
        }) : null)
    }

    function SharedImageGallery({ images, loadImage, align, compact, thumbnail, renderFactorySlot, t }) {
      const variant = thumbnail ? 'thumbnail' : compact || images.length > 1 ? 'tile' : 'single'
      const items = []
      let index = 0
      while (index < images.length) {
        const start = index
        const image = images[index]
        if (isDeferredSharedImage(image)) {
          items.push(h(DeferredSharedImage, {
            key: `deferred:${image.attachment.attachmentId ?? start}:${start}`,
            image, loadImage, variant, t,
          }))
          index += 1
          continue
        }
        // Keep each run of ordinary images together in the native gallery so its wrapping, drag
        // and context-menu behavior stays intact when a thread mixes small and large pictures.
        const group = []
        while (index < images.length && !isDeferredSharedImage(images[index])) {
          group.push(images[index])
          index += 1
        }
        items.push(h(React.Fragment, { key: `native:${group[0]?.attachment?.attachmentId ?? 'preview'}:${start}` },
          renderFactorySlot('conversation.images.content', {
            images: group, loadImage, align, compact: true,
            ...(thumbnail === undefined ? {} : { thumbnail }),
          })))
      }
      const style = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, maxWidth: '100%' }
      if (align === 'end') Object.assign(style, { justifyContent: 'flex-end', alignSelf: 'flex-end' })
      else if (align === 'start') Object.assign(style, { justifyContent: 'flex-start', alignSelf: 'flex-start' })
      return h('div', { style }, items)
    }

    function DeferredSharedImages({ shared, images, loadImage, align, compact, thumbnail, renderFactorySlot, t }) {
      if (!shared || !Array.isArray(images) || !images.some(isDeferredSharedImage)) {
        return renderFactorySlot('conversation.images.content', {
          images, loadImage, align,
          ...(compact === undefined ? {} : { compact }),
          ...(thumbnail === undefined ? {} : { thumbnail }),
        })
      }
      return h(SharedImageGallery, { images, loadImage, align, compact, thumbnail, renderFactorySlot, t })
    }

    function callControl(action, fields, signal, options) {
      // Anything slower than half a second is worth a line in the debug log: without numbers a
      // "it feels laggy" report can only be answered with guesses.
      const started = typeof performance?.now === 'function' ? performance.now() : Date.now()
      const finish = () => {
        const ms = Math.round((typeof performance?.now === 'function' ? performance.now() : Date.now()) - started)
        if (ms >= 500) logDebug('control:slow', { action, ms })
      }
      return fetch(API_PATH, {
        method: 'POST',
        signal,
        ...(options?.keepalive === true ? { keepalive: true } : {}),
        headers: { 'Content-Type': 'application/json', [API_MARKER]: '1' },
        body: JSON.stringify({ action, ...(fields || {}) }),
      }).then(async response => {
        let payload
        try { payload = await response.json() } catch { payload = null }
        if (!response.ok) throw Object.assign(new Error(typeof payload?.error === 'string' ? payload.error : `HTTP ${response.status}`), { status: response.status })
        if (payload?.ok === false) throw new Error(typeof payload.error === 'string' ? payload.error : 'Request failed')
        return payload?.ok === true ? payload.data : (payload?.data ?? payload)
      }).finally(finish)
    }

    function parseSseBlock(block) {
      const data = []
      for (const raw of String(block).split(/\r?\n/)) {
        if (!raw || raw.startsWith(':')) continue
        const colon = raw.indexOf(':')
        const field = colon < 0 ? raw : raw.slice(0, colon)
        let value = colon < 0 ? '' : raw.slice(colon + 1)
        if (value.startsWith(' ')) value = value.slice(1)
        if (field === 'data') data.push(value)
      }
      if (data.length === 0) return null
      try {
        const frame = JSON.parse(data.join('\n'))
        return frame && typeof frame === 'object' ? frame : null
      } catch {
        return null
      }
    }

    async function* streamControl(action, fields, signal) {
      const response = await fetch(API_PATH, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json', [API_MARKER]: '1', Accept: 'text/event-stream' },
        body: JSON.stringify({ action, ...(fields || {}) }),
      })
      if (!response.ok) {
        let payload = null
        try { payload = await response.json() } catch { /* non-JSON error body */ }
        throw Object.assign(new Error(typeof payload?.error === 'string' ? payload.error : `HTTP ${response.status}`), { status: response.status })
      }
      const type = String(response.headers.get('content-type') || '').toLowerCase()
      if (!type.startsWith('text/event-stream') || !response.body?.getReader) {
        throw new Error('Streaming response is unavailable.')
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
          let index
          while ((index = buffer.indexOf('\n\n')) >= 0) {
            const block = buffer.slice(0, index)
            buffer = buffer.slice(index + 2)
            const frame = parseSseBlock(block)
            if (frame) yield frame
          }
        }
        buffer += decoder.decode().replace(/\r\n/g, '\n')
        if (buffer.trim()) {
          const frame = parseSseBlock(buffer)
          if (frame) yield frame
        }
      } finally {
        try { await reader.cancel() } catch { /* already closed */ }
      }
    }

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    const permissionLabels = { edit: 'writeAccess', manage: 'manageFiles', newConversation: 'allowNewConversation', chat: 'allowChat', changeModel: 'allowChangeModel', reasoning: 'allowReasoning' }
    const permissionSummaryLabels = { edit: 'permissionEdit', manage: 'permissionManage', newConversation: 'permissionNewConversation', chat: 'permissionChat', changeModel: 'permissionChangeModel', reasoning: 'permissionReasoning' }
    const ownerPermissions = { edit: true, manage: true, newConversation: true, chat: true, changeModel: true, reasoning: true }
    const roomPermissions = permissions => Object.fromEntries(Object.keys(permissionLabels).map(key => [key, permissions?.[key] === true]))
    const list = value => Array.isArray(value) ? value : []
    // The room answers with the owner's real routes; anything else is an empty menu.
    const modelSnapshot = value => ({ groups: list(value?.groups), current: value?.current ?? null })
    const noopSubscribe = () => () => {}
    const joinWorkspacePath = (folder, name) => folder ? `${folder.replace(/\/+$/, '')}/${name}` : name
    const formatBytes = size => {
      if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) return '—'
      const units = ['B', 'KiB', 'MiB', 'GiB']
      let unit = 0
      let value = size
      while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1 }
      return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`
    }
    function bytesToBase64(bytes) {
      let binary = ''
      const step = 0x8000
      for (let index = 0; index < bytes.length; index += step) {
        binary += String.fromCharCode(...bytes.subarray(index, index + step))
      }
      return btoa(binary)
    }
    function base64ToBytes(data) {
      const binary = atob(data)
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      return bytes
    }
    function createSha256() {
      const constants = new Uint32Array([
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
      ])
      const rotr = (value, bits) => (value >>> bits) | (value << (32 - bits))
      let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a
      let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19
      const words = new Uint32Array(64)
      const block = new Uint8Array(64)
      let blockLength = 0
      let length = 0
      let finished = null
      function compress(view, offset) {
        for (let index = 0; index < 16; index += 1) words[index] = view.getUint32(offset + index * 4, false)
        for (let index = 16; index < 64; index += 1) {
          const x = words[index - 15]
          const y = words[index - 2]
          const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)
          const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10)
          words[index] = (words[index - 16] + s0 + words[index - 7] + s1) >>> 0
        }
        let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7
        for (let index = 0; index < 64; index += 1) {
          const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
          const ch = (e & f) ^ (~e & g)
          const temp1 = (h + s1 + ch + constants[index] + words[index]) >>> 0
          const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
          const maj = (a & b) ^ (a & c) ^ (b & c)
          const temp2 = (s0 + maj) >>> 0
          h = g; g = f; f = e; e = (d + temp1) >>> 0
          d = c; c = b; b = a; a = (temp1 + temp2) >>> 0
        }
        h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0
        h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0
      }
      function update(data) {
        if (finished) throw new Error('SHA-256 is already finalized.')
        const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
        length += bytes.length
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        let offset = 0
        if (blockLength > 0) {
          const count = Math.min(64 - blockLength, bytes.length)
          block.set(bytes.subarray(0, count), blockLength)
          blockLength += count
          offset = count
          if (blockLength === 64) {
            compress(new DataView(block.buffer), 0)
            blockLength = 0
          }
        }
        while (offset + 64 <= bytes.length) {
          compress(view, offset)
          offset += 64
        }
        if (offset < bytes.length) {
          block.set(bytes.subarray(offset), blockLength)
          blockLength += bytes.length - offset
        }
        return api
      }
      function digest() {
        if (finished) return finished
        const paddedLength = blockLength < 56 ? 64 : 128
        const padded = new Uint8Array(paddedLength)
        padded.set(block.subarray(0, blockLength))
        padded[blockLength] = 0x80
        const view = new DataView(padded.buffer)
        const bitLength = length * 8
        view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false)
        view.setUint32(paddedLength - 4, bitLength >>> 0, false)
        compress(view, 0)
        if (paddedLength === 128) compress(view, 64)
        finished = [h0, h1, h2, h3, h4, h5, h6, h7].map(value => value.toString(16).padStart(8, '0')).join('')
        return finished
      }
      const api = { update, digest }
      return api
    }
    function sha256Fallback(bytes) {
      return createSha256().update(bytes).digest()
    }
    async function sha256Hex(bytes) {
      try {
        if (globalThis.crypto?.subtle?.digest) {
          const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
          return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
        }
      } catch { /* insecure remote browser: fall through to the local implementation */ }
      return sha256Fallback(bytes)
    }
    const roomRows = state => [
      ...state.hosted.map(share => ({ ...share, role: 'owner', state: share.paused ? 'paused' : 'approved', permissions: ownerPermissions })),
      ...state.joined.map(share => ({ ...share, role: 'collaborator', permissions: roomPermissions(share.permissions) })),
    ]
    const findRoom = (state, id) => roomRows(state).find(room => room.id === id)

    function roomStore() {
      let snapshot = { listening: null, hosted: [], joined: [], requests: [], devices: [], prompts: [], readMarks: [], error: '', remote: false }
      // The panel polls every three seconds. Returning a fresh object each time re-rendered every
      // subscriber (and re-ran their effects) even when nothing had changed, which is what made a
      // click feel sticky. The key is the cheapest honest way to say "identical".
      let stateKey = ''
      let navigation = { shareId: null, view: 'setup' }
      let indexes = new Map()
      const indexLoads = new Map()
      const stateListeners = new Set(), stateObservers = new Set(), navigationListeners = new Set(), indexListeners = new Set()
      let timer
      let live = true, pending, revision = 0, disposed = false
      const notify = listeners => { for (const notifyOne of listeners) notifyOne() }
      const subscribe = (listeners, listener) => { listeners.add(listener); return () => listeners.delete(listener) }
      const setIndex = (id, entry) => { indexes = new Map(indexes).set(id, entry); notify(indexListeners) }
      const canRead = id => !snapshot.error && findRoom(snapshot, id)?.state === 'approved'
      const revisionFor = id => findRoom(snapshot, id)?.catalogRevision
      const isAccessError = error => error?.status === 403 || error?.status === 404
      function invalidateIfDenied(id, error) {
        if (!isAccessError(error)) return false
        purge(id)
        void refresh(true)
        return true
      }
      const purge = id => {
        if (indexes.has(id)) { indexes = new Map(indexes); indexes.delete(id); notify(indexListeners) }
        indexLoads.delete(id)
      }
      const keyOfState = value => JSON.stringify([value.listening, value.hosted, value.joined, value.requests,
        value.devices, value.prompts, value.readMarks, value.error ?? '', value.remote === true])

      const applyState = next => {
        const key = keyOfState(next)
        if (key === stateKey) return
        stateKey = key
        snapshot = next
        for (const id of [...indexes.keys()]) {
          const room = findRoom(next, id)
          if (!room || room.state === 'paused' || room.state === 'revoked' || room.state === 'rejected') purge(id)
        }
        // A revoked, paused, or removed room must not leave the panel on a dead share. A failed
        // state poll is not evidence of that: `canRead` also fails while `snapshot.error` is set,
        // and ejecting the reader on one dropped request is worse than keeping the stale view.
        if (navigation.shareId !== null && !snapshot.error && !canRead(navigation.shareId)) {
          navigation = { shareId: null, view: 'room' }
          notify(navigationListeners)
        }
        notify(stateListeners)
        notify(stateObservers)
      }
      function readIndex(current, id) {
        const entry = current.get(id)
        const revision = revisionFor(id)
        return canRead(id) && entry?.revision === revision ? entry : undefined
      }
      function refresh(fresh = false) {
        if (disposed) return Promise.resolve()
        if (pending && !fresh) return pending
        const stamp = ++revision
        const job = callControl('state').then(data => {
          if (disposed || stamp !== revision) return
          applyState({ listening: data?.listening ?? null, hosted: list(data?.hosted), joined: list(data?.joined),
            requests: list(data?.requests), devices: list(data?.devices), prompts: list(data?.prompts),
            readMarks: list(data?.readMarks), error: '', remote: data?.remote === true })
        }).catch(error => {
          if (disposed || stamp !== revision) return
          applyState({ ...snapshot, error: messageOf(error) })
        }).finally(() => { if (pending === job) pending = undefined })
        pending = job
        return job
      }
      function startTimer() {
        if (!live || timer || !stateListeners.size) return
        void refresh()
        timer = window.setInterval(() => { void refresh() }, 3000)
      }
      function stopTimer() {
        if (!timer) return
        window.clearInterval(timer)
        timer = undefined
      }
      /**
       * Pause or resume host polling for this tab. A hidden tab is throttled by the browser anyway,
       * and a second tab would duplicate every request, so only one visible tab polls.
       */
      function setLive(value) {
        const next = value !== false
        if (next === live) { startTimer(); return }
        live = next
        if (!live) stopTimer()
        else startTimer()
      }
      function subscribeState(listener) {
        const unsubscribe = subscribe(stateListeners, listener)
        startTimer()
        return () => { unsubscribe(); if (!stateListeners.size) stopTimer() }
      }
      // Presence needs to hear about new snapshots without keeping the three-second room poll
      // alive after its panel closes. Passive observers never start or extend the timer.
      function observeState(listener) {
        return subscribe(stateObservers, listener)
      }
      function loadIndex(id, fresh = false) {
        if (!canRead(id)) return Promise.resolve()
        const revision = revisionFor(id)
        const pending = indexLoads.get(id)
        if (pending && pending.revision === revision) return pending.job
        const current = readIndex(indexes, id)
        if (!fresh && revision !== undefined && current?.items) return Promise.resolve(current.items)
        setIndex(id, { items: current?.items, revision, loading: true })
        const request = { revision }
        const currentRequest = () => indexLoads.get(id) === request
        const job = callControl('conversations', { shareId: id }).then(data => {
          if (!currentRequest() || !canRead(id) || revisionFor(id) !== revision) return
          const items = list(data)
          setIndex(id, { items, revision })
          return items
        }).catch(error => {
          if (!currentRequest()) return
          if (invalidateIfDenied(id, error)) setIndex(id, { revision, error: messageOf(error) })
          else if (canRead(id)) setIndex(id, { revision, items: current?.items, error: messageOf(error) })
        }).finally(() => {
          if (!currentRequest()) return
          indexLoads.delete(id)
          if (indexes.get(id)?.loading) setIndex(id, { revision, items: current?.items })
        })
        request.job = job
        indexLoads.set(id, request)
        return job
      }
      // Shared conversations are always read as native pages: the old plain-message pipeline only
      // fed the self-drawn panel that no longer exists.
      async function readConversation(shareId, conversationId, cursor, signal) {
        signal?.throwIfAborted()
        if (!canRead(shareId)) return null
        const revision = revisionFor(shareId)
        let page
        try {
          page = await callControl('conversation', { shareId, conversationId, native: true, ...(cursor == null ? {} : { cursor }) }, signal)
        } catch (error) {
          invalidateIfDenied(shareId, error)
          throw error
        }
        signal?.throwIfAborted()
        if (disposed || !canRead(shareId)) return null
        if (page?.history === true && revisionFor(shareId) !== revision) {
          // The room's catalog changed under us; re-ask once with the fresh revision.
          return readConversation(shareId, conversationId, cursor, signal)
        }
        return page
      }
      return {
        getState: () => snapshot, subscribeState, observeState, refresh, setLive,
        // Primitive getter for sidebar badges: the row only re-renders when this boolean flips,
        // instead of on every long-poll snapshot that the panel writes.
        isSessionShared(sessionId, workspaceId) {
          return (snapshot.hosted ?? []).some(share => Array.isArray(share.sessionIds) && share.sessionIds.length > 0
            ? share.sessionIds.includes(sessionId)
            : share.workspaceId !== undefined && share.workspaceId === workspaceId)
        },
        getNavigation: () => navigation, subscribeNavigation: listener => subscribe(navigationListeners, listener),
        navigate(value) { navigation = value; notify(navigationListeners) },
        getIndexes: () => indexes, subscribeIndexes: listener => subscribe(indexListeners, listener),
        canRead, readIndex, loadIndex, readConversation,
        purge, invalidateIfDenied,
      upsertHosted(share) {
          revision++
          applyState({ ...snapshot, hosted: [...snapshot.hosted.filter(item => item.id !== share.id), { ...snapshot.hosted.find(item => item.id === share.id), ...share }] })
        },
        upsertJoined(share) {
          revision++
          applyState({ ...snapshot, joined: [...snapshot.joined.filter(item => item.id !== share.id), share] })
        },
        remove(id) {
          revision++
          purge(id)
          applyState({ ...snapshot, hosted: snapshot.hosted.filter(item => item.id !== id), joined: snapshot.joined.filter(item => item.id !== id) })
          if (navigation.shareId === id) {
            navigation = { shareId: null, view: 'room' }
            notify(navigationListeners)
          }
        },
        dispose() {
          disposed = true
          window.clearInterval(timer)
          indexes.clear()
          indexLoads.clear()
          stateListeners.clear()
          stateObservers.clear()
          navigationListeners.clear()
          indexListeners.clear()
        },
      }
    }
    const rooms = roomStore()
    // Presence belongs to this open page, not to ordinary status or room requests. Each page has
    // its own lease, so closing one tab cannot take another tab offline, while a page that is gone
    // stops being counted as soon as its lease ends. Background pages keep a longer lease because
    // browsers throttle their timers. Leaving is announced explicitly and never unpairs a device.
    function pagePresence() {
      const clientId = `page-${crypto.randomUUID()}`
      const heartbeatMs = 5_000
      let pageVisible = document.visibilityState !== 'hidden'
      let joinedKey
      let timer
      let unsubscribe
      let stopped = false
      const approvedJoined = () => list(rooms.getState().joined)
        .filter(entry => entry.state === 'approved').map(entry => entry.id)
      function send(leave = false, keepalive = false) {
        const fields = { clientId, visible: !leave && pageVisible, ...(leave ? { leave: true } : {}) }
        for (const shareId of approvedJoined()) {
          void callControl('presence', { shareId, ...fields }, undefined, keepalive ? { keepalive: true } : undefined).catch(() => {})
        }
      }
      function updateRooms() {
        if (stopped) return
        const next = approvedJoined().join(',')
        if (next === joinedKey) return
        joinedKey = next
        // A newly approved room starts reporting immediately. A removed or revoked room is already
        // excluded by the host, so only the remaining approved leases need a heartbeat.
        send()
      }
      function visibilityChanged() {
        const next = document.visibilityState !== 'hidden'
        if (next === pageVisible) return
        pageVisible = next
        send()
        if (pageVisible) void rooms.refresh()
      }
      function pageHidden() { send(true, true) }
      function pageShown() {
        pageVisible = document.visibilityState !== 'hidden'
        send()
        void rooms.refresh()
      }
      return {
        start() {
          if (stopped || timer !== undefined) return
          document.addEventListener('visibilitychange', visibilityChanged)
          window.addEventListener('pagehide', pageHidden)
          window.addEventListener('pageshow', pageShown)
          unsubscribe = rooms.observeState(updateRooms)
          updateRooms()
          void rooms.refresh()
          timer = window.setInterval(() => { if (!stopped) send() }, heartbeatMs)
        },
        stop() {
          if (stopped) return
          stopped = true
          window.clearInterval(timer)
          unsubscribe?.()
          document.removeEventListener('visibilitychange', visibilityChanged)
          window.removeEventListener('pagehide', pageHidden)
          window.removeEventListener('pageshow', pageShown)
          send(true, true)
        },
      }
    }
    const sidebarSetupListeners = new Set()
    let sidebarSetupRequest = null
    function requestSidebarSetup(kind, shareId = null) {
      sidebarSetupRequest = { kind, shareId, id: (sidebarSetupRequest?.id ?? 0) + 1 }
      for (const listener of sidebarSetupListeners) listener()
    }
    function subscribeSidebarSetup(listener) {
      sidebarSetupListeners.add(listener)
      return () => sidebarSetupListeners.delete(listener)
    }
    const getSidebarSetupRequest = () => sidebarSetupRequest
    function consumeSidebarSetupRequest(id) {
      if (sidebarSetupRequest?.id !== id) return
      sidebarSetupRequest = null
      for (const listener of sidebarSetupListeners) listener()
    }
    async function pauseHostedRoom(shareId) {
      const share = rooms.getState().hosted.find(item => item.id === shareId)
      if (!share) return
      try {
        const result = await callControl('pause', { shareId })
        rooms.upsertHosted({ ...share, ...result, paused: true })
        await rooms.refresh(true)
      } catch (error) {
        console.warn('[shared-workspaces] pause room failed:', messageOf(error))
      }
    }
    function nativePageFromResponse(response) {
      if (!response || !Array.isArray(response.entries) || typeof response.hasMore !== 'boolean'
        || (response.hasMore && typeof response.nextCursor !== 'string')) {
        throw new Error('The host did not return a native conversation page.')
      }
      return {
        entries: response.entries,
        hasMore: response.hasMore,
        nextCursor: response.nextCursor ?? null,
        running: response.running === true,
      }
    }

    function mergeNativePages(older, current) {
      const merged = []
      let left = 0, right = 0
      while (left < older.length || right < current.length) {
        const previous = older[left]
        const next = current[right]
        if (previous && next && previous.event.seq === next.event.seq) {
          const start = previous.sharedOffset ?? 0
          const end = previous.sharedEnd ?? Number.POSITIVE_INFINITY
          const nextStart = next.sharedOffset ?? 0
          const nextEnd = next.sharedEnd ?? Number.POSITIVE_INFINITY
          if (previous.event.type !== next.event.type) {
            throw new Error('Native conversation pages contain incompatible message fragments.')
          }
          if (start === nextStart && end === nextEnd) {
            merged.push(previous)
            left++; right++
            continue
          }
          if (end !== nextStart) throw new Error('Overlapping native conversation fragments are not contiguous.')
          const data = previous.event.data
          const nextData = next.event.data
          const content = previous.event.type === 'user/message' ? data.content : data.message.content
          const nextContent = next.event.type === 'user/message' ? nextData.content : nextData.message.content
          const text = `${content.map(part => part.text ?? '').join('')}${nextContent.map(part => part.text ?? '').join('')}`
          const event = previous.event.type === 'user/message'
            ? { ...previous.event, data: { ...data, content: [{ type: 'text', text }] } }
            : { ...previous.event, data: { ...data, message: { ...data.message, content: [{ type: 'text', text }] } } }
          merged.push({ type: 'event', event, sharedOffset: start, sharedEnd: nextEnd })
          left++; right++
          continue
        }
        if (!next || (previous && previous.event.seq < next.event.seq)) {
          merged.push(previous); left++
        } else {
          merged.push(next); right++
        }
      }
      return merged
    }

    // DSH 0.3 moved the old client-side registerExternalSession API out of the runtime and
    // packaged its libraries inside app.asar. Install the same external-session surface on the
    // live ClientSessions service at runtime instead of patching app.asar.
    const dsh03 = {
      external: new Map(),
      sessionsRaw: null,
      workspaceRaw: null,
      modelDirectoriesRaw: null,
      remoteAccessRaw: null,
      listOverlay: null,
      translate: key => key,
      // DSH 0.4 stages ordinary image drafts on the Host before prompting. Shared conversations
      // own their pictures on the other computer, so their receipts stay in this bounded map
      // until the prompt bridge has actually handed the bytes to the owner.
      imageReceipts: new Map(),
      imageReceiptSequence: 0,
    }
    const EXTERNAL_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
    const EXTERNAL_IMAGE_MAX_BYTES = 32 * 1024 * 1024
    const EXTERNAL_IMAGE_BUDGET_CHARS = 64 * 1024 * 1024
    const EXTERNAL_IMAGE_LIMITS = Object.freeze({
      maxImageBytes: EXTERNAL_IMAGE_MAX_BYTES,
      maxImagesPerMessage: 4,
      maxMessageImageBytes: EXTERNAL_IMAGE_MAX_BYTES,
      mediaTypes: Object.freeze([...EXTERNAL_IMAGE_TYPES]),
    })
    const dsh03AccessDenied = Object.freeze({ getSnapshot: () => false, subscribe: () => () => {} })
    const dsh03AccessAllowed = Object.freeze({ getSnapshot: () => true, subscribe: () => () => {} })

    function rememberExternalImage(sessionId, bytes, mediaType, name) {
      const receiptId = `dsh-sw-image-${Date.now().toString(36)}-${++dsh03.imageReceiptSequence}`
      dsh03.imageReceipts.set(receiptId, {
        sessionId, mediaType, data: bytesToBase64(bytes),
        ...(typeof name === 'string' && name.length > 0 && name.length <= 1024 ? { name } : {}),
      })
      let retained = 0
      for (const entry of dsh03.imageReceipts.values()) retained += entry.data.length
      while (dsh03.imageReceipts.size > 1 && (retained > EXTERNAL_IMAGE_BUDGET_CHARS || dsh03.imageReceipts.size > 256)) {
        const oldest = dsh03.imageReceipts.keys().next().value
        retained -= dsh03.imageReceipts.get(oldest).data.length
        dsh03.imageReceipts.delete(oldest)
      }
      return receiptId
    }

    function externalImageReceipt(receiptId, sessionId) {
      if (typeof receiptId !== 'string') return undefined
      const entry = dsh03.imageReceipts.get(receiptId)
      return entry?.sessionId === sessionId ? entry : undefined
    }

    const EMPTY_EXTERNAL_RETAIN = Object.freeze({
      referenceCount: 0,
      retainedBy: Object.freeze(Object.assign(Object.create(null), {})),
    })

    function unwrapDshService(value) {
      if (!value) return value
      try {
        const cordis = require('@deepseek-ai/cordis')
        const original = cordis?.symbols?.original
        return original && value[original] ? value[original] : value
      } catch {
        return value
      }
    }

    function freezeDshCounts(counts) {
      const next = Object.create(null)
      for (const key of Object.keys(counts)) if (counts[key] > 0) next[key] = counts[key]
      return Object.freeze(next)
    }

    function shiftDshRetention(info, use, delta) {
      const referenceCount = info.referenceCount + delta
      if (referenceCount === 0) return EMPTY_EXTERNAL_RETAIN
      const retainedBy = { ...info.retainedBy }
      const sourceCount = (retainedBy[use.source] ?? 0) + delta
      if (sourceCount > 0) retainedBy[use.source] = sourceCount
      else delete retainedBy[use.source]
      const facets = { ...(info.retainedFacets ?? {}) }
      for (const facet of use.facets) {
        const count = (facets[facet] ?? 0) + delta
        if (count > 0) facets[facet] = count
        else delete facets[facet]
      }
      const connectionCount = (info.connectionCount ?? 0) + (use.connected ? delta : 0)
      const next = { referenceCount, retainedBy: freezeDshCounts(retainedBy) }
      if (Object.keys(facets).length > 0) next.retainedFacets = Object.freeze(facets)
      if (connectionCount > 0) next.connectionCount = connectionCount
      return Object.freeze(next)
    }

    function heldDshFacets(facets) {
      if (!facets || typeof facets !== 'object') return []
      return Object.keys(facets).filter(key => facets[key] === true)
    }

    function externalFailureOf(error, fallback = 'Shared conversation unavailable.') {
      const code = typeof error?.code === 'string' && error.code ? error.code : 'gateway/internal'
      const message = typeof error?.message === 'string' && error.message
        ? error.message : (error === undefined || error === null ? fallback : String(error))
      return { code, message, details: {} }
    }

    function externalReadOnlyFailure() {
      return { ok: false, error: { code: 'session/not-found', message: 'This shared conversation action is unavailable.' } }
    }

    function createExternalRequestId() {
      try {
        if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
      } catch { /* fall through */ }
      return `sw-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    }

    function createExternalEventSource() {
      const listeners = new Set()
      let entries = []
      let hasMore = false
      let revision = 0
      let change = { kind: 'replace', entries: [] }
      let current = { entries, hasMore, revision, change }
      const publish = (nextEntries, nextHasMore, nextChange) => {
        entries = nextEntries
        hasMore = nextHasMore === true
        revision += 1
        change = nextChange
        current = { entries, hasMore, revision, change }
        for (const listener of [...listeners]) {
          try { listener() } catch (error) {
            console.error('[shared-workspaces] external event listener failed:', error)
          }
        }
      }
      return {
        getSnapshot: () => current,
        subscribe: listener => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        replace(nextEntries, nextHasMore, transientEntries = []) {
          const saved = [...nextEntries, ...transientEntries].sort((a, b) => (a?.event?.seq ?? 0) - (b?.event?.seq ?? 0))
          publish(saved, nextHasMore, { kind: 'replace', entries: saved })
        },
        prepend(olderEntries, nextHasMore) {
          const saved = [...olderEntries]
          publish([...saved, ...entries], nextHasMore, { kind: 'prepend', entries: saved })
        },
        append(entry) {
          publish([...entries, entry], hasMore, { kind: 'append', entries: [entry] })
        },
        settleAssistant(attemptId, entry, keepTransient = false) {
          let next = keepTransient ? [...entries] : entries.filter(candidate => !(
            candidate?.type === 'transient' && candidate.event?.data?.attemptId === attemptId
          ))
          if (entry !== undefined) {
            next = [...next, entry].sort((a, b) => (a?.event?.seq ?? 0) - (b?.event?.seq ?? 0))
          }
          publish(next, hasMore, {
            kind: 'settle-assistant',
            attemptId,
            ...(entry === undefined ? {} : { entry }),
          })
        },
      }
    }

    function validateExternalPage(page) {
      if (!page || !Array.isArray(page.entries) || typeof page.hasMore !== 'boolean'
          || (page.nextCursor !== undefined && page.nextCursor !== null && typeof page.nextCursor !== 'string')) {
        throw new Error('external Session source returned an invalid page')
      }
    }

    function durableCursorOf(eventSource) {
      let cursor = -1
      for (const entry of eventSource.getSnapshot().entries) {
        if (entry?.type === 'event' && Number.isFinite(entry.event?.seq)) cursor = Math.max(cursor, entry.event.seq)
      }
      return cursor
    }

    // DSH 0.3 sends compact live chunks alongside the durable session log. Expand the
    // reconnect prefix with the same chunk shapes the native conversation reducer reads.
    function expandNativeStream(stream) {
      const expanded = []
      for (const record of Array.isArray(stream) ? stream : []) {
        if (!record || typeof record !== 'object') continue
        if (record.type === 'chunk') {
          const time = Number.isFinite(record.time) ? record.time : 0
          if (record.chunk && typeof record.chunk === 'object') expanded.push({ time, chunk: record.chunk })
          continue
        }
        const text = record.type === 'text-chunks' || record.type === 'reasoning-chunks'
        const tool = record.type === 'tool-call-chunks'
        if (!text && !tool) continue
        const members = Array.isArray(tool ? record.args : record.texts) ? (tool ? record.args : record.texts) : []
        const gaps = Array.isArray(record.dt) ? record.dt : []
        let time = Number.isFinite(record.time0) ? record.time0 : 0
        for (let index = 0; index < members.length; index += 1) {
          if (index > 0) time += Number.isFinite(gaps[index - 1]) ? gaps[index - 1] : 0
          const chunk = tool
            ? {
                type: 'tool-call-delta', index: record.index, id: record.id,
                ...(Object.prototype.hasOwnProperty.call(record, 'name') ? { name: record.name } : {}),
                argumentsDelta: members[index],
              }
            : {
                type: text && record.type === 'text-chunks' ? 'text-delta' : 'reasoning-delta',
                index: record.index, text: members[index],
              }
          expanded.push({ time, chunk })
        }
      }
      return expanded
    }

    function nativeTransientEntry(state, attemptId, turn, step, time, chunk) {
      state.transientInGap += 1
      const seq = state.durableCursor + 1 - 1 / (state.transientInGap + 1)
      return {
        type: 'transient',
        event: {
          type: 'assistant/live-chunk', seq, time: Number.isFinite(time) ? time : Date.now(),
          data: { attemptId, turn, step, chunk },
        },
      }
    }

    function replaceNativeStream(record, opening) {
      const durable = (Array.isArray(opening.records) ? opening.records : []).filter(entry => (
        entry?.type === 'event' && Number.isSafeInteger(entry.event?.seq) && entry.event.seq >= 0
      ))
      const state = {
        activeAttempt: undefined, retainedAttempt: undefined, pending: new Map(),
        publishedSeqs: new Set(durable.map(entry => entry.event.seq)),
        durableCursor: durable.reduce((cursor, entry) => Math.max(cursor, entry.event.seq), -1),
        transientInGap: 0,
      }
      record.nativeStream = state
      record.stream = null
      record.transientCount = 0
      const transient = []
      const live = opening.assistantStream?.activeAttempt
      if (live && typeof live.attemptId === 'string') {
        const active = {
          attemptId: live.attemptId, startedAfterSeq: Number.isFinite(live.startedAfterSeq) ? live.startedAfterSeq : -1,
          turn: live.turn, step: live.step,
          nextIndex: Number.isSafeInteger(live.nextIndex) && live.nextIndex >= 0 ? live.nextIndex : 0,
        }
        state.activeAttempt = active
        for (const [index, member] of expandNativeStream(live.stream).entries()) {
          transient.push(nativeTransientEntry(state, active.attemptId, active.turn, active.step, member.time, member.chunk))
          if (index + 1 >= active.nextIndex) break
        }
      }
      record.eventSource.replace(durable, opening.hasMore === true, transient)
      if (opening.projections?.inbox) record.observeSubmissionInbox(opening.projections.inbox)
    }

    function publishNativeDurable(record, state, entry) {
      state.publishedSeqs.add(entry.event.seq)
      const retained = state.retainedAttempt
      if (retained && entry.event.type === 'step/end'
          && entry.event.data?.turn === retained.turn && entry.event.data?.step === retained.step) {
        state.retainedAttempt = undefined
        record.eventSource.settleAssistant(retained.attemptId, entry)
      } else {
        record.eventSource.append(entry)
      }
    }

    function acceptNativeDurable(record, entry) {
      const state = record.nativeStream
      if (!state || !Number.isSafeInteger(entry?.event?.seq)) return 'rebaseline'
      const event = entry.event
      state.durableCursor = Math.max(state.durableCursor, event.seq)
      state.transientInGap = 0
      const active = state.activeAttempt
      const settlement = event.type === 'assistant/message' || event.type === 'assistant/attempt'
      if (settlement && active
          && !(event.type === 'assistant/message' && event.surfaceOp !== 'append')
          && event.seq > active.startedAfterSeq
          && active.turn === event.data?.turn && active.step === event.data?.step) {
        if (state.pending.has(event.seq)) return 'rebaseline'
        state.pending.set(event.seq, entry)
        return undefined
      }
      publishNativeDurable(record, state, entry)
      record.observeSubmissionEvent(event)
      return undefined
    }

    function acceptNativeFrame(record, frame) {
      const state = record.nativeStream
      if (!state || !frame || typeof frame !== 'object') return 'rebaseline'
      if (frame.type === 'start') {
        if (state.activeAttempt || state.retainedAttempt || state.pending.size > 0) return 'rebaseline'
        state.pending.clear()
        state.activeAttempt = {
          attemptId: frame.attemptId, startedAfterSeq: frame.startedAfterSeq,
          turn: frame.turn, step: frame.step, nextIndex: 0,
        }
        return undefined
      }
      if (frame.type === 'chunk') {
        const attempt = state.activeAttempt
        if (!attempt || attempt.attemptId !== frame.attemptId) return undefined
        if (frame.index !== attempt.nextIndex) return 'rebaseline'
        attempt.nextIndex += 1
        record.eventSource.append(nativeTransientEntry(
          state, attempt.attemptId, attempt.turn, attempt.step, frame.time, frame.chunk,
        ))
        return undefined
      }
      if (frame.type === 'end') {
        const attempt = state.activeAttempt
        if (!attempt || attempt.attemptId !== frame.attemptId) return undefined
        state.activeAttempt = undefined
        if (frame.index !== attempt.nextIndex) return 'rebaseline'
        const outcome = frame.outcome
        if (!outcome || typeof outcome !== 'object') return 'rebaseline'
        if (outcome.kind === 'abandoned') {
          if (state.pending.size > 0) return 'rebaseline'
          record.eventSource.settleAssistant(attempt.attemptId, undefined)
          return undefined
        }
        if (outcome.kind !== 'committed') return 'rebaseline'
        if (state.publishedSeqs.has(outcome.seq)) return undefined
        const entry = state.pending.get(outcome.seq)
        if (!entry || entry.event.type !== outcome.eventType) return 'rebaseline'
        state.pending.delete(outcome.seq)
        if (entry.event.type === 'assistant/message' && entry.event.data?.interrupted !== true) {
          state.retainedAttempt = { attemptId: attempt.attemptId, turn: attempt.turn, step: attempt.step }
          publishNativeDurable(record, state, entry)
        } else {
          state.publishedSeqs.add(entry.event.seq)
          record.eventSource.settleAssistant(attempt.attemptId, entry)
        }
      }
      return undefined
    }

    function notifyExternalList() {
      dsh03.listOverlay?.notify()
    }

    function createExternalRecord(adapter, source) {
      const eventSource = createExternalEventSource()
      const record = {
        adapter, source, eventSource, supportsQueue: source.readOnly !== true && typeof source.updateQueue === 'function',
        retention: EMPTY_EXTERNAL_RETAIN,
        retentionListeners: new Set(),
        retentionSource: null,
        scope: null,
        watch: null,
        openPromise: null,
        cursor: undefined,
        stream: null,
        nativeStream: null,
        transientCount: 0,
        pendingSubmissions: new Map(),
        createdAt: Date.now(),
        modelDirectory: null,
        accessFaces: new Map(),
      }
      const listeners = new Set()
      const projectionValues = new Map([
        ['title', source.title || source.sessionId],
        // DSH 0.3.0-rc.4 reads the model-selection projection as { lastUsed, next }
        // and treats inbox as { next-turn, next-step }; keep both in the shape the
        // current native UI expects even before the first model or prompt arrives.
        ['modelSelection', { lastUsed: null, next: null }],
        ['inbox', { 'next-turn': [], 'next-step': [] }],
        // DSH 0.4's composer pre-checks drafts against this projection. Advertise what the
        // share protocol accepts so it can refuse too many or too-large images before sending.
        ['imageLimits', EXTERNAL_IMAGE_LIMITS],
      ])
      const projectionFaces = new Map()
      const projectionListeners = new Map()
      let snapshot = {
        sessionId: source.sessionId,
        pendingSubmissions: [],
        running: false,
        subagent: null,
        removed: false,
        openState: 'cold',
        openError: null,
        hasMore: false,
        historyWasPartial: false,
        loadingOlder: false,
        historyLoadStatus: 'idle',
        promptError: null,
        blank: false,
        lastAgentError: null,
        promptAttempted: false,
        awaitingFirstTurn: false,
        readOnly: source.readOnly === true,
        external: true,
      }
      record.notify = () => {
        for (const listener of [...listeners]) {
          try { listener() } catch (error) {
            console.error('[shared-workspaces] external session listener failed:', error)
          }
        }
      }
      record.patch = value => {
        snapshot = { ...snapshot, ...value }
        record.notify()
      }
      record.faceOf = key => {
        let face = projectionFaces.get(key)
        if (!face) {
          face = {
            getSnapshot: () => projectionValues.get(key),
            subscribe: listener => {
              let set = projectionListeners.get(key)
              if (!set) { set = new Set(); projectionListeners.set(key, set) }
              set.add(listener)
              return () => set.delete(listener)
            },
          }
          projectionFaces.set(key, face)
        }
        return face
      }
      record.setProjection = (key, value) => {
        projectionValues.set(key, value)
        const set = projectionListeners.get(key)
        if (set) for (const listener of [...set]) { try { listener() } catch { /* ignore */ } }
      }
      record.publishSubmissions = () => {
        if (!record.supportsQueue) return
        const pendingSubmissions = [...record.pendingSubmissions.entries()]
          .filter(([, pending]) => pending.accepted && !pending.settled)
          .map(([requestId, pending]) => ({
            requestId, placement: pending.placement, time: pending.time,
            text: typeof pending.input?.text === 'string' ? pending.input.text : '',
            attachments: Array.isArray(pending.input?.attachments) ? pending.input.attachments : [],
          }))
        record.patch({ pendingSubmissions })
      }
      record.acceptSubmission = requestId => {
        const pending = record.pendingSubmissions.get(requestId)
        if (!pending || pending.settled || pending.accepted) return false
        pending.accepted = true
        record.publishSubmissions()
        try { pending.input?.onAccept?.() } catch { /* ignore */ }
        return true
      }
      record.retireSubmission = (requestId, retirement) => {
        const pending = record.pendingSubmissions.get(requestId)
        if (!pending || pending.settled) return false
        pending.settled = true
        record.pendingSubmissions.delete(requestId)
        if (pending.accepted) record.publishSubmissions()
        try { pending.input?.onRetire?.(retirement ?? { reason: 'failed' }) } catch { /* ignore */ }
        return true
      }
      record.finishSubmission = (requestId, accept, retirement) => {
        if (accept) return record.acceptSubmission(requestId)
        if (record.pendingSubmissions.get(requestId)?.accepted) return false
        return record.retireSubmission(requestId, retirement)
      }
      record.retireObservedSubmission = (requestId, attachments = []) => {
        const pending = record.pendingSubmissions.get(requestId)
        if (!pending || pending.settled || pending.retiring) return
        record.acceptSubmission(requestId)
        pending.retiring = true
        // Let the durable transcript or real queue row render first. The native renderer
        // hides the overlap by request id while the temporary echo leaves on the next turn.
        setTimeout(() => record.retireSubmission(requestId, { reason: 'observed', attachments }), 0)
      }
      record.observeSubmissionEvent = event => {
        if (event?.type !== 'user/message') return
        const message = event.data
        const requestId = message?.source?.kind === 'user' ? message.source.rpcId : undefined
        if (typeof requestId !== 'string' || !record.pendingSubmissions.has(requestId)) return
        const attachments = Array.isArray(message.content)
          ? message.content.filter(part => part?.type === 'image' || part?.type === 'file').map(part => part.attachment).filter(Boolean)
          : []
        record.retireObservedSubmission(requestId, attachments)
      }
      record.observeSubmissionInbox = inbox => {
        if (!inbox || typeof inbox !== 'object' || Array.isArray(inbox)) return
        record.setProjection('inbox', inbox)
        for (const target of ['next-turn', 'next-step']) {
          for (const row of Array.isArray(inbox[target]) ? inbox[target] : []) {
            // QueueDock displays next-turn rows only. A next-step (steering) row must not
            // hide a temporary queued echo before its durable user message arrives.
            if (target !== 'next-turn') continue
            const requestId = row?.source?.kind === 'user' ? row.source.rpcId : undefined
            if (typeof requestId !== 'string' || !record.pendingSubmissions.has(requestId)) continue
            const attachments = Array.isArray(row.content)
              ? row.content.filter(part => part?.type === 'image' || part?.type === 'file').map(part => part.attachment).filter(Boolean)
              : []
            record.retireObservedSubmission(requestId, attachments)
          }
        }
      }
      record.session = {
        sessionId: source.sessionId,
        projections: { faceOf: record.faceOf },
        getSnapshot: () => snapshot,
        subscribe: listener => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        // DSH 0.4 resolves relative markdown links and @ references through these members.
        // A shared conversation has no directory on this computer; exposing a local path or a
        // host path here would make the guest open the wrong machine's file.
        workingDirectory() { return typeof record.source.cwd === 'string' ? record.source.cwd : undefined },
        executionWorkingDirectory() { return typeof record.source.cwd === 'string' ? record.source.cwd : undefined },
        beginSubmission(input) {
          if (source.readOnly === true || typeof source.prompt !== 'function') {
            throw new Error('This shared conversation is read-only.')
          }
          const requestId = createExternalRequestId()
          const placement = record.session.getSnapshot().running ? (input.mode === 'steer' ? 'steering' : 'queued') : 'transcript'
          record.pendingSubmissions.set(requestId, { input, placement, time: Date.now(), accepted: false, retiring: false, settled: false })
          return { requestId, abandon() { record.finishSubmission(requestId, false, { reason: 'failed' }) } }
        },
        async prompt(content, _mode, signal, requestId) {
          if (source.readOnly === true || typeof source.prompt !== 'function') return externalReadOnlyFailure()
          if (!Array.isArray(content)) return externalReadOnlyFailure()
          const images = []
          const imageReceipts = []
          for (const part of content) {
            if (part?.type === 'text') continue
            if (part?.type === 'image' && typeof part.data === 'string' && part.data && typeof part.mediaType === 'string') {
              images.push({ mediaType: part.mediaType, data: part.data, ...(typeof part.name === 'string' && part.name ? { name: part.name } : {}) })
              continue
            }
            // DSH 0.4 ordinary-session drafts carry the receipt of an image upload instead of
            // inline bytes. Only receipts this bridge issued for this exact share are accepted.
            if (part?.type === 'file') {
              const receipt = externalImageReceipt(part.receiptId, record.source.sessionId)
              if (!receipt) {
                return { ok: false, error: { code: 'shared/attachment-invalid', message: 'This attachment is no longer available. Add the image again.' } }
              }
              images.push({ mediaType: receipt.mediaType, data: receipt.data, ...(receipt.name === undefined ? {} : { name: receipt.name }) })
              imageReceipts.push(part.receiptId)
              continue
            }
            return externalReadOnlyFailure()
          }
          const text = content.filter(part => part?.type === 'text').map(part => part.text ?? '').join('\n')
          const id = requestId ?? createExternalRequestId()
          try {
            const result = await source.prompt(text, id, signal, _mode, images)
            if (result?.ok === false) {
              record.patch({ promptAttempted: true, promptError: { op: 'send', error: result.error ?? externalFailureOf(null) } })
              record.finishSubmission(id, false, { reason: 'failed' })
              return result
            }
            record.finishSubmission(id, true)
            // Keep receipts on rejection so the composer can retry; only an accepted prompt
            // consumes the staged bytes.
            for (const receiptId of imageReceipts) {
              if (dsh03.imageReceipts.get(receiptId)?.sessionId === record.source.sessionId) dsh03.imageReceipts.delete(receiptId)
            }
            record.patch({ promptAttempted: true, promptError: null, blank: false })
            return result ?? { ok: true, value: { accepted: true } }
          } catch (error) {
            const failure = externalFailureOf(error)
            record.finishSubmission(id, false, { reason: 'failed' })
            record.patch({ promptAttempted: true, promptError: { op: 'send', error: failure } })
            return { ok: false, error: failure }
          }
        },
        async updateQueue(itemId, action) {
          if (source.readOnly === true || typeof source.updateQueue !== 'function') return externalReadOnlyFailure()
          return source.updateQueue(itemId, action)
        },
        async resumeQueue() {
          if (source.readOnly === true || typeof source.resumeQueue !== 'function') return externalReadOnlyFailure()
          try {
            const result = await source.resumeQueue()
            return result?.ok === false ? result : (result ?? { ok: true, value: { accepted: true } })
          } catch (error) {
            return { ok: false, error: externalFailureOf(error, 'The waiting messages could not be resumed.') }
          }
        },
        async readAttachment(attachment) {
          if (source.readOnly === true && source.readAttachment === undefined) return externalReadOnlyFailure()
          if (typeof source.readAttachment !== 'function') return externalReadOnlyFailure()
          try {
            const result = await source.readAttachment(attachment)
            if (result?.ok === false) return result
            return result ?? externalReadOnlyFailure()
          } catch (error) {
            return { ok: false, error: externalFailureOf(error) }
          }
        },
        async cancel() {
          if (source.readOnly === true || typeof source.cancel !== 'function') return externalReadOnlyFailure()
          try {
            const result = await source.cancel()
            return result?.ok === false ? result : (result ?? { ok: true, value: { accepted: true } })
          } catch (error) {
            return { ok: false, error: externalFailureOf(error) }
          }
        },
        async rename() { return externalReadOnlyFailure() },
        async command() { return externalReadOnlyFailure() },
        loadOlder() { return loadExternalOlder(record) },
        consumeOlder() { return false },
        loadThrough(seq) { return loadExternalThrough(record, seq) },
      }
      return record
    }

    function acceptExternalStreamFrame(record, frame) {
      if (!frame || typeof frame !== 'object') return
      if (frame.type === 'start') {
        record.stream = { attemptId: frame.attemptId, turn: frame.turn ?? 1, step: frame.step ?? 1 }
        record.transientCount = 0
        return
      }
      if (frame.type === 'end') {
        record.stream = null
        return
      }
      if (frame.type !== 'chunk' || !record.stream || record.stream.attemptId !== frame.attemptId) return
      record.transientCount += 1
      const cursor = durableCursorOf(record.eventSource)
      const seq = cursor + 1 - 1 / (record.transientCount + 1)
      record.eventSource.append({
        type: 'transient',
        event: {
          type: 'assistant/live-chunk',
          seq,
          time: Number.isFinite(frame.time) ? frame.time : Date.now(),
          data: {
            attemptId: record.stream.attemptId,
            turn: record.stream.turn,
            step: record.stream.step,
            chunk: frame.chunk,
          },
        },
      })
      if (record.session.getSnapshot().running !== true) record.patch({ running: true })
    }

    async function watchExternal(record, outerSignal) {
      while (!outerSignal.aborted) {
        const local = new AbortController()
        const signal = AbortSignal.any([outerSignal, local.signal])
        let rebaseline = false
        try {
          for await (const update of record.source.watch(signal)) {
            if (signal.aborted || !update || typeof update !== 'object') continue
            if (update.kind === 'native-replace') {
              replaceNativeStream(record, update.opening ?? {})
              record.patch({ hasMore: update.opening?.hasMore === true, running: update.opening?.running === true, openError: null })
              notifyExternalList()
              continue
            }
            if (update.kind === 'native-frame') {
              if (acceptNativeFrame(record, update.frame) === 'rebaseline') { rebaseline = true; break }
              if (update.running !== undefined) record.patch({ running: update.running === true })
              continue
            }
            if (update.kind === 'native-projection') {
              if (update.running !== undefined) record.patch({ running: update.running === true })
              record.observeSubmissionInbox(update.inbox)
              continue
            }
            if (update.kind === 'native-event') {
              if (!update.entry || update.entry.type !== 'event') throw new Error('external Session updates may contain durable events only')
              if (acceptNativeDurable(record, update.entry) === 'rebaseline') { rebaseline = true; break }
              if (update.running !== undefined) record.patch({ running: update.running === true })
              notifyExternalList()
              continue
            }
            if (update.kind === 'replace') {
              validateExternalPage(update.page)
              record.cursor = update.page.nextCursor ?? undefined
              record.stream = null
              record.nativeStream = null
              record.transientCount = 0
              record.eventSource.replace(update.page.entries, update.page.hasMore)
              for (const entry of update.page.entries) record.observeSubmissionEvent(entry)
              record.patch({ hasMore: update.page.hasMore, running: update.page.running === true })
              notifyExternalList()
              continue
            }
            if (update.kind === 'stream') {
              acceptExternalStreamFrame(record, update.frame)
              continue
            }
            if (update.kind !== 'append' || !Array.isArray(update.entries)) continue
            for (const entry of update.entries) {
              if (!entry || entry.type !== 'event') throw new Error('external Session updates may contain durable events only')
              const type = entry.event?.type
              if ((type === 'assistant/message' || type === 'assistant/attempt') && record.stream?.attemptId) {
                record.eventSource.settleAssistant(record.stream.attemptId, entry)
                record.stream = null
                record.transientCount = 0
              } else {
                record.eventSource.append(entry)
              }
              record.observeSubmissionEvent(entry)
            }
            if (update.running !== undefined) record.patch({ running: update.running === true })
            if (update.entries.length > 0) notifyExternalList()
          }
        } catch (error) {
          if (!signal.aborted && !outerSignal.aborted) record.patch({ openError: externalFailureOf(error, 'The shared conversation stream stopped.') })
          if (!rebaseline) return
        }
        if (!rebaseline || outerSignal.aborted) return
        local.abort()
        await new Promise(resolve => setTimeout(resolve, 30))
      }
    }

    function ensureExternalOpen(record) {
      if (record.watch && !record.watch.signal.aborted && record.session.getSnapshot().openState === 'open') {
        return Promise.resolve()
      }
      if (record.openPromise) return record.openPromise
      const controller = new AbortController()
      record.watch?.abort()
      record.watch = controller
      record.stream = null
      record.nativeStream = null
      record.transientCount = 0
      record.patch({ openState: 'loading', openError: null })
      const job = (async () => {
        try {
          const page = await record.source.open(controller.signal)
          controller.signal.throwIfAborted()
          validateExternalPage(page)
          record.cursor = page.nextCursor ?? undefined
          record.eventSource.replace(page.entries, page.hasMore)
          record.patch({
            openState: 'open',
            openError: null,
            hasMore: page.hasMore,
            running: page.running === true,
            blank: false,
            historyWasPartial: false,
          })
          notifyExternalList()
          void watchExternal(record, controller.signal)
        } catch (error) {
          if (controller.signal.aborted) return
          record.patch({ openState: 'error', openError: externalFailureOf(error, 'This shared conversation could not be opened.') })
        }
      })().finally(() => {
        if (record.openPromise === job) record.openPromise = null
      })
      record.openPromise = job
      return job
    }

    async function loadExternalOlder(record) {
      const currentSnapshot = record.session.getSnapshot()
      if (currentSnapshot.openState !== 'open' || currentSnapshot.loadingOlder || !currentSnapshot.hasMore) return
      const signal = record.watch?.signal
      if (!signal || signal.aborted) return
      record.patch({ loadingOlder: true, historyLoadStatus: 'loading' })
      try {
        const current = record.eventSource.getSnapshot().entries
        const durable = current.filter(entry => entry.type === 'event')
        const firstEntry = durable[0]
        const lastEntry = durable[durable.length - 1]
        const page = await record.source.loadOlder({
          beforeSeq: firstEntry ? firstEntry.event.seq : 0,
          ...(record.cursor === undefined ? {} : { cursor: record.cursor }),
          throughSeq: lastEntry ? lastEntry.event.seq : -1,
          maxMessages: 500,
          minTurns: 2,
        }, signal)
        signal.throwIfAborted()
        validateExternalPage(page)
        if (page.nextCursor != null && page.nextCursor === record.cursor) {
          throw new Error('external Session cursor did not advance')
        }
        const merged = typeof record.source.mergePages === 'function'
          ? record.source.mergePages(page.entries, durable)
          : [...page.entries, ...durable]
        const prefix = merged.length - durable.length
        if (prefix >= 0 && durable.every((entry, index) => merged[prefix + index] === entry)) {
          record.eventSource.prepend(merged.slice(0, prefix), page.hasMore)
        } else {
          record.eventSource.replace(merged, page.hasMore)
        }
        record.cursor = page.nextCursor ?? undefined
        record.patch({ loadingOlder: false, historyLoadStatus: 'idle', hasMore: page.hasMore, historyWasPartial: true })
      } catch (error) {
        if (signal.aborted) return
        record.patch({ loadingOlder: false, historyLoadStatus: 'error' })
      }
    }

    async function loadExternalThrough(record, targetSeq) {
      for (let guard = 0; guard < 50; guard += 1) {
        const currentSnapshot = record.session.getSnapshot()
        if (currentSnapshot.openState !== 'open' || !currentSnapshot.hasMore) return
        const first = record.eventSource.getSnapshot().entries.find(entry => entry.type === 'event')
        if (first && first.event.seq <= targetSeq) return
        await loadExternalOlder(record)
        if (record.session.getSnapshot().historyLoadStatus === 'error') return
      }
    }

    function externalModelWireOf(record) {
      if (typeof record.source.models !== 'function' || typeof record.source.selectModel !== 'function') return undefined
      const normalize = value => ({
        groups: Array.isArray(value?.groups) ? value.groups : [],
        current: value?.current ?? null,
      })
      return {
        load: async () => normalize(await record.source.models()),
        select: async selection => normalize(await record.source.selectModel(selection)),
      }
    }

    function createExternalModelDirectory(record) {
      if (record.modelDirectory) return record.modelDirectory
      let snapshot = { current: null, routable: null, groups: [], failures: [], status: 'idle', pending: null, error: null }
      const listeners = new Set()
      const store = {
        getSnapshot: () => snapshot,
        subscribe: listener => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      }
      const set = next => {
        snapshot = next
        for (const listener of [...listeners]) { try { listener() } catch { /* ignore */ } }
      }
      const update = fn => {
        const next = { ...snapshot }
        fn(next)
        set(next)
      }
      const applySnapshot = value => {
        const groups = Array.isArray(value?.groups) ? value.groups : []
        const current = value?.current ?? null
        set({ current, routable: current !== null, groups, failures: [], status: 'ready', pending: null, error: null })
        try { record.setProjection('modelSelection', { lastUsed: current, next: current }) } catch { /* ignore */ }
      }
      let generation = 0
      const directory = {
        store,
        async load() {
          const wire = externalModelWireOf(record)
          if (!wire) return snapshot
          update(state => { state.status = 'loading'; state.error = null })
          try {
            applySnapshot(await wire.load())
            return snapshot
          } catch (error) {
            update(state => { state.status = 'error'; state.error = messageOf(error) })
            return snapshot
          }
        },
        async select(selection) {
          const wire = externalModelWireOf(record)
          if (!wire) return { ok: false, error: { code: 'session/model-unavailable', message: 'Model selection is unavailable.' } }
          const currentGeneration = ++generation
          update(state => { state.status = 'selecting'; state.pending = selection; state.error = null })
          try {
            const value = await wire.select(selection)
            if (currentGeneration !== generation) return { ok: true, value: undefined }
            applySnapshot(value)
            return { ok: true, value: undefined }
          } catch (error) {
            const message = messageOf(error)
            if (currentGeneration === generation) {
              update(state => { state.status = 'error'; state.pending = null; state.error = message })
            }
            return {
              ok: false,
              error: {
                code: 'session/model-unavailable',
                message,
                details: { provider: selection?.provider, model: selection?.model },
              },
            }
          }
        },
        dispose() {},
      }
      record.modelDirectory = directory
      return directory
    }

    function applyExternalComposerBlock(adapter, record, scope) {
      try {
        const conversation = typeof scope.ctx.get === 'function' ? scope.ctx.get('conversation') : undefined
        if (!conversation?.blocks?.set) return
        conversation.blocks.set(record.source.sessionId, record.source.readOnly === true
          ? { reason: typeof adapter.translate === 'function' ? adapter.translate('sharedReadOnlyReason') : 'Read-only shared conversation' }
          : undefined)
      } catch (error) {
        logDebug('dsh03:composerBlock', messageOf(error))
      }
    }

    function publishExternalRetention(record) {
      notifyExternalList()
      for (const listener of [...record.retentionListeners]) {
        try { listener() } catch (error) {
          console.error('[shared-workspaces] external retention listener failed:', error)
        }
      }
    }

    function resetExternalRecord(record) {
      record.watch?.abort()
      record.watch = null
      record.openPromise = null
      record.cursor = undefined
      record.stream = null
      record.nativeStream = null
      record.transientCount = 0
      record.pendingSubmissions.clear()
      record.modelDirectory = null
      record.eventSource.replace([], false)
      record.patch({
        openState: 'cold', openError: null, running: false, hasMore: false,
        loadingOlder: false, historyLoadStatus: 'idle', promptError: null, historyWasPartial: false,
      })
    }

    function retireExternalScope(record) {
      const scope = record.scope
      record.retention = EMPTY_EXTERNAL_RETAIN
      if (scope) {
        try {
          const conversation = typeof scope.ctx.get === 'function' ? scope.ctx.get('conversation') : undefined
          conversation?.blocks?.set?.(record.source.sessionId, undefined)
        } catch { /* ignore */ }
        try { void Promise.resolve(scope.fiber?.dispose?.()).catch(() => {}) } catch { /* ignore */ }
      }
      record.scope = null
      resetExternalRecord(record)
      publishExternalRetention(record)
    }

    function ensureExternalScope(adapter, record) {
      if (record.scope) return record.scope
      const created = adapter.createScope(adapter.rootCtx, record.source.sessionId)
      const scope = {
        fiber: created.fiber,
        ctx: created.ctx,
        binding: {
          sessionId: record.source.sessionId,
          session: record.session,
          eventSource: record.eventSource,
          ctx: created.ctx,
        },
      }
      record.scope = scope
      applyExternalComposerBlock(adapter, record, scope)
      return scope
    }

    function retainExternalSession(adapter, record, options) {
      const settings = options ?? {}
      settings.signal?.throwIfAborted?.()
      if (dsh03.sessionsRaw?.closed) throw new Error('Session Controller is disposed')
      const scope = ensureExternalScope(adapter, record)
      const use = {
        source: typeof settings.source === 'string' ? settings.source : 'shared-workspaces',
        facets: heldDshFacets(settings.facets),
        connected: settings.connection !== false,
      }
      record.retention = shiftDshRetention(record.retention, use, 1)
      let resolveReady, rejectReady
      const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject })
      ready.catch(() => {})
      let released = false
      const binding = scope.binding
      const reference = {
        get sessionId() { return record.source.sessionId },
        get binding() {
          if (!record.scope || record.scope.binding !== binding) throw new Error(`Session reference "${record.source.sessionId}" is released`)
          return binding
        },
        ready,
        release() {
          if (released) return
          released = true
          if (!record.scope) return
          record.retention = shiftDshRetention(record.retention, use, -1)
          if (record.retention.referenceCount === 0) retireExternalScope(record)
          else publishExternalRetention(record)
        },
        [Symbol.dispose]() { reference.release() },
      }
      publishExternalRetention(record)
      if (use.connected) {
        ensureExternalOpen(record).then(
          () => { try { resolveReady(binding) } catch { /* ignore */ } },
          error => rejectReady(error),
        )
      } else {
        resolveReady(binding)
      }
      return reference
    }

    function closeDshExternalSession(sessionId) {
      const workspace = dsh03.workspaceRaw
      if (!workspace || workspace.mainReference?.sessionId !== sessionId) return
      // Let DSH release both the main view and its recent-view entries. Clearing only
      // mainReference left the native selection and recentViews pointing at stale state.
      if (typeof workspace.clearMain === 'function') {
        workspace.clearMain()
        return
      }
      const previous = workspace.mainReference
      workspace.mainReference = undefined
      workspace.selection?.set?.({})
      workspace.recentViews?.show?.(undefined)
      previous?.release()
      workspace.ctx?.layout?.selectPanel?.(null)
    }

    // DSH 0.4's UiWorkspace no longer exposes closeSession. Its native clearMain releases the
    // main reference, selection and recent-view slot together; older builds keep their method.
    function closeExternalWorkspaceSession(workspace, sessionId) {
      if (typeof workspace?.closeSession === 'function') {
        workspace.closeSession(sessionId)
        return
      }
      if (workspace) dsh03.workspaceRaw = workspace
      closeDshExternalSession(sessionId)
    }

    function externalRetentionSource(record) {
      if (record.retentionSource) return record.retentionSource
      record.retentionSource = {
        getSnapshot: () => record.retention,
        subscribe: listener => {
          record.retentionListeners.add(listener)
          return () => record.retentionListeners.delete(listener)
        },
      }
      return record.retentionSource
    }

    function installDshListOverlay(sessionsRaw) {
      const store = sessionsRaw.list
      if (store.__dshSwOverlay) return store.__dshSwOverlay
      const originalGet = store.getSnapshot
      const originalSet = store.set
      let revision = 0
      let cachedBase
      let cachedRevision = -1
      let cachedMerged
      const externalRow = record => {
        const snap = record.session.getSnapshot()
        const title = record.source.title || record.source.sessionId
        return {
          id: record.source.sessionId,
          title,
          displayTitle: title,
          running: snap.running === true,
          retainedBy: record.retention.retainedBy,
          blank: false,
          updatedAt: record.source.updatedAt ?? record.createdAt ?? Date.now(),
          external: true,
          readOnly: record.source.readOnly === true,
          ...(record.source.cwd ? { cwd: record.source.cwd } : {}),
        }
      }
      const merge = base => {
        if (!base || !dsh03.external.size) return base
        let byId = null
        let ids = null
        const listed = Array.isArray(base.ids) ? base.ids : Object.keys(base.byId ?? {})
        const listedIds = new Set(listed)
        for (const [id, record] of dsh03.external) {
          const row = externalRow(record)
          const previous = base.byId?.[id]
          if (!previous || previous.external !== true || previous.title !== row.title
              || previous.retainedBy !== row.retainedBy || previous.running !== row.running
              || previous.readOnly !== row.readOnly) {
            if (!byId) byId = { ...(base.byId ?? {}) }
            byId[id] = row
          }
          // DSH 0.3.0-rc.4's workspace sidebar walks list.ids, not only list.byId.
          // Keep the external row in both halves of the public list snapshot.
          if (!listedIds.has(id)) {
            if (!ids) ids = [...listed]
            ids.push(id)
            listedIds.add(id)
          }
        }
        if (!byId && !ids) return base
        return { ...base, ...(byId ? { byId } : {}), ...(ids ? { ids } : {}) }
      }
      store.getSnapshot = () => {
        const base = originalGet()
        if (base !== cachedBase || revision !== cachedRevision) {
          cachedBase = base
          cachedRevision = revision
          cachedMerged = merge(base)
        }
        return cachedMerged
      }
      store.set = value => {
        if (!dsh03.external.size || !value || !value.byId) return originalSet(value)
        let changed = false
        const byId = { ...value.byId }
        for (const id of dsh03.external.keys()) {
          if (Object.prototype.hasOwnProperty.call(byId, id)) { delete byId[id]; changed = true }
        }
        let ids = value.ids
        if (Array.isArray(ids)) {
          const filtered = ids.filter(id => !dsh03.external.has(id))
          if (filtered.length !== ids.length) { ids = filtered; changed = true }
        }
        if (!changed) return originalSet(value)
        return originalSet({ ...value, byId, ids })
      }
      const overlay = {
        notify() {
          revision += 1
          // Notify every existing subscriber, including the UiSession listener that subscribed
          // before this adapter replaced getSnapshot. A fresh top-level object makes zustand publish.
          const base = originalGet()
          originalSet({ ...base })
        },
      }
      store.__dshSwOverlay = overlay
      return overlay
    }

    function installDshSessionsAdapter(ctx, translate) {
      const sessionsRaw = unwrapDshService(ctx.get('sessions'))
      if (!sessionsRaw || typeof sessionsRaw.retain !== 'function' || !sessionsRaw.manager || !sessionsRaw.list) return null
      // DSH 0.2.x already ships the API natively; never replace it there.
      if (typeof sessionsRaw.registerExternalSession === 'function') return null
      if (sessionsRaw.__dshSharedWorkspacesAdapter) {
        dsh03.sessionsRaw = sessionsRaw
        dsh03.translate = translate
        return sessionsRaw.__dshSharedWorkspacesAdapter
      }
      let controllerModule = null
      for (const specifier of ['@deepseek-ai/dsh-api-session-controller', '@deepseek-ai/dsh-api-session-controller/client']) {
        try {
          const loaded = require(specifier)
          if (typeof loaded?.createScope === 'function') { controllerModule = loaded; break }
        } catch { /* try the next specifier */ }
      }
      const createScope = controllerModule?.createScope
      if (typeof createScope !== 'function') {
        logDebug('dsh03:createScopeMissing', '')
        return null
      }
      const adapter = {
        sessionsRaw,
        createScope,
        scopeOf: controllerModule?.scopeOf,
        translate,
        rootCtx: sessionsRaw.rootCtx ?? ctx.root ?? ctx,
      }
      dsh03.sessionsRaw = sessionsRaw
      dsh03.translate = translate
      dsh03.listOverlay = installDshListOverlay(sessionsRaw)
      const originals = {
        retain: sessionsRaw.retain,
        retainInfo: sessionsRaw.retainInfo,
        binding: sessionsRaw.binding,
        scope: sessionsRaw.scope,
        sessionOf: sessionsRaw.sessionOf,
        subagentAddress: sessionsRaw.subagentAddress,
        refreshProjections: sessionsRaw.refreshProjections,
        fork: sessionsRaw.fork,
      }
      sessionsRaw.registerExternalSession = source => {
        const id = source?.sessionId
        if (typeof id !== 'string' || id.length === 0 || id.length > 500) {
          throw new Error('sessions.registerExternalSession: invalid session id')
        }
        if (typeof source.open !== 'function' || typeof source.watch !== 'function' || typeof source.loadOlder !== 'function') {
          throw new Error('sessions.registerExternalSession: incomplete external source')
        }
        if (dsh03.external.has(id)) throw new Error(`sessions.registerExternalSession: duplicate session id ${id}`)
        const record = createExternalRecord(adapter, source)
        dsh03.external.set(id, record)
        notifyExternalList()
        let active = true
        const unregister = () => {
          if (!active) return
          active = false
          if (dsh03.external.get(id) !== record) return
          try {
            closeDshExternalSession(id)
          } catch { /* ignore */ }
          dsh03.external.delete(id)
          // Publish the removal first so DSH's recent views release their retained
          // reference through the normal listener path. A scope that is still held
          // elsewhere keeps its final reference count until that owner releases it.
          notifyExternalList()
          if (record.retention.referenceCount > 0) retireExternalScope(record)
        }
        return { sessionId: id, unregister, [Symbol.dispose]: unregister }
      }
      sessionsRaw.externalModelWire = id => {
        const record = dsh03.external.get(id)
        return record ? externalModelWireOf(record) : undefined
      }
      sessionsRaw.retain = function (target, options = {}) {
        const id = typeof target === 'string' ? target : target?.childSessionId
        const record = typeof id === 'string' ? dsh03.external.get(id) : undefined
        if (!record) return Reflect.apply(originals.retain, this, [target, options])
        return retainExternalSession(adapter, record, options)
      }
      sessionsRaw.retainInfo = function (id) {
        const record = typeof id === 'string' ? dsh03.external.get(id) : undefined
        if (record) return externalRetentionSource(record)
        return Reflect.apply(originals.retainInfo, this, [id])
      }
      sessionsRaw.binding = function (id) {
        const record = typeof id === 'string' ? dsh03.external.get(id) : undefined
        if (record) return record.scope?.binding
        return Reflect.apply(originals.binding, this, [id])
      }
      sessionsRaw.scope = function (id) {
        const record = typeof id === 'string' ? dsh03.external.get(id) : undefined
        if (record) return record.scope?.ctx
        return Reflect.apply(originals.scope, this, [id])
      }
      sessionsRaw.sessionOf = function (targetCtx) {
        if (typeof adapter.scopeOf === 'function') {
          const id = adapter.scopeOf(targetCtx)
          const record = typeof id === 'string' ? dsh03.external.get(id) : undefined
          if (record?.scope?.ctx === targetCtx) return record.session
        }
        return Reflect.apply(originals.sessionOf, this, [targetCtx])
      }
      sessionsRaw.subagentAddress = function (id) {
        if (typeof id === 'string' && dsh03.external.has(id)) return undefined
        return Reflect.apply(originals.subagentAddress, this, [id])
      }
      sessionsRaw.refreshProjections = function (id) {
        if (typeof id === 'string' && dsh03.external.has(id)) return Promise.resolve()
        return Reflect.apply(originals.refreshProjections, this, [id])
      }
      sessionsRaw.fork = function (opts) {
        if (typeof opts?.sessionId === 'string' && dsh03.external.has(opts.sessionId)) {
          return Promise.reject(new Error('Shared conversations cannot be forked here.'))
        }
        return Reflect.apply(originals.fork, this, [opts])
      }
      sessionsRaw.__dshSharedWorkspacesAdapter = adapter
      return adapter
    }

    function installDshWorkspaceAdapter(ctx) {
      const sessionsRaw = unwrapDshService(ctx.get('sessions'))
      if (sessionsRaw && typeof sessionsRaw.registerExternalSession === 'function'
          && !sessionsRaw.__dshSharedWorkspacesAdapter) return
      const workspaceRaw = unwrapDshService(ctx.get('uiWorkspace'))
      if (!workspaceRaw || typeof workspaceRaw.openSession !== 'function' || workspaceRaw.__dshSwPatched) return
      dsh03.workspaceRaw = workspaceRaw
      // Keep DSH's own openSession/replaceMain. It must update the in-memory selection and
      // hand the previous main view to recentViews before releasing it; the adapter's
      // retain/binding implementations above make that native path work for external rows.
      workspaceRaw.__dshSwPatched = true
    }

    function installDshModelAdapter(ctx) {
      const sessionsRaw = unwrapDshService(ctx.get('sessions'))
      if (sessionsRaw && typeof sessionsRaw.registerExternalSession === 'function'
          && !sessionsRaw.__dshSharedWorkspacesAdapter) return
      const raw = unwrapDshService(ctx.get('modelDirectories'))
      if (!raw || typeof raw.directoryFor !== 'function' || raw.__dshSwPatched) return
      dsh03.modelDirectoriesRaw = raw
      const original = raw.directoryFor
      raw.directoryFor = function (sessionId) {
        const record = dsh03.external.get(sessionId)
        if (record && externalModelWireOf(record)) return createExternalModelDirectory(record)
        return Reflect.apply(original, this, [sessionId])
      }
      raw.__dshSwPatched = true
    }

    function installDshRemoteAccessAdapter(ctx) {
      const sessionsRaw = unwrapDshService(ctx.get('sessions'))
      if (sessionsRaw && typeof sessionsRaw.registerExternalSession === 'function'
          && !sessionsRaw.__dshSharedWorkspacesAdapter) return
      const raw = unwrapDshService(ctx.get('remoteAccess'))
      if (!raw || typeof raw.source !== 'function' || raw.__dshSwPatched) return
      dsh03.remoteAccessRaw = raw
      const originalSource = raw.source
      const originalWhen = raw.whenResourceAccess
      const allowed = (record, action) => {
        // Shared conversations support only the approved prompt, Stop and queue-resume bridges;
        // fork and local session mutations stay unavailable so their controls do not invite
        // failing calls. DSH 0.4 checks the Stop and idle-queue Resume actions before showing
        // those controls; Resume is offered only when the paired Host advertised its bridge.
        return record.source.readOnly !== true && (
          action === 'session/prompt'
          || action === 'session/cancel'
          || (action === 'session/resumeQueue' && typeof record.source.resumeQueue === 'function')
        )
      }
      raw.source = function (kind, id, action) {
        if (kind === 'session') {
          const record = dsh03.external.get(id)
          if (record) {
            let face = record.accessFaces.get(action)
            if (!face) {
              face = allowed(record, action) ? dsh03AccessAllowed : dsh03AccessDenied
              record.accessFaces.set(action, face)
            }
            return face
          }
        }
        return Reflect.apply(originalSource, this, [kind, id, action])
      }
      raw.whenResourceAccess = function (kind, id, action, callback) {
        if (kind === 'session') {
          const record = dsh03.external.get(id)
          if (record) {
            if (!allowed(record, action)) return () => {}
            // The host grant table has no entry for an external session, so delegating
            // would wait forever. Run the callback through this service's effect scope
            // directly, mirroring what whenAllowed() does for a granted resource.
            if (typeof raw.ctx?.effect === 'function') {
              return raw.ctx.effect(callback, `remoteAccess.whenResourceAccess("session", ${JSON.stringify(id)}, ${JSON.stringify(action)})`)
            }
            try {
              const dispose = callback()
              return typeof dispose === 'function' ? dispose : () => {}
            } catch (error) {
              throw error
            }
          }
        }
        return Reflect.apply(originalWhen, this, [kind, id, action, callback])
      }
      raw.__dshSwPatched = true
    }

    function installDshCommandsAdapter(ctx) {
      const sessionsRaw = unwrapDshService(ctx.get('sessions'))
      if (sessionsRaw && typeof sessionsRaw.registerExternalSession === 'function'
          && !sessionsRaw.__dshSharedWorkspacesAdapter) return
      const raw = unwrapDshService(ctx.get('commandUi'))
      const directory = raw?.directory
      if (!directory || directory.__dshSwPatched) return
      // DSH 0.3.0-rc.4 lists/executes slash commands through its own remote commands
      // service. An external session id does not exist on the local host, so asking the
      // local command directory would fail before the text reaches the shared prompt
      // bridge (which forwards leading '/' lines to the owner). Treat external sessions
      // as having no local host commands; plugin contributions such as /model and
      // /file still render, and other slash lines fall through to the prompt bridge.
      if (typeof directory.ensureReady === 'function') {
        const ensureReady = directory.ensureReady
        directory.ensureReady = function (sessionId, signal) {
          if (typeof sessionId === 'string' && dsh03.external.has(sessionId)) return Promise.resolve([])
          return Reflect.apply(ensureReady, this, [sessionId, signal])
        }
      }
      for (const name of ['warm', 'refresh']) {
        if (typeof directory[name] !== 'function') continue
        const original = directory[name]
        directory[name] = function (sessionId, ...rest) {
          if (typeof sessionId === 'string' && dsh03.external.has(sessionId)) return undefined
          return Reflect.apply(original, this, [sessionId, ...rest])
        }
      }
      directory.__dshSwPatched = true
    }

    /**
     * DSH 0.4 stages image drafts with the local Host before prompting. A shared conversation's
     * real Session lives on the other computer, so accepting that upload locally would either
     * fail or strand bytes in the guest's store. Keep those bytes in memory under a per-bridge
     * receipt and let record.session.prompt ship them through the existing share protocol.
     * Ordinary local sessions keep the original uploader unchanged.
     */
    function installDshFileUploadAdapter(ctx) {
      const raw = unwrapDshService(typeof ctx.get === 'function' ? ctx.get('fileUpload') : ctx.fileUpload)
      if (!raw || typeof raw.uploadImage !== 'function' || raw.__dshSwPatched) return
      const originalImage = raw.uploadImage
      const originalUpload = typeof raw.upload === 'function' ? raw.upload : null
      raw.uploadImage = async function (sessionId, data, mediaType, name, signal, onProgress) {
        const record = dsh03.external.get(sessionId)
        if (!record) return Reflect.apply(originalImage, this, [sessionId, data, mediaType, name, signal, onProgress])
        if (record.source.readOnly === true || typeof record.source.prompt !== 'function') {
          return { ok: false, error: { code: 'shared/attachment-invalid', message: 'This shared conversation is read-only.' } }
        }
        if (!EXTERNAL_IMAGE_TYPES.has(mediaType) || !data || typeof data.arrayBuffer !== 'function') {
          return { ok: false, error: { code: 'shared/attachment-invalid', message: 'This image type is not supported in shared conversations.' } }
        }
        const aborted = () => {
          const error = new Error('The image upload was cancelled.')
          error.name = 'AbortError'
          return error
        }
        if (signal?.aborted) throw aborted()
        const bytes = new Uint8Array(await data.arrayBuffer())
        if (signal?.aborted) throw aborted()
        if (bytes.byteLength === 0 || bytes.byteLength > EXTERNAL_IMAGE_MAX_BYTES) {
          return { ok: false, error: { code: 'shared/attachment-invalid', message: 'This image is empty or too large to send in a shared conversation.' } }
        }
        let width = 1
        let height = 1
        try {
          if (typeof createImageBitmap === 'function') {
            const bitmap = await createImageBitmap(data)
            width = bitmap.width
            height = bitmap.height
            bitmap.close?.()
          }
        } catch { /* dimensions are presentation-only; the Host validates the real image */ }
        try { onProgress?.({ loaded: bytes.byteLength, total: bytes.byteLength }) } catch { /* progress is advisory */ }
        const receiptId = rememberExternalImage(sessionId, bytes, mediaType, name)
        return {
          ok: true,
          value: {
            receiptId,
            // The composer reads receiptId for image drafts. Keep a complete reference for any
            // cooperative consumer; it never leaves the browser or replaces Host validation.
            image: {
              attachmentId: receiptId, mediaType, bytes: bytes.byteLength, width, height,
              ...(typeof name === 'string' && name.length > 0 && name.length <= 1024 ? { name } : {}),
            },
          },
        }
      }
      raw.upload = async function (sessionId, ...rest) {
        if (dsh03.external.has(sessionId)) {
          return { ok: false, error: { code: 'shared/attachment-invalid', message: 'Shared conversations can only send images.' } }
        }
        if (!originalUpload) return { ok: false, error: { code: 'shared/attachment-invalid', message: 'File uploads are unavailable.' } }
        return Reflect.apply(originalUpload, this, [sessionId, ...rest])
      }
      raw.__dshSwPatched = true
    }

    function installDsh03ClientAdapter(ctx, translate) {
      ctx.inject(['sessions'], sessionsScope => {
        let adapter = null
        try { adapter = installDshSessionsAdapter(sessionsScope, translate) } catch (error) {
          logDebug('dsh03:install', `sessions ${messageOf(error)}`)
        }
        if (!adapter) return
        const install = (deps, installer) => sessionsScope.inject(deps, scope => {
          try { installer(scope, translate) } catch (error) {
            logDebug('dsh03:install', `${deps.join(',')} ${messageOf(error)}`)
          }
        })
        install(['uiWorkspace'], installDshWorkspaceAdapter)
        install(['modelDirectories'], installDshModelAdapter)
        install(['remoteAccess'], installDshRemoteAccessAdapter)
        install(['commandUi'], installDshCommandsAdapter)
        install(['fileUpload'], installDshFileUploadAdapter)
      })
    }

    // Panel state that must outlive the tab switch that remounts this component: a typed DSH
    // directory and an opened log tail used to vanish every time the user looked at another tab.
    const panelMemory = {
      patchRoot: (() => { try { return localStorage.getItem('sw-patch-root') ?? '' } catch { return '' } })(),
      logTail: null,
      hostName: (() => { try { return localStorage.getItem('sw-host-name') ?? '' } catch { return '' } })(),
      // Sections start closed: the manage page is long, and these two are diagnostics people open
      // on purpose. The choice survives tab switches like the rest of the panel memory.
      sections: (() => {
        try { return JSON.parse(localStorage.getItem('sw-sections') ?? '{}') ?? {} } catch { return {} }
      })(),
    }
    const panelListeners = new Set()
    function subscribePanelMemory(listener) {
      panelListeners.add(listener)
      return () => { panelListeners.delete(listener) }
    }
    function notifyPanelMemory() { for (const listener of panelListeners) listener() }
    function rememberPatchRoot(next) {
      panelMemory.patchRoot = next
      try { localStorage.setItem('sw-patch-root', next) } catch { /* ignore */ }
      notifyPanelMemory()
    }
    function rememberLogTail(next) {
      panelMemory.logTail = next
      notifyPanelMemory()
    }
    function rememberHostName(value) {
      panelMemory.hostName = value
      try { localStorage.setItem('sw-host-name', value) } catch { /* ignore */ }
      notifyPanelMemory()
    }
    function rememberSection(id, open) {
      panelMemory.sections = { ...panelMemory.sections, [id]: open }
      try { localStorage.setItem('sw-sections', JSON.stringify(panelMemory.sections)) } catch { /* ignore */ }
      notifyPanelMemory()
    }

    function waitForAbort(signal) {
      if (signal.aborted) return Promise.resolve()
      return new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
    }

    const debugLines = []
    let debugOn = (() => { try { return localStorage.getItem('sw-debug') === '1' } catch { return false } })()
    let debugFlush = null
    const debugListeners = new Set()

    function subscribeDebug(listener) {
      debugListeners.add(listener)
      return () => { debugListeners.delete(listener) }
    }

    function setDebugOn(next) {
      if (debugOn === next) return
      debugOn = next
      try { localStorage.setItem('sw-debug', debugOn ? '1' : '0') } catch { /* ignore */ }
      for (const listener of debugListeners) listener()
    }

    function toggleDebug(next = !debugOn) {
      setDebugOn(next)
      if (next) logDebug('debug', { on: true })
    }

    function flushDebug() {
      debugFlush = null
      const lines = debugLines.splice(0, debugLines.length)
      if (lines.length === 0) return
      void callControl('debugLog', { lines }).catch(() => {})
    }

    function logDebug(tag, payload) {
      if (!debugOn) return
      let text
      try {
        text = typeof payload === 'string' ? payload : JSON.stringify(payload)
      } catch {
        text = String(payload)
      }
      debugLines.push(`${new Date().toISOString()} ${tag} ${text ?? ''}`.trim())
      if (debugLines.length > 400) debugLines.splice(0, debugLines.length - 400)
      if (debugFlush === null) debugFlush = setTimeout(flushDebug, 700)
    }

    function Button({ children, onClick, disabled, pressed, tone = 'secondary', small, type = 'button', title, style, variant: explicitVariant }) {
      const variant = explicitVariant ?? (pressed || tone === 'primary' ? 'primary' : tone === 'quiet' || tone === 'plain' || pressed === false ? 'ghost' : 'outline')
      const buttonStyle = tone === 'danger' && !disabled ? { ...style, color: 'var(--dsw-alias-state-error-primary)' } : style
      return h(NativeButton, { type, title, disabled, onClick, 'aria-pressed': pressed,
        variant, size: small ? 'sm' : 'md', style: buttonStyle, className: 'dsh-sw-button' }, children)
    }

    function Field({ label, value, onChange, placeholder, type = 'text', min, max, style }) {
      return h('label', { style: { ...styles.label, ...style } },
        h('span', null, label),
        h(Input, { type, value: value ?? '', placeholder, min, max, onChange: event => onChange(event.target.value), className: 'dsh-sw-input' }),
      )
    }

    function TextArea({ label, value, onChange, placeholder, rows = 5, readOnly = false, style }) {
      return h('label', { style: { ...styles.label, ...style } },
        h('span', null, label),
        h('textarea', { value: value ?? '', placeholder, rows, readOnly, onChange: event => onChange?.(event.target.value), className: 'dsh-sw-control', style: { ...styles.textarea, ...(readOnly ? { opacity: 0.88 } : null) } }),
      )
    }

    function SelectField({ label, value, options, onChange, placeholder, disabled }) {
      return h('label', { style: styles.label },
        h('span', null, label),
        h('select', { value: value ?? '', disabled, onChange: event => onChange(event.target.value), className: 'dsh-sw-control', style: { ...styles.input, cursor: disabled ? 'not-allowed' : 'pointer' } },
          h('option', { value: '' }, placeholder),
          ...(options || []).map(option => h('option', { key: option.id, value: option.id }, option.title)),
        ),
      )
    }

    function Badge({ children, tone = 'neutral' }) {
      const colors = tone === 'success'
        ? { color: 'var(--dsw-alias-state-success-primary)', background: 'var(--dsw-alias-state-success-tertiary)' }
        : tone === 'warning'
          ? { color: 'var(--dsw-alias-state-warn-label)', background: 'var(--dsw-alias-state-warn-tertiary)' }
          : tone === 'danger'
            ? { color: 'var(--dsw-alias-state-error-primary)', background: 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent)' }
            : {}
      return h('span', { style: { ...styles.badge, ...colors } }, children)
    }

    function Icon({ kind = 'folder', size = 16 }) {
      let children
      if (kind === 'file') children = h(React.Fragment, null,
        h('path', { d: 'M5 2.75h6l4 4v10.5H5z' }), h('path', { d: 'M11 2.75v4h4M7.5 10h5M7.5 13h5' }),
      )
      else if (kind === 'people') children = h(React.Fragment, null,
        h('circle', { cx: 8, cy: 6, r: 2.5 }), h('path', { d: 'M3.5 15.5c.5-2.5 2-3.8 4.5-3.8s4 1.3 4.5 3.8' }), h('path', { d: 'M12.5 4.5a2.3 2.3 0 0 1 0 4.5M14 11.5c1.6.2 2.5 1.3 2.8 3' }),
      )
      else children = h(React.Fragment, null,
        h('path', { d: 'M2.5 5.5h5l1.5 1.6h8.5v8.8H2.5z' }), h('path', { d: 'M2.5 7.1h15' }),
      )
      return h('svg', { width: size, height: size, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false, style: { display: 'block', flex: 'none' } }, children)
    }

    function statusLabel(t, status) {
      const key = ({ pending: 'statusPending', approved: 'statusApproved', paused: 'statusPaused', rejected: 'statusRejected', revoked: 'statusRevoked', offline: 'statusOffline' })[status]
      return t(key || 'statusUnknown')
    }

    function useTabFocusCue() {
      const [focusedId, setFocusedId] = useState(null)
      const pointerFocus = useRef(false)
      return {
        focusedId,
        keyboard: () => { pointerFocus.current = false },
        events: id => ({
          onPointerDown: () => { pointerFocus.current = true; setFocusedId(null) },
          onPointerUp: () => { pointerFocus.current = false },
          onPointerCancel: () => { pointerFocus.current = false },
          onFocus: () => { if (!pointerFocus.current) setFocusedId(id) },
          onBlur: () => setFocusedId(current => current === id ? null : current),
        }),
      }
    }

    function moveTabFocus(event, tabs, selected, idPrefix, onSelect) {
      const index = tabs.findIndex(item => item.id === selected)
      let nextIndex
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % tabs.length
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + tabs.length) % tabs.length
      else if (event.key === 'Home') nextIndex = 0
      else if (event.key === 'End') nextIndex = tabs.length - 1
      else return
      event.preventDefault()
      const next = tabs[nextIndex]
      onSelect(next.id)
      event.currentTarget.parentElement?.querySelector(`#${idPrefix}${next.id}`)?.focus()
    }

    function statusTone(status) {
      if (status === 'approved') return 'success'
      if (status === 'pending' || status === 'paused') return 'warning'
      if (status === 'rejected' || status === 'revoked') return 'danger'
      return 'neutral'
    }

    function SidebarIcon({ size = 18 }) {
      return h(Icon, { kind: 'folder', size })
    }

    const truncate = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
    const compactRow = { ...styles.treeButton, minHeight: 28, padding: '3px 6px', gap: 5 }
    const nativeSidebarRow = {
      display: 'flex', alignItems: 'center', gap: 'var(--dsh-sidebar-label-gap, 6px)',
      width: '100%', minWidth: 0, height: 32, minHeight: 32, padding: '0 8px',
      boxSizing: 'border-box', border: 0,
      borderInline: 'var(--dsh-sidebar-paint-inset, 3px) solid transparent',
      borderRadius: 'var(--dsw-radius-md)', background: 'transparent', backgroundClip: 'padding-box',
      color: 'var(--dsw-alias-label-primary)', font: 'inherit', fontSize: 14, lineHeight: '20px',
      textAlign: 'left', cursor: 'pointer',
    }
    const sidebar = {
      wrap: { boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 auto', minWidth: 0, padding: '4px 8px 6px', overflowX: 'hidden' },
      head: { display: 'flex', alignItems: 'center', gap: 4 },
      headToggle: { ...nativeSidebarRow, flex: '1 1 auto', justifyContent: 'flex-start', fontWeight: 500 },
      quickActions: { display: 'flex', alignItems: 'center', gap: 6, width: '100%', minWidth: 0 },
      quickAction: { flex: '1 1 0', minWidth: 0, justifyContent: 'center' },
      count: { display: 'inline-flex', alignItems: 'center', flex: 'none', marginLeft: 'auto', paddingInline: 4, color: 'var(--dsw-alias-label-tertiary)', fontSize: 12, lineHeight: '18px', fontVariantNumeric: 'tabular-nums' },
      groups: { display: 'flex', flexDirection: 'column', gap: 2, margin: 0, padding: 0, maxHeight: 'min(240px, 34vh)', overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', listStyle: 'none' },
      roomItem: { minWidth: 0, listStyle: 'none' },
      roomButton: { ...nativeSidebarRow, width: 'auto', flex: '1 1 auto', paddingInlineStart: 'calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px))' },
      rowActive: { background: 'var(--dsw-alias-interactive-bg-hover)' },
      iconButton: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 28, height: 28, flex: 'none', padding: 0, border: 0, borderRadius: 'var(--dsw-radius-sm)', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer' },
      status: { display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0, fontSize: 12, lineHeight: '18px', whiteSpace: 'nowrap' },
      dot: { width: 6, height: 6, borderRadius: '50%', background: 'currentColor', flex: 'none' },
      children: { display: 'flex', flexDirection: 'column', gap: 1, margin: '0 0 4px 34px', padding: '0 0 0 10px', borderLeft: '1px solid var(--dsw-alias-border-l2)', listStyle: 'none' },
      child: { ...nativeSidebarRow, height: 28, minHeight: 28, paddingInline: 8, fontSize: 13, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' },
      empty: { padding: '8px 12px', color: 'var(--dsw-alias-label-tertiary)', fontSize: 13, lineHeight: '18px', listStyle: 'none' },
      menu: { display: 'flex', flexDirection: 'column', gap: 2, margin: '0 0 4px 34px', padding: 4, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 'var(--dsw-radius-md)', background: 'var(--dsw-alias-bg-overlay)' },
      menuItem: { ...nativeSidebarRow, height: 32, minHeight: 32, paddingInline: 8, borderRadius: 'var(--dsw-radius-sm)', fontSize: 13, lineHeight: '20px', whiteSpace: 'nowrap' },
    }

    function WorkspaceActions({ title, t, disabled, onFolder, onRoom, children }) {
      const [open, setOpen] = useState(false)
      const trigger = useRef(null)
      const action = useRef(null)
      const label = t('workspaceMore', { title })
      useEffect(() => { if (open && !disabled) action.current?.focus() }, [open, disabled])
      function close(restore = false) {
        setOpen(false)
        if (restore) trigger.current?.focus()
      }
      return h('div', {
        style: { position: 'relative', flex: '1 1 auto', minWidth: 0 },
        onBlur: event => { if (!event.currentTarget.contains(event.relatedTarget)) close() },
        onKeyDown: event => {
          if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true) }
          else if (open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); action.current?.focus() }
        },
      },
      h('div', { style: { display: 'flex', alignItems: 'center', minWidth: 0, width: '100%' } }, children,
        h('button', { ref: trigger, type: 'button', disabled, 'aria-label': label, 'aria-expanded': open && !disabled, 'aria-haspopup': 'menu', title: label,
          'data-sidebar-menu-trigger': true,
          className: 'dsh-sw-hit dsh-sw-menu-trigger',
          style: sidebar.iconButton,
          onKeyDown: event => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true) } },
          onClick: () => setOpen(value => !value) }, '⋯')),
      open && !disabled ? h('div', { role: 'menu', 'aria-label': label, className: 'dsh-sw-menu', style: sidebar.menu },
      h('button', { ref: action, type: 'button', role: 'menuitem', className: 'dsh-sw-hit', style: sidebar.menuItem, onClick: () => { close(); onRoom() } },
        h(Icon, { kind: 'people', size: 14 }), t('enterRoom')),
      h('button', { type: 'button', role: 'menuitem', className: 'dsh-sw-hit', style: sidebar.menuItem, onClick: () => { close(); onFolder() } },
        h(Icon, { kind: 'folder', size: 14 }), t('viewFolder'))) : null)
    }

    function roomStateColor(room) {
      const state = room.paused ? 'paused' : room.state || 'offline'
      if (room.identityMismatch || room.error || state === 'rejected' || state === 'revoked') return 'var(--dsw-alias-state-error-primary)'
      if (state === 'pending' || state === 'paused') return 'var(--dsw-alias-state-warn-label)'
      if (state === 'approved') return 'var(--dsw-alias-state-success-primary)'
      return 'var(--dsw-alias-label-tertiary)'
    }

    function SharedSidebar({ t, wide, openNavigation, createConversation, onSetup }) {
      const [open, setOpen] = useState(true)
      const [expanded, setExpanded] = useState({})
      const watching = wide && open
      const snapshot = useSyncExternalStore(watching ? rooms.subscribeState : noopSubscribe, rooms.getState)
      const indexes = useSyncExternalStore(watching ? rooms.subscribeIndexes : noopSubscribe, rooms.getIndexes)
      const nav = useSyncExternalStore(rooms.subscribeNavigation, rooms.getNavigation)
      const joined = snapshot.joined.map(share => ({ ...share, role: 'collaborator', permissions: roomPermissions(share.permissions) }))
      const rows = joined
      const expansionKey = JSON.stringify(rows.filter(room => expanded[room.id] && rooms.canRead(room.id)).map(room => [room.id, room.catalogRevision]))
      useEffect(() => {
        if (!watching) return
        for (const [id] of JSON.parse(expansionKey)) void rooms.loadIndex(id)
      }, [watching, expansionKey])
      const go = (room, view, conversationId) => openNavigation({ shareId: room?.id ?? null, view, conversationId })
      function roomRow(room) {
        const readable = rooms.canRead(room.id)
        const available = readable
        const canCreate = readable && room.permissions?.newConversation === true
        const shown = readable && !!expanded[room.id]
        const index = rooms.readIndex(indexes, room.id)
        const state = room.state || 'offline'
        const stateText = room.identityMismatch ? t('hostIdentityMismatch')
          : room.error ? t('pairingError', { error: room.error }) : statusLabel(t, state)
        const visibleState = room.identityMismatch || room.error ? t('statusRejected') : stateText
        return h('li', { key: room.id, style: sidebar.roomItem },
          h(WorkspaceActions, { title: room.title || room.id, t, disabled: !available,
            onRoom: () => go(room, 'room'), onFolder: () => go(room, 'files') },
          h('button', { type: 'button', 'data-sidebar-room-row': true, className: 'dsh-sw-hit', style: { ...sidebar.roomButton, ...(nav.shareId === room.id ? sidebar.rowActive : null) },
                'aria-expanded': available ? shown : undefined,
                'aria-current': nav.shareId === room.id ? 'page' : undefined,
                onClick: () => available ? setExpanded(previous => ({ ...previous, [room.id]: !shown })) : go(room, 'room'),
                title: room.title || room.id },
                h('span', { 'aria-hidden': true, style: { color: 'var(--dsw-alias-label-tertiary)', flex: 'none' } }, shown ? '⌄' : '›'),
                h(Icon, { kind: 'folder', size: 16 }),
                h('span', { style: { ...truncate, flex: '1 1 auto' } }, room.title || room.id),
                h('span', { style: { ...sidebar.status, color: roomStateColor(room) } },
                  h('span', { 'aria-hidden': true, style: sidebar.dot }), visibleState))),
          shown ? h('ul', { style: sidebar.children },
            index?.loading ? h('li', { style: styles.subtle, role: 'status' }, t('loading')) : null,
            index?.error ? h('li', null, h('button', { type: 'button', title: index.error, className: 'dsh-sw-hit', style: sidebar.child, onClick: () => { void rooms.loadIndex(room.id, true) } }, t('reload'))) : null,
            canCreate ? h('li', null, h('button', { type: 'button', className: 'dsh-sw-hit', style: sidebar.child, onClick: () => { void createConversation(room.id) } }, h('span', { 'aria-hidden': true }, '+'), h('span', { style: truncate }, t('newConversation')))) : null,
            index?.items?.length === 0 ? h('li', { style: { ...styles.subtle, padding: '3px 5px', listStyle: 'none' } }, t('conversationsEmpty')) : null,
            ...list(index?.items).map(item => h('li', { key: item.id }, h('button', { type: 'button', className: 'dsh-sw-hit',
              'aria-current': nav.shareId === room.id && nav.conversationId === item.id ? 'page' : undefined,
              style: { ...sidebar.child, ...(nav.shareId === room.id && nav.conversationId === item.id ? styles.selectedTab : null) },
              title: item.history ? `${item.title} · ${t('historySnapshot')}` : item.title,
              onClick: () => go(room, 'conversations', item.id) }, h(Icon, { kind: 'file', size: 14 }), h('span', { style: truncate }, item.title || item.id))))) : null)
      }
      if (!wide) return h('button', { type: 'button', className: 'dsh-sw-hit', style: { ...compactRow, width: 36, justifyContent: 'center' }, 'aria-label': t('navLabel'), title: t('navLabel'),
        onClick: () => go(rows[0] ?? null, 'room') }, h(SidebarIcon, { size: 16 }))
      return h('section', { 'aria-label': t('navLabel'), 'data-shared-workspaces-sidebar': true, style: sidebar.wrap },
        h('style', null, '[data-shared-workspaces-sidebar] [data-sidebar-room-row]:hover, [data-shared-workspaces-sidebar] [data-sidebar-room-row]:focus-visible, [data-shared-workspaces-sidebar] [data-sidebar-room-row][aria-expanded="true"], [data-shared-workspaces-sidebar] [data-sidebar-header]:hover, [data-shared-workspaces-sidebar] [data-sidebar-header]:focus-visible, [data-shared-workspaces-sidebar] [data-sidebar-header][aria-expanded="true"] { background-color: var(--dsw-alias-interactive-bg-hover) !important; } [data-shared-workspaces-sidebar] [data-sidebar-room-row]:focus-visible, [data-shared-workspaces-sidebar] [data-sidebar-header]:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: -2px; } [data-shared-workspaces-sidebar] [data-sidebar-menu-trigger]:hover, [data-shared-workspaces-sidebar] [data-sidebar-menu-trigger]:focus-visible { background-color: var(--dsw-alias-interactive-bg-hover); }'),
        h('div', { style: sidebar.head },
          h('button', { type: 'button', 'data-sidebar-header': true, className: 'dsh-sw-hit', style: { ...sidebar.headToggle, ...(open ? sidebar.rowActive : null) }, 'aria-expanded': open, onClick: () => setOpen(value => !value) },
            h('span', { 'aria-hidden': true, style: { color: 'var(--dsw-alias-label-tertiary)' } }, open ? '⌄' : '›'),
            h(SidebarIcon, { size: 15 }), h('span', { style: truncate }, t('navLabel')),
            rows.length ? h('span', { style: sidebar.count }, String(rows.length)) : null)),
        open ? h(React.Fragment, null,
          h('ul', { style: sidebar.groups },
            snapshot.error ? h('li', { style: styles.error, role: 'status' }, snapshot.error) : null,
            !rows.length ? h('li', { style: sidebar.empty }, t('joinedEmpty')) : null,
            ...joined.map(roomRow),
          ),
          h('div', { style: sidebar.quickActions },
            h(Button, { small: true, tone: 'primary', style: sidebar.quickAction, title: t('createRoom'), onClick: () => onSetup('create') }, t('quickCreate')),
            h(Button, { small: true, tone: 'quiet', style: sidebar.quickAction, title: t('joinRoom'), onClick: () => onSetup('join') }, t('quickJoin')),
          )) : null)
    }

    function SharedRowBadge({ sessionId, useWorkspaces, t }) {
      const workspaceId = useWorkspaces(state => {
        const raw = state?.workspaces ?? state?.items ?? []
        const list = Array.isArray(raw) ? raw : Object.values(raw ?? {})
        return list.find(item => Array.isArray(item?.sessionIds) && item.sessionIds.includes(sessionId))?.id
      })
      const shared = useSyncExternalStore(rooms.subscribeState, () => rooms.isSessionShared(sessionId, workspaceId))
      if (!shared) return null
      return h('span', {
        title: t('sharedWorkspaceBadge'),
        'aria-label': t('sharedWorkspaceBadge'),
        style: { display: 'inline-flex', alignItems: 'center', flexShrink: 0, paddingInline: 2,
          color: 'var(--dsw-alias-label-secondary)' },
      }, h(Icon, { kind: 'people', size: 16 }))
    }

    function Section({ title, children, action }) {
      return h('section', { style: styles.section },
        h('div', { style: styles.spread }, h('h2', { style: styles.sectionHeading }, title), action || null),
        children,
      )
    }

    /**
     * A section that can be folded away. The whole heading is the control (a button, so it works
     * from the keyboard); closed sections render no body at all, which also stops a long log from
     * being re-rendered every time the panel refreshes.
     */
    function CollapsibleSection({ id, title, open, onToggle, t, children }) {
      return h('section', { style: styles.section },
        h('button', {
          type: 'button',
          className: 'dsh-sw-hit',
          'aria-expanded': open ? 'true' : 'false',
          'aria-controls': `sw-section-${id}`,
          'aria-label': t(open ? 'sectionCollapse' : 'sectionExpand', { title }),
          style: { ...styles.spread, width: '100%', background: 'transparent', border: 'none', padding: 0,
            cursor: 'pointer', font: 'inherit', color: 'inherit', textAlign: 'left', alignItems: 'center' },
          onClick: onToggle,
        },
          h('h2', { style: styles.sectionHeading }, title),
          h('span', { style: { ...styles.subtle, fontSize: 12 } }, open ? '▾' : '▸')),
        open ? h('div', { id: `sw-section-${id}` }, children) : null,
      )
    }

    function AutoApprovalDialog({ t, label, onCancel, onConfirm }) {
      const dialog = useRef(null)
      useEffect(() => {
        const node = dialog.current
        node.showModal()
        node.querySelector('button')?.focus()
        return () => { if (node.open) node.close() }
      }, [])
      return h('dialog', {
        ref: dialog, className: 'dsh-sw-dialog', 'aria-labelledby': 'dsh-auto-approval-title', 'aria-describedby': 'dsh-auto-approval-text',
        onCancel: event => { event.preventDefault(); onCancel() },
        style: { boxSizing: 'border-box', width: 'min(440px, calc(100vw - 32px))', padding: 0, border: 'none',
          borderRadius: 12, color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-layer-1)' },
      },
      h('style', null, 'dialog[aria-labelledby="dsh-auto-approval-title"]::backdrop { background: var(--dsw-alias-bg-mask-3); }'),
      h('div', { style: styles.card },
        h('h2', { id: 'dsh-auto-approval-title', style: styles.sectionHeading }, t('confirmAutoApproval')),
        h('p', { id: 'dsh-auto-approval-text', style: { ...styles.muted, margin: 0, overflowWrap: 'anywhere' } }, t('autoApprovalExplain', { label })),
        h('div', { style: { ...styles.row, justifyContent: 'flex-end' } },
          h(Button, { onClick: onCancel }, t('cancel')),
          h(Button, { tone: 'primary', onClick: onConfirm }, t('trustCollaborator')),
        ),
      ))
    }

    function FileActionDialog({ t, kind, entry, busy, onClose, onSubmit }) {
      const [value, setValue] = useState(kind === 'rename' && entry ? entry.name : '')
      const [validation, setValidation] = useState('')
      const title = kind === 'folder' ? t('newFolder') : kind === 'rename' ? t('rename') : t('delete')
      const submit = event => {
        event?.preventDefault?.()
        if (busy) return
        if (kind === 'delete') { onSubmit(''); return }
        const trimmed = value.trim()
        if (!trimmed || trimmed === '.' || trimmed === '..' || /[\\/]/.test(trimmed)) {
          setValidation(t('invalidFileName'))
          return
        }
        setValidation('')
        onSubmit(trimmed)
      }
      return h(Modal, {
        open: true, title, closeLabel: t('cancel'), onClose: () => { if (!busy) onClose() },
        footer: h(React.Fragment, null,
          h(Button, { disabled: busy, onClick: onClose }, t('cancel')),
          h(Button, { tone: 'primary', disabled: busy, onClick: submit }, kind === 'delete' ? t('delete') : kind === 'folder' ? t('newFolder') : t('rename')),
        ),
      }, h('form', { style: styles.stack, onSubmit: submit },
        kind === 'delete'
          ? h('div', { style: styles.warning }, t('confirmDeleteEntry', { name: entry?.name ?? '' }))
          : h(Field, {
              label: kind === 'folder' ? t('folderName') : t('renameTo'), value, onChange: setValue,
              placeholder: kind === 'folder' ? t('folderPlaceholder') : entry?.name ?? '',
            }),
        validation ? h('div', { style: styles.error, role: 'alert' }, validation) : null,
        h('button', { type: 'submit', style: { display: 'none' } }, title),
      ))
    }

    function RenameNameDialog({ t, title, label, hint, initial, maxLength, busy, onClose, onSubmit }) {
      const [value, setValue] = useState(initial || '')
      const [validation, setValidation] = useState('')
      const valid = Boolean(value.trim()) && value.length <= maxLength
      const submit = event => {
        event?.preventDefault?.()
        if (busy) return
        if (!valid) { setValidation(t('invalidName', { max: maxLength })); return }
        setValidation('')
        onSubmit(value.trim())
      }
      return h(Modal, {
        open: true, title, closeLabel: t('cancel'), onClose: () => { if (!busy) onClose() },
        footer: h(React.Fragment, null,
          h(Button, { disabled: busy, onClick: onClose }, t('cancel')),
          h(Button, { tone: 'primary', disabled: busy || !valid, onClick: submit }, t('saveName')),
        ),
      }, h('form', { style: styles.stack, onSubmit: submit },
        h(Field, { label, value, onChange: next => { setValue(next); setValidation('') }, placeholder: initial || '' }),
        hint ? h('div', { style: styles.subtle }, hint) : null,
        validation ? h('div', { style: styles.error, role: 'alert' }, validation) : null,
        h('button', { type: 'submit', style: { display: 'none' } }, t('saveName')),
      ))
    }

    function RoomConnectionForm({ t, room, owner, busy, refreshing, interfaces, error, onRefresh, onSubmit }) {
      const [address, setAddress] = useState(room.address || '')
      const [port, setPort] = useState('')
      const [local, setLocal] = useState('')
      const [validation, setValidation] = useState('')
      const overlay = room.mode === 'overlay'
      const savedAddress = owner ? room.address : room.localAddress
      const savedOption = savedAddress ? t('savedInterface', { address: savedAddress }) : t('chooseInterface')
      function submit(event) {
        event.preventDefault()
        if (busy) return
        const nextAddress = address.trim()
        const nextPort = port.trim()
        if (!owner && (!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(nextAddress) || nextAddress.split('.').some(part => Number(part) > 255))) {
          setValidation(t('invalidEndpointAddress'))
          return
        }
        if (nextPort && (!/^\d+$/.test(nextPort) || Number(nextPort) < 1024 || Number(nextPort) > 65535)) {
          setValidation(t('invalidPortRange'))
          return
        }
        if (overlay && ((local && !interfaces.some(item => item.id === local)) || (!local && !savedAddress))) {
          setValidation(t('selectOverlayAddress'))
          return
        }
        setValidation('')
        const params = { shareId: room.id, ...(nextPort ? { port: Number(nextPort) } : {}) }
        if (owner) onSubmit({ ...params, ...(overlay && local ? { address: local } : {}) })
        else onSubmit({ ...params, address: nextAddress, ...(overlay && local ? { localAddress: local } : {}) })
      }
      return h('form', { style: styles.stack, onSubmit: submit },
        h('div', { style: styles.row },
          !owner ? h(Field, { label: t('endpointHost'), value: address, onChange: setAddress }) : null,
          h(Field, { label: room.port ? t('savedPort', { port: room.port }) : t('port'), type: 'number', min: 1024, max: 65535, value: port, onChange: setPort, placeholder: room.port ? String(room.port) : '47821' }),
        ),
        overlay ? h('div', { style: styles.row },
          h(SelectField, { label: t('interfaceField'), value: local, options: interfaces, onChange: setLocal, placeholder: savedOption, disabled: busy }),
          h(Button, { small: true, disabled: busy || refreshing, onClick: onRefresh }, t(refreshing ? 'loading' : 'refreshInterfaces')),
        ) : null,
        validation || (overlay && error) ? h('p', { style: { ...styles.subtle, margin: 0 }, role: 'status' }, validation || error) : null,
        h('div', { style: styles.row }, h(Button, { tone: 'primary', type: 'submit', disabled: busy }, t(owner ? 'restoreSharing' : 'updateEndpoint'))),
      )
    }

    function historyTurns(messages, hasOlder) {
      const turns = []
      let turn, message
      for (const [index, part] of messages.entries()) {
        const identified = Number.isSafeInteger(part.seq)
        // Legacy peers omit seq. Counting backward keeps keys stable as pages prepend.
        const messageKey = identified ? `message:${part.seq}` : `legacy:${index - messages.length}`
        const fragment = { key: identified ? `${messageKey}:${part.offset ?? 0}` : messageKey, text: part.text }
        if (message?.key === messageKey) {
          message.fragments.push(fragment)
          continue
        }
        const number = Number.isSafeInteger(part.turn) && part.turn >= 0 ? part.turn : undefined
        const userStart = part.role === 'user'
        const startsTurn = !turn || (number === undefined ? userStart : turn.number !== number)
        if (startsTurn) {
          const partial = !turn && hasOlder && (!userStart || part.offset > 0)
          turn = { key: messageKey, number, partial, messages: [] }
          turns.push(turn)
        }
        message = { key: messageKey, role: part.role, fragments: [fragment] }
        turn.messages.push(message)
      }
      return turns
    }

    function RoomList({ t, entries, owner, pending, busy, onOpen }) {
      return h(Section, { title: t(owner ? 'myHosted' : 'myJoined') },
        !entries.length ? h('div', { style: styles.muted }, t(owner ? 'hostedEmpty' : 'joinedEmpty')) :
          h('div', null, entries.map(room => {
            const status = room.state || 'offline'
            const count = pending?.get(room.id)
            return h('article', { key: room.id, style: styles.roomRow },
              h('div', { style: styles.roomName }, h(Icon, { kind: 'folder' }), h('span', null, room.title || room.id)),
              count ? h('span', { style: styles.subtle }, t('pendingCount', { count })) : null,
              h(Badge, { tone: owner ? (room.paused ? 'warning' : 'success') : statusTone(status) },
                owner ? t(room.paused ? 'statusPaused' : 'activeRoom') : statusLabel(t, status)),
              h(Button, { small: true, disabled: busy, 'aria-label': t('openRoomNamed', { name: room.title || room.id }), onClick: () => onOpen(room, 'room') }, t('enterRoom')),
              !owner && (room.identityMismatch || room.error) ? h('div', { style: { ...styles.error, width: '100%' }, role: 'alert' },
                room.identityMismatch ? t('hostIdentityMismatch') : t('pairingError', { error: room.error })) : null,
              owner && room.paused && room.autoReconnectError ? h('div', { style: { ...styles.error, width: '100%' }, role: 'alert' },
                t('autoReconnectFailed', { error: room.autoReconnectError })) : null,
            )
          })),
      )
    }

    // DSH mounts the dialog in a portal. Keep drafts local so typing never invalidates the room list.
    function SetupDialog({ t, kind, snapshot, onClose, onRoom, startMode = 'tailscale' }) {
      const joining = kind === 'join'
      const creating = kind === 'create'
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [hostName, setHostName] = useState(panelMemory.hostName)
      const [workspaces, setWorkspaces] = useState([])
      const [workspaceError, setWorkspaceError] = useState('')
      const [port, setPort] = useState('47821')
      const [hostMode, setHostMode] = useState(startMode)
      // IPv6 extras stay behind a toggle so all three modes start at the same height.
      const [ipv6More, setIpv6More] = useState(false)
      const [ipv6List, setIpv6List] = useState([])
      const [ipv6Error, setIpv6Error] = useState('')
      const [ipv6Rejected, setIpv6Rejected] = useState([])
      const [interfaces, setInterfaces] = useState([])
      const [interfaceError, setInterfaceError] = useState('')
      const [scanningInterfaces, setScanningInterfaces] = useState(false)
      const [hostAddress, setHostAddress] = useState('')
      const [joinAddress, setJoinAddress] = useState('')
      const [workspaceId, setWorkspaceId] = useState('')
      const [joinInvite, setJoinInvite] = useState('')
      const [joinLabel, setJoinLabel] = useState('')
      const overlayInvite = /^dshshare[23]:/.test(joinInvite.trim())
      const ipv6Invite = /^dshshare6:/.test(joinInvite.trim())
      const saved = creating && snapshot.hosted.find(room => room.paused && room.workspaceId === workspaceId)
      const needsListener = !joining && !saved && !snapshot.listening
      const title = t(joining ? 'joinRoom' : creating ? 'createRoom' : 'startListener')
      const submitting = useRef(false)
      const alive = useRef(true)
      useEffect(() => {
        alive.current = true
        return () => { alive.current = false }
      }, [])

      async function refreshInterfaces() {
        if (scanningInterfaces) return
        setScanningInterfaces(true)
        setInterfaceError('')
        try {
          const listed = await callControl('interfaces')
          const available = Array.isArray(listed) ? listed.filter(item => item && typeof item.address === 'string' && typeof item.name === 'string') : []
          setInterfaces(available)

          setJoinAddress(address => available.some(item => item.address === address) ? address : '')
          if (!available.length) setInterfaceError(t('interfacesUnavailable'))
        } catch (interfaceLoadError) {
          setInterfaces([])

          setJoinAddress('')
          setInterfaceError(messageOf(interfaceLoadError))
        } finally {
          setScanningInterfaces(false)
        }
      }

      useEffect(() => {
        let current = true
        if (!creating) return
        callControl('workspaces').then(result => {
          if (current) { setWorkspaces(list(result)); setWorkspaceError('') }
        }).catch(error => { if (current) setWorkspaceError(messageOf(error)) })
        return () => { current = false }
      }, [creating])
      useEffect(() => {
        if ((needsListener && hostMode === 'overlay') || overlayInvite) void refreshInterfaces()
        if (needsListener && hostMode === 'ipv6') void refreshIpv6()
      }, [needsListener, hostMode, overlayInvite])

      useEffect(() => {
        if (hostMode === 'overlay' && !scanningInterfaces && !interfaces.some(item => item.address === hostAddress)) setHostAddress('')
      }, [hostMode, scanningInterfaces, interfaces, hostAddress])

      function chooseMode(next) {
        if (next === hostMode) return
        setHostMode(next)
        setHostAddress('')
        setError('')
      }

      function overlayInterfaceOptions() {
        return interfaces.map(item => ({
          id: item.address,
          title: `${item.name} · ${item.address}`,
        }))
      }

      async function refreshIpv6() {
        setIpv6Error('')
        try {
          const result = await callControl('ipv6Addresses', {})
          const usable = Array.isArray(result?.usable) ? result.usable : Array.isArray(result) ? result : []
          const rejected = Array.isArray(result?.rejected) ? result.rejected : []
          setIpv6List(usable)
          setIpv6Rejected(rejected)
          if (!usable.length) setIpv6Error(t('ipv6None'))
        } catch (error) {
          setIpv6Error(messageOf(error))
        }
      }

      // Human wording for why an address on this machine cannot be used.
      function ipv6ReasonText(reason) {
        if (reason === 'link-local') return t('ipv6ReasonLinkLocal')
        if (reason === 'loopback') return t('ipv6ReasonLoopback')
        if (reason === 'unique-local') return t('ipv6ReasonUniqueLocal')
        if (reason === 'ipv4-mapped') return t('ipv6ReasonIpv4Mapped')
        if (reason === 'internal') return t('ipv6ReasonInternal')
        return t('ipv6ReasonOther')
      }

      function listenerFields() {
        const value = port.trim()
        if (value && (!/^\d+$/.test(value) || Number(value) < 1024 || Number(value) > 65535)) {
          setError(t('invalidPortRange'))
          return
        }
        if (hostMode === 'overlay' && !interfaces.some(item => item.address === hostAddress)) {
          setError(t('selectOverlayAddress'))
          return
        }
        // A typed address is allowed on purpose: a global IPv6 that Windows hides from the picker
        // (temporary addresses, a freshly enabled adapter) still works; the host validates it.
        if (hostMode === 'ipv6' && !hostAddress.trim()) {
          setError(t('selectIpv6Address'))
          return
        }
        return {
          mode: hostMode,
          ...(hostMode === 'overlay' || hostMode === 'ipv6' ? { address: hostAddress } : {}),
          ...(value ? { port: Number(value) } : {}),
        }
      }

      async function submit() {
        if (submitting.current || snapshot.error) return
        if (saved) { onRoom(saved); return }
        if (creating && !workspaceId) { setError(t('noWorkspace')); return }
        if (joining && !joinInvite.trim()) { setError(t('noInvite')); return }
        if (joining && !joinLabel.trim()) { setError(t('noLabel')); return }
        if (overlayInvite && !interfaces.some(item => item.address === joinAddress)) { setError(t('selectOverlayAddress')); return }
        const fields = needsListener && listenerFields()
        if (needsListener && !fields) return
        submitting.current = true
        setBusy(true)
        setError('')
        try {
          if (needsListener) await callControl('start', fields)
          if (!alive.current) return
          if (creating) {
            const result = await callControl('share', { workspaceId, ...(hostName.trim() ? { hostName: hostName.trim() } : {}) })
            rememberHostName(hostName)
            rooms.upsertHosted(result)
            if (alive.current) onRoom(result, t('shareReady'))
          } else if (joining) {
            const result = await callControl('join', { invite: joinInvite.trim(), label: joinLabel.trim(), ...(overlayInvite ? { address: joinAddress } : {}) })
            rooms.upsertJoined(result)
            if (alive.current) onRoom(result, statusLabel(t, result.state || 'pending'))
          } else onClose()
        } catch (failure) {
          setError(messageOf(failure))
        } finally {
          await rooms.refresh(true)
          submitting.current = false
          setBusy(false)
        }
      }

      function renderListenerFields() {
        return h(React.Fragment, null,
        h('span', { style: styles.muted }, t('connectionMode')),
        h('div', { style: styles.row },
          h(Button, { small: true, pressed: hostMode === 'tailscale', disabled: busy, onClick: () => chooseMode('tailscale') }, t('modeTailscale')),
          h(Button, { small: true, pressed: hostMode === 'overlay', disabled: busy, onClick: () => chooseMode('overlay') }, t('modeOverlay')),
          h(Button, { small: true, pressed: hostMode === 'ipv6', disabled: busy, onClick: () => chooseMode('ipv6') }, t('modeIpv6')),
        ),
        // The standalone listener reserves space when switching modes; creation fits its content.
        h('div', { style: creating ? styles.stack : { ...styles.stack, minHeight: 92 } },
          hostMode === 'ipv6'
            ? h(React.Fragment, null,
                h('div', { style: styles.warning }, t('ipv6Instructions')),
                h('div', { style: styles.row },
                  h(SelectField, { label: t('ipv6Field'), value: hostAddress,
                    options: ipv6List.map(item => ({ id: item.address, title: `${item.address}${item.temporary ? t('ipv6Temporary') : ''}` })),
                    onChange: setHostAddress, placeholder: t('ipv6Placeholder'), disabled: busy }),
                  h(Button, { small: true, disabled: busy, onClick: () => { void refreshIpv6() } }, t('refreshInterfaces')),
                  h(Button, { small: true, pressed: ipv6More, onClick: () => setIpv6More(!ipv6More) }, t(ipv6More ? 'ipv6MoreHide' : 'ipv6MoreShow')),
                ),
                ipv6More ? h(React.Fragment, null,
                  h(Field, { label: t('ipv6Manual'), value: hostAddress, onChange: setHostAddress, placeholder: '2408:...' }),
                  ipv6List.find(item => item.address === hostAddress)?.temporary
                    ? h('div', { style: styles.warning, role: 'status' }, t('ipv6TemporaryHint'))
                    : null,
                  ipv6Error ? h('div', { style: styles.subtle, role: 'status' }, ipv6Error) : null,
                  ipv6Rejected.length ? h('div', { style: { ...styles.subtle, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
                    role: 'status', title: t('ipv6Found', { list: ipv6Rejected.map(item => `${item.address}（${ipv6ReasonText(item.reason)}）`).join('；') }) },
                    t('ipv6Found', { list: ipv6Rejected.map(item => `${item.address}（${ipv6ReasonText(item.reason)}）`).join('；') })) : null,
                ) : null,
              )
            : hostMode === 'overlay'
              ? h(React.Fragment, null,
                  h('div', { style: styles.warning }, t('overlayInstructions')),
                  h('div', { style: styles.row },
                    h(SelectField, { label: t('interfaceField'), value: hostAddress, options: overlayInterfaceOptions(), onChange: setHostAddress, placeholder: t('chooseInterface'), disabled: busy }),
                    h(Button, { small: true, disabled: busy || scanningInterfaces, onClick: () => { void refreshInterfaces() } }, scanningInterfaces ? t('loading') : t('refreshInterfaces')),
                  ),
                  interfaceError ? h('div', { style: styles.subtle, role: 'status' }, interfaceError) : null,
                )
              : h(React.Fragment, null,
                  h('div', { style: styles.subtle }, t('tailscaleInstructions')),
                  h('div', { style: styles.muted }, t('tailscaleReady')),
                ),
        ),
          h('details', null,
            h('summary', { style: { ...styles.muted, cursor: 'pointer' } }, t('advancedPort')),
            h(Field, { label: t('port'), value: port, onChange: setPort, placeholder: '47821', type: 'number', min: 1024, max: 65535 })),
          creating ? h('div', { style: styles.subtle }, t('startOnCreate')) : null,
        )
      }

      const blocked = busy || !!snapshot.error || (creating && !workspaceId) || (overlayInvite && (scanningInterfaces || !joinAddress)) ||
        (needsListener && ((hostMode === 'overlay' && (scanningInterfaces || !hostAddress)) || (hostMode === 'ipv6' && !hostAddress.trim())))
      return h(Modal, { className: creating ? 'dsh-sw-create-room' : undefined, open: true, title, closeLabel: t('cancel'), onClose: () => { if (!busy) onClose() },
        footer: h(React.Fragment, null,
          h(Button, { disabled: busy, onClick: onClose }, t('cancel')),
          h(Button, { tone: 'primary', disabled: blocked, onClick: submit }, busy ? t('loading') : saved ? t('enterRoom') : title)),
      }, h('div', { style: styles.dialogBody },
        creating ? h('style', null, '.dsh-sw-create-room[role="dialog"] { width: min(680px, 100%); } .dsh-sw-create-room label { min-width: 0; max-width: 100%; }') : null,
        (error || snapshot.error) ? h('div', { role: 'alert', style: styles.error }, error || snapshot.error) : null,
        joining ? h(React.Fragment, null,
          h(Field, { label: t('inviteField'), value: joinInvite, onChange: setJoinInvite, placeholder: t('invitePlaceholder') }),
          h(Field, { label: t('labelField'), value: joinLabel, onChange: setJoinLabel, placeholder: t('labelPlaceholder') }),
          overlayInvite ? h(React.Fragment, null,
            h('div', { style: styles.warning }, t('overlayInstructions')),
            h('div', { style: styles.row },
              h(SelectField, { label: t('interfaceField'), value: joinAddress, options: overlayInterfaceOptions(), onChange: setJoinAddress, placeholder: t('chooseInterface'), disabled: busy }),
              h(Button, { small: true, disabled: busy || scanningInterfaces, onClick: () => { void refreshInterfaces() } }, scanningInterfaces ? t('loading') : t('refreshInterfaces')),
            ),
            interfaceError ? h('div', { style: styles.subtle, role: 'status' }, interfaceError) : null,
          ) : null,
          ipv6Invite ? h('div', { style: styles.subtle }, t('ipv6InviteHint')) : null,
          h('div', { style: styles.warning }, t('aiApprovalWarning')),
        ) : h(React.Fragment, null,
          creating ? h(React.Fragment, null,
            h('div', { style: styles.createFields },
              h(SelectField, { label: t('workspaceToShare'), value: workspaceId, options: workspaces, onChange: setWorkspaceId, placeholder: t('chooseWorkspace'), disabled: busy }),
              !saved ? h(Field, { label: t('hostNameField'), value: hostName, onChange: value => setHostName(value.slice(0, 40)), placeholder: t('hostNamePlaceholder') }) : null,
            ),
            workspaceError ? h('div', { style: styles.error, role: 'alert' }, workspaceError) : null,
            !workspaces.length && !workspaceError ? h('div', { style: styles.muted }, t('noWorkspaces')) : null,
          ) : null,
          saved ? h('div', { style: styles.muted }, t('sharedPaused')) : needsListener ? renderListenerFields() :
            h('div', { style: styles.muted }, t('listenerOnline') + ' · ' + snapshot.listening.address + ':' + snapshot.listening.port),
          creating && !saved ? h('div', { style: styles.subtle }, t('historyShareNotice')) : null,
        ),
      ))
    }

    // The host page (shared conversation, files, home) replaces the whole main slot, so a drawer
    // inside it would disappear on navigation. Keep only the open flag and start callback here;
    // the shell.overlay renderer reads the live room snapshot from `rooms` itself.
    const managementDrawer = { open: false, onStart: null, listeners: new Set() }
    function subscribeManagementDrawer(listener) {
      managementDrawer.listeners.add(listener)
      return () => managementDrawer.listeners.delete(listener)
    }
    function setManagementDrawer(open, onStart = managementDrawer.onStart) {
      if (managementDrawer.open === open && managementDrawer.onStart === onStart) return
      managementDrawer.open = open
      managementDrawer.onStart = open ? onStart : null
      for (const listener of [...managementDrawer.listeners]) listener()
    }

    function ManagementDrawer({ t, snapshot, onStart, onPause }) {
      const root = useRef(null)
      const panel = useRef(null)
      const closeButton = useRef(null)
      useEffect(() => {
        const previous = document.activeElement
        const bodyOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        closeButton.current?.focus({ preventScroll: true })
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        panel.current?.animate?.([{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }],
          { duration: reduceMotion ? 1 : 180, easing: 'cubic-bezier(.22,.61,.36,1)' })
        function keydown(event) {
          const nativeDialog = [...document.querySelectorAll('[role="dialog"]')].some(node => node !== root.current)
          if (nativeDialog) return
          if (event.key === 'Escape') {
            event.preventDefault()
            setManagementDrawer(false)
            return
          }
          if (event.key !== 'Tab' || !panel.current) return
          const focusable = [...panel.current.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
            .filter(node => node.getClientRects().length > 0)
          if (!focusable.length) {
            event.preventDefault()
            panel.current.focus()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', keydown, true)
        return () => {
          document.removeEventListener('keydown', keydown, true)
          document.body.style.overflow = bodyOverflow
          if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
        }
      }, [])
      return h('div', { ref: root, role: 'dialog', 'aria-modal': 'true', 'aria-label': t('manageTab'),
        className: 'dsh-shared-workspaces-drawer', style: styles.drawerBackdrop, onClick: event => {
          if (event.target === event.currentTarget) setManagementDrawer(false)
        } },
      h('aside', { ref: panel, tabIndex: -1, style: styles.drawerPanel },
        h('div', { style: styles.drawerHeader },
          h('h2', { style: styles.title }, t('manageTab')),
          h('button', { ref: closeButton, type: 'button', 'aria-label': t('manageDrawerClose'),
            className: 'dsh-sw-hit',
            onClick: () => setManagementDrawer(false), style: { appearance: 'none', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, width: 34, height: 34, background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-secondary)', fontSize: 20, lineHeight: 1, cursor: 'pointer' } }, '×')),
        h('div', { style: styles.drawerBody },
          h(ManagementPanel, { t, snapshot, onStart, onPause })),
      ))
    }

    function ManagementDrawerHost({ t }) {
      const open = useSyncExternalStore(subscribeManagementDrawer, () => managementDrawer.open, () => false)
      const snapshot = useSyncExternalStore(rooms.subscribeState, rooms.getState)
      if (!open) return null
      return h(ManagementDrawer, { t, snapshot,
        onStart: mode => {
          const start = managementDrawer.onStart
          setManagementDrawer(false)
          start?.(mode)
        },
        onPause: async () => {
          await callControl('stop', {})
          await rooms.refresh(true)
        },
      })
    }

    function ManagementPanel({ t, snapshot, onStart, onPause }) {
      const patchRoot = useSyncExternalStore(subscribePanelMemory, () => panelMemory.patchRoot)
      const debugEnabled = useSyncExternalStore(subscribeDebug, () => debugOn)
      const [detail, setDetail] = useState(null)
      const [manageTab, setManageTab] = useState('network')
      const tabFocus = useTabFocusCue()
      const [busy, setBusy] = useState(false)
      const [patchStatus, setPatchStatus] = useState(null)
      const [patchLoading, setPatchLoading] = useState(false)
      const [patchBusy, setPatchBusy] = useState(false)
      const [patchError, setPatchError] = useState('')
      const [patchNotice, setPatchNotice] = useState('')
      const [diagnosis, setDiagnosis] = useState(null)
      const [checkLoading, setCheckLoading] = useState(false)
      const [checkError, setCheckError] = useState('')
      const [log, setLog] = useState(null)
      const [logLoading, setLogLoading] = useState(false)
      const [logError, setLogError] = useState('')
      const [copied, setCopied] = useState(false)
      const [working, setWorking] = useState(false)

      const gate = (() => {
        if (!patchStatus) return { state: 'checking', canInstall: false, detail: t('managePatchChecking'), tone: 'subtle' }
        if (!patchStatus.supported) {
          if (patchStatus.reason === 'client-adapter') {
            return { state: 'native', canInstall: false, detail: t('corePatchClientAdapter'), tone: 'subtle' }
          }
          if (patchStatus.native === true) return { state: 'native', canInstall: false, detail: t('corePatchNative'), tone: 'subtle' }
          const reason = patchStatus.reason === 'dsh-root-missing' ? t('corePatchReasonRootMissing')
            : patchStatus.reason === 'dsh-packed' ? t('corePatchReasonPacked')
              : patchStatus.reason === 'dsh-version-mismatch' ? t('corePatchReasonVersion')
                : patchStatus.reason === 'payload-missing' ? t('corePatchReasonPayload')
                  : patchStatus.reason === 'not-a-dsh-root' ? t('corePatchReasonNotRoot')
                    : String(patchStatus.error ?? patchStatus.reason ?? 'unknown')
          const version = patchStatus.reason === 'dsh-version-mismatch' && patchStatus.patchVersion
            ? t('corePatchVersionDetail', { dsh: patchStatus.dshVersion ?? '?', patch: patchStatus.patchVersion }) : null
          const tried = patchStatus.reason === 'dsh-root-missing' && Array.isArray(patchStatus.tried) && patchStatus.tried.length
            ? t('corePatchTried', { paths: patchStatus.tried.join(' | ') }) : null
          return { state: 'unsupported', canInstall: false,
            detail: [t('corePatchUnsupported', { reason }), version, tried].filter(Boolean).join(' '), tone: 'warning' }
        }
        if (patchStatus.complete) return { state: 'installed', canInstall: false,
          detail: t('corePatchInstalled', { installed: patchStatus.installed, total: patchStatus.total }), tone: 'success' }
        return { state: 'missing', canInstall: true,
          detail: t('corePatchMissing', { installed: patchStatus.installed, total: patchStatus.total }), tone: 'warning' }
      })()

      async function refreshPatch() {
        setPatchLoading(true); setPatchError('')
        try {
          const status = await callControl('corePatchStatus', patchRoot.trim() ? { root: patchRoot.trim() } : {})
          setPatchStatus(status && typeof status === 'object' ? status : null)
        } catch (error) { setPatchError(messageOf(error)) }
        finally { setPatchLoading(false) }
      }
      async function runCheck() {
        setCheckLoading(true); setCheckError('')
        try {
          const result = await callControl('diagnose', {}) ?? null
          setDiagnosis(result)
          return result
        }
        catch (error) { setCheckError(messageOf(error)) }
        finally { setCheckLoading(false) }
      }
      async function refreshLog() {
        setLogLoading(true); setLogError('')
        try { setLog(await callControl('readLog', {}) ?? null) }
        catch (error) { setLogError(messageOf(error)) }
        finally { setLogLoading(false) }
      }
      async function installPatch() {
        if (patchBusy || !gate.canInstall) return
        setPatchBusy(true); setPatchError('')
        try {
          const result = await callControl('installCorePatch', patchRoot.trim() ? { root: patchRoot.trim() } : {})
          await refreshPatch()
          const checked = await runCheck()
          setPatchNotice(result?.unchanged ? t('corePatchAlreadyCurrent')
            : t(checked?.environment?.desktop === false ? 'corePatchDoneWeb' : 'corePatchDone', { count: result?.installed ?? 0 }))
        } catch (error) { setPatchError(messageOf(error)) }
        finally { setPatchBusy(false) }
      }
      async function copyLogs() {
        let area
        try {
          const text = list(log?.lines).join('\n')
          if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
          else {
            area = document.createElement('textarea'); area.value = text; area.readOnly = true
            area.style.position = 'fixed'; area.style.opacity = '0'; document.body.appendChild(area); area.select()
            if (!document.execCommand('copy')) throw new Error('copy failed')
          }
          setCopied(true); window.setTimeout(() => setCopied(false), 1500)
        } catch { setLogError(t('manageCopyFailed')) }
        finally { area?.remove() }
      }
      function changePatchRoot(next) {
        rememberPatchRoot(next)
        setPatchError('')
        setPatchNotice('')
      }
      useEffect(() => { void refreshPatch() }, [])
      function openDetail(name) {
        setDetail(name); setPatchError(''); setPatchNotice(''); setCheckError(''); setLogError('')
        if (name === 'check') void runCheck()
        if (name === 'log') void refreshLog()
      }
      const row = (icon, title, hint, action) => h('div', { style: styles.manageRow },
        h('div', { style: styles.manageRowMain }, h('div', { style: styles.manageIcon }, h(Icon, { kind: icon })),
          h('div', { style: styles.stack }, h('strong', { style: { fontSize: 14, fontWeight: 500 } }, title),
            h('span', { style: styles.subtle }, hint))),
        h('div', { style: styles.manageActions }, action))
      const rows = [
      row('folder', t('listener'), snapshot.listening
          ? t('listenerOnline') + ' · ' + (snapshot.listening.address || '') + ':' + (snapshot.listening.port || '')
          : t('listenerOffline'),
          snapshot.listening ? h(Button, { small: true, onClick: () => openDetail('pause') }, t('stopListener'))
            : h(Button, { small: true, tone: 'primary', onClick: () => openDetail('start') }, t('startListener'))),
        row('folder', t('corePatchTitle'), patchLoading ? t('managePatchChecking')
          : gate.state === 'installed' || gate.state === 'native' ? t('managePatchReady')
            : gate.state === 'missing' ? t('managePatchMissing') : t('managePatchUnsupported'),
          h(React.Fragment, null,
            h(Badge, { tone: gate.tone }, gate.state === 'installed'
              ? t('corePatchInstalled', { installed: patchStatus.installed, total: patchStatus.total })
              : gate.state === 'native' ? t('managePatchReady') : gate.detail),
            h(Button, { small: true, onClick: () => openDetail('patch') }, t('manageDetails')))),
        row('people', t('doctorTitle'), diagnosis
          ? t('doctorCheckUpdated', { time: new Date().toLocaleTimeString(t('formatLocale')) }) : t('manageCheckIdle'),
          h(Button, { small: true, disabled: checkLoading, onClick: () => openDetail('check') },
            checkLoading ? t('manageCheckLoading') : t('manageCheckRun'))),
        row('file', t('doctorLog'), t('logHint'), h(Button, { small: true, onClick: () => openDetail('log') }, t('manageLogOpen'))),
        row('people', t('debugMode'), t('manageDebugHint'), h(NativeSwitch, { checked: debugEnabled,
          className: 'dsh-sw-switch', label: t('debugMode'), onChange: next => toggleDebug(next) })),
      ]
      const checks = diagnosis ? [
        [t('doctorPlugin'), diagnosis.plugin?.version ?? '?', 'neutral'],
        [t('doctorDsh'), diagnosis.corePatch?.dshVersion ?? '?', 'neutral'],
        [t('doctorPatch'), diagnosis.corePatch?.supported
          ? t(diagnosis.corePatch.complete ? 'doctorPatchComplete' : 'doctorPatchPartial', { installed: diagnosis.corePatch.installed, total: diagnosis.corePatch.total })
          : String(diagnosis.corePatch?.reason ?? 'unknown'), diagnosis.corePatch?.supported && diagnosis.corePatch.complete ? 'success' : 'warning'],
        ...(diagnosis.corePatch?.root ? [[t('corePatchPath', { path: diagnosis.corePatch.root }), '', 'neutral']] : []),
        [t('doctorListener'), diagnosis.runtime?.listening ? diagnosis.runtime.listening.address + ':' + diagnosis.runtime.listening.port : t('doctorListenerOff'), diagnosis.runtime?.listening ? 'success' : 'neutral'],
        [t('doctorRooms'), (diagnosis.runtime?.shares ?? 0) + ' / ' + (diagnosis.runtime?.joined ?? 0), 'neutral'],
        [t('doctorLog'), diagnosis.log?.bytes == null ? t('doctorLogMissing') : diagnosis.log.path + ' · ' + diagnosis.log.bytes + ' B', diagnosis.log?.bytes == null ? 'neutral' : 'success'],
      ] : []
      const title = detail === 'patch' ? t('corePatchTitle') : detail === 'check' ? t('doctorTitle')
        : detail === 'log' ? t('doctorLog') : detail === 'listener' ? t('listener') : t('manageClose')
      const detailPage = ['listener', 'patch', 'check', 'log'].includes(detail)
      const quickActionDialog = ['start', 'pause'].includes(detail)
      const managementTabs = [
        { id: 'network', label: t('manageNetwork'), rows: [rows[0]] },
        { id: 'diagnostics', label: t('manageDiagnostics'), rows: [rows[1], rows[2]] },
        { id: 'activity', label: t('manageActivity'), rows: [rows[3], rows[4]] },
      ]
      const selectedManagementTab = managementTabs.find(item => item.id === manageTab) ?? managementTabs[0]
      const close = () => setDetail(null)
      const closeWhenIdle = () => { if (!busy) close() }
      function startWithMode(mode) {
        setBusy(true)
        close()
        Promise.resolve().then(() => onStart(mode)).catch(error => setCheckError(messageOf(error))).finally(() => setBusy(false))
      }
      const footer = detail === 'pause' ? h(React.Fragment, null,
        h(Button, { disabled: busy, onClick: closeWhenIdle }, t('cancel')),
        h(Button, { tone: 'danger', disabled: busy, onClick: async () => {
          setBusy(true); try { await onPause(); close() } catch (error) { setCheckError(messageOf(error)) } finally { setBusy(false) }
        } }, t('stopListener')))
        : detail === 'patch' && gate.canInstall ? h(React.Fragment, null,
          h(Button, { onClick: close }, t('cancel')),
          h(Button, { tone: 'primary', disabled: patchBusy || patchLoading || !gate.canInstall, onClick: () => { void installPatch() } },
            patchBusy ? t('manageWorking') : t('corePatchInstall')))
          : h(Button, { onClick: close }, t('manageClose'))
      const startOptions = h('div', { style: styles.stack },
        h('p', { style: styles.muted }, t('startOnCreate')),
        ...['tailscale', 'overlay', 'ipv6'].map(mode => h(Button, { key: mode, disabled: busy,
          onClick: () => startWithMode(mode) }, t(mode === 'overlay' ? 'modeOverlay' : mode === 'ipv6' ? 'modeIpv6' : 'modeTailscale'))))
      return h(React.Fragment, null,
        snapshot.remote ? h('div', { style: styles.warning, role: 'status' }, t('remoteBrowserNotice')) : null,
        !detailPage ? h(React.Fragment, null,
          h('div', { role: 'tablist', 'aria-label': t('manageTab'), style: styles.panelTablist }, managementTabs.map(item =>
            h('button', { key: item.id, type: 'button', role: 'tab', id: `manage-tab-${item.id}`, className: 'dsh-sw-tab',
              'aria-selected': manageTab === item.id, 'aria-controls': 'manage-panel',
              tabIndex: manageTab === item.id ? 0 : -1,
              style: { ...styles.panelTab, ...(manageTab === item.id ? styles.panelTabSelected : null), ...(tabFocus.focusedId === item.id ? styles.panelTabKeyboardFocus : null) },
              ...tabFocus.events(item.id),
              onKeyDown: event => { tabFocus.keyboard(); moveTabFocus(event, managementTabs, manageTab, 'manage-tab-', setManageTab) },
              onClick: () => setManageTab(item.id) }, item.label))),
          h('section', { id: 'manage-panel', role: 'tabpanel', 'aria-labelledby': `manage-tab-${selectedManagementTab.id}` },
            h(Section, { title: selectedManagementTab.label }, ...selectedManagementTab.rows))) : null,
        detail ? h(quickActionDialog ? Modal : 'section', quickActionDialog
          ? { open: true, title, closeLabel: t('manageClose'), onClose: closeWhenIdle,
              className: 'dsh-shared-workspaces-manage-modal', footer }
          : { style: styles.card, 'aria-label': title },
          detailPage ? h('div', { style: styles.spread }, h('h2', { style: styles.title }, title),
            h(Button, { small: true, tone: 'quiet', onClick: close }, t('manageBack'))) : null,
          quickActionDialog ? h('style', null, '.dsh-shared-workspaces-manage-modal[role="dialog"] { width: min(880px, calc(100vw - 32px)); max-width: calc(100vw - 32px); } .dsh-shared-workspaces-manage-modal .dsh-sw-manage-scroll { max-height: min(68vh, 620px); overflow: auto; }') : null,
          h('div', { className: 'dsh-sw-manage-scroll', style: styles.stack },
            patchError ? h('div', { style: styles.error, role: 'alert' }, patchError) : null,
            patchNotice ? h('div', { style: styles.success, role: 'status' }, patchNotice) : null,
            checkError ? h('div', { style: styles.error, role: 'alert' }, checkError) : null,
            logError ? h('div', { style: styles.error, role: 'alert' }, logError) : null,
            detail === 'listener' && snapshot.listening ? h('div', { style: styles.stack },
              h('div', { style: styles.success }, t('listenerOnline')),
              h('div', { style: styles.manageRow }, t('connectionMode'), snapshot.listening.mode === 'overlay' ? t('modeOverlay') : snapshot.listening.mode === 'ipv6' ? t('modeIpv6') : t('modeTailscale')),
              h('div', { style: styles.manageRow }, t('listenerAddress'), (snapshot.listening.address || '') + ':' + (snapshot.listening.port || ''))) : null,
            detail === 'start' ? startOptions : null,
            detail === 'pause' ? h('div', { style: styles.warning }, t('managePauseWarning')) : null,
            detail === 'patch' ? h(React.Fragment, null,
              patchLoading ? h('div', { style: styles.subtle, role: 'status' }, t('managePatchChecking')) : null,
              gate.detail ? h('div', { style: styles[gate.tone] ?? styles.subtle, role: 'status' }, gate.detail) : null,
              h(Field, { label: t('corePatchRootField'), value: patchRoot, onChange: changePatchRoot, placeholder: 'E:\\deepseek\\DSH Desktop\\resources\\app' }),
              h('div', { style: styles.subtle }, t('corePatchRootHint')),
              patchStatus?.root ? h('div', { style: styles.subtle }, t('corePatchPath', { path: patchStatus.root })) : null,
              h('div', { style: styles.manageActions },
                h(Button, { small: true, disabled: patchLoading || patchBusy, onClick: () => { void refreshPatch() } }, t('corePatchCheck')),
                gate.canInstall ? h(Button, { small: true, tone: 'primary', disabled: patchLoading || patchBusy, onClick: () => { void installPatch() } },
                  patchBusy ? t('manageWorking') : t('corePatchInstall')) : null)) : null,
            detail === 'check' ? h(React.Fragment, null,
              checkLoading ? h('div', { style: styles.subtle, role: 'status' }, t('manageCheckLoading')) : null,
              diagnosis ? h('div', { style: styles.stack },
                ...checks.map(([label, value, tone]) => h('div', { key: label, style: styles.manageRow }, h('span', { style: styles.subtle }, label), h(Badge, { tone }, value))),
                diagnosis.log?.tail?.length ? h('pre', { style: { ...styles.code, whiteSpace: 'pre-wrap', maxHeight: 160, overflow: 'auto' } }, diagnosis.log.tail.join('\n')) : null) : null,
              h(Button, { small: true, disabled: checkLoading, onClick: () => { void runCheck() } }, t('manageCheckRun'))) : null,
            detail === 'log' ? h(React.Fragment, null,
              h('div', { style: styles.spread }, h('div', { style: styles.subtle, title: log?.path || t('debugPathHint') }, log?.path || t('debugPathHint')),
                h('div', { style: styles.manageActions },
                  h(Button, { small: true, disabled: logLoading, onClick: () => { void refreshLog() } }, logLoading ? t('manageCheckLoading') : t('manageLogRefresh')),
                  h(Button, { small: true, disabled: !log?.lines?.length, onClick: () => { void copyLogs() } }, copied ? t('manageLogCopied') : t('manageLogCopy')))),
              logLoading ? h('div', { style: styles.subtle, role: 'status' }, t('manageCheckLoading')) : null,
              log?.state?.error ? h('div', { style: styles.warning, role: 'status' }, t('logWriteFailed', { error: log.state.error })) : null,
              log?.state?.fallback ? h('div', { style: styles.subtle }, t('logFallback')) : null,
              log?.lines?.length ? h('pre', { style: styles.manageLog }, log.lines.join('\n')) : !logLoading ? h('div', { style: styles.muted }, t('manageLogEmpty')) : null) : null
          )) : null
      )
    }

    const INVITATION_SETTINGS_DEFAULTS = Object.freeze({
      inviteTtlMinutes: 0,
      singleUseInvite: false,
      pendingLimit: 8,
      clearPendingOnRotateOrDisable: true,
      autoReconnect: false,
    })
    const SETTINGS_AUTOSAVE_DELAY_MS = 400

    function invitationSettingsDraft(value) {
      return {
        inviteTtlMinutes: String(value?.inviteTtlMinutes ?? INVITATION_SETTINGS_DEFAULTS.inviteTtlMinutes),
        singleUseInvite: value?.singleUseInvite === true,
        pendingLimit: String(value?.pendingLimit ?? INVITATION_SETTINGS_DEFAULTS.pendingLimit),
        clearPendingOnRotateOrDisable: value?.clearPendingOnRotateOrDisable !== false,
        autoReconnect: value?.autoReconnect === true,
      }
    }

    function sameInvitationSettings(left, right) {
      return left?.inviteTtlMinutes === right?.inviteTtlMinutes
        && left?.singleUseInvite === right?.singleUseInvite
        && left?.pendingLimit === right?.pendingLimit
        && left?.clearPendingOnRotateOrDisable === right?.clearPendingOnRotateOrDisable
        && left?.autoReconnect === right?.autoReconnect
    }

    function invitationSettingsChanges(draft, baseline) {
      const next = {
        inviteTtlMinutes: Number(draft.inviteTtlMinutes),
        singleUseInvite: draft.singleUseInvite === true,
        pendingLimit: Number(draft.pendingLimit),
        clearPendingOnRotateOrDisable: draft.clearPendingOnRotateOrDisable === true,
        autoReconnect: draft.autoReconnect === true,
      }
      return Object.keys(next).filter(key => next[key] !== baseline?.[key])
        .map(key => ({ op: 'set', path: [key], value: next[key] }))
    }

    function invitationSettingsValid(draft) {
      const ttl = draft.inviteTtlMinutes.trim()
      const pending = draft.pendingLimit.trim()
      if (!/^\d+$/.test(ttl) || !/^\d+$/.test(pending)) return false
      const minutes = Number(ttl)
      const limit = Number(pending)
      return Number.isSafeInteger(minutes) && minutes >= 0 && minutes <= 43200 && limit >= 1 && limit <= 32
    }

    function formatInvitationDuration(t, rawMinutes) {
      const minutes = Number(rawMinutes)
      if (!Number.isFinite(minutes) || minutes <= 0) return t('settingsForever')
      if (minutes % 1440 === 0) return t('settingsDays', { days: minutes / 1440 })
      if (minutes % 60 === 0) return t('settingsHours', { hours: minutes / 60 })
      return t('settingsMinutes', { minutes })
    }

    function InvitationSettingsSummary({ t, form }) {
      const value = form?.state?.value
      if (!value) return h('span', { style: styles.subtle }, t('settingsSummary'))
      return h('span', { style: styles.subtle }, t('settingsSummaryActive', {
        duration: formatInvitationDuration(t, value.inviteTtlMinutes),
        single: t(value.singleUseInvite ? 'settingsOn' : 'settingsOff'),
        limit: value.pendingLimit,
        clear: t(value.clearPendingOnRotateOrDisable === false ? 'settingsOff' : 'settingsOn'),
        autoReconnect: t(value.autoReconnect === true ? 'settingsOn' : 'settingsOff'),
      }))
    }

    function InvitationSettingsPage({ t, form }) {
      const subscribe = useCallback(listener => {
        if (typeof form?.subscribe === 'function') return form.subscribe(listener)
        return () => {}
      }, [form])
      const getSnapshot = useCallback(
        () => typeof form?.getSnapshot === 'function' ? form.getSnapshot() : form?.state,
        [form],
      )
      const state = useSyncExternalStore(subscribe, getSnapshot)
      const ready = state?.status === 'ready'
      const writable = state?.writable !== false
      const [draft, setDraft] = useState(() => invitationSettingsDraft(state?.value))
      const [baseline, setBaseline] = useState(() => ({ ...state?.value }))
      const [dirty, setDirty] = useState(false)
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState(null)
      const busyRef = useRef(false)
      const mountedRef = useRef(true)
      const pendingSaveRef = useRef(null)
      const valid = invitationSettingsValid(draft)
      const defaultsDraft = invitationSettingsDraft(INVITATION_SETTINGS_DEFAULTS)
      const alreadyDefaults = sameInvitationSettings(draft, defaultsDraft)
      useEffect(() => {
        if (dirty) return
        setDraft(invitationSettingsDraft(state?.value))
        setBaseline({ ...state?.value })
      }, [state?.revision, state?.status, dirty])
      function rollback(key, variables, fallback) {
        let latest = fallback
        try {
          const candidate = typeof form?.getSnapshot === 'function' ? form.getSnapshot() : form?.state
          if (candidate?.status === 'ready' && candidate.value) latest = candidate.value
        } catch { /* Keep the last accepted values when the host snapshot is unavailable. */ }
        setDraft(invitationSettingsDraft(latest))
        setBaseline({ ...latest })
        setDirty(false)
        setNotice({ tone: 'error', text: t(key, variables) })
      }
      async function save(settingsDraft, settingsBaseline) {
        if (busyRef.current) return
        const operations = invitationSettingsChanges(settingsDraft, settingsBaseline)
        if (!invitationSettingsValid(settingsDraft) || !operations.length) return
        busyRef.current = true
        setBusy(true)
        setNotice({ tone: 'muted', text: t('settingsSaving') })
        try {
          const accepted = await form.mutate(operations)
          if (!mountedRef.current) return
          if (accepted) {
            const values = {
              inviteTtlMinutes: Number(settingsDraft.inviteTtlMinutes),
              singleUseInvite: settingsDraft.singleUseInvite === true,
              pendingLimit: Number(settingsDraft.pendingLimit),
              clearPendingOnRotateOrDisable: settingsDraft.clearPendingOnRotateOrDisable === true,
              autoReconnect: settingsDraft.autoReconnect === true,
            }
            setDraft(invitationSettingsDraft(values))
            setBaseline(values)
            setDirty(false)
            setNotice({ tone: 'success', text: t('settingsSaved') })
          } else {
            rollback('settingsRejected', undefined, settingsBaseline)
          }
        } catch (error) {
          if (mountedRef.current) rollback('settingsError', { error: messageOf(error) }, settingsBaseline)
        } finally {
          busyRef.current = false
          if (mountedRef.current) setBusy(false)
        }
      }
      useEffect(() => {
        if (!ready || !writable || busy || !dirty || !valid) return
        const operations = invitationSettingsChanges(draft, baseline)
        if (!operations.length) return
        const timer = setTimeout(() => { void save(draft, baseline) }, SETTINGS_AUTOSAVE_DELAY_MS)
        return () => clearTimeout(timer)
      }, [draft, baseline, dirty, busy, valid, ready, writable, form])
      pendingSaveRef.current = { draft, baseline, ready, writable, valid, form }
      useEffect(() => {
        mountedRef.current = true
        return () => {
          mountedRef.current = false
          const pending = pendingSaveRef.current
          if (!pending?.ready || !pending.writable || !pending.valid || busyRef.current) return
          const operations = invitationSettingsChanges(pending.draft, pending.baseline)
          if (operations.length && typeof pending.form?.mutate === 'function') {
            void pending.form.mutate(operations).catch(() => {})
          }
        }
      }, [])
      if (!ready) return h('p', { role: 'status', style: styles.muted }, t(state?.status === 'loading' ? 'settingsLoading' : 'settingsUnavailable'))
      if (!writable) return h('p', { role: 'status', style: styles.muted }, t('settingsReadOnly'))
      function change(patch) {
        const next = { ...draft, ...patch }
        setDraft(next)
        setDirty(invitationSettingsValid(next)
          ? invitationSettingsChanges(next, baseline).length > 0
          : !sameInvitationSettings(next, invitationSettingsDraft(baseline)))
        setNotice(null)
      }
      function restoreDefaults() {
        if (busyRef.current) return
        setDraft(defaultsDraft)
        setDirty(invitationSettingsChanges(defaultsDraft, baseline).length > 0)
        setNotice(null)
      }
      function settingHeading(titleKey, hintKey) {
        const title = t(titleKey)
        return h('div', { style: styles.settingsCardHeading },
          h('h3', { style: styles.settingsCardTitle }, title),
          h(NativeTooltip, { label: t(hintKey), side: 'top', align: 'end', delayMs: 200, gap: 10, portal: true, maxWidth: 380, openOnClick: true },
            h('button', { type: 'button', className: 'dsh-sw-hit', 'aria-label': t('settingsHelp'), style: styles.settingsHelp },
              h('span', { style: styles.settingsHelpMark, 'aria-hidden': true }, '?'))))
      }
      return h('section', { style: styles.settingsPage, 'aria-label': t('settingsTitle'), 'aria-busy': busy || undefined },
        h('div', { style: styles.stack },
          h('h2', { style: styles.title }, t('settingsTitle')),
          h('p', { style: { ...styles.muted, margin: 0 } }, t('settingsIntro'))),
        h('div', { 'data-settings-card': 'inviteTtlMinutes', role: 'group', 'aria-label': t('settingsExpiryLabel'), style: styles.settingsCard },
          h('div', { style: styles.settingsCardHeader }, settingHeading('settingsExpiryLabel', 'settingsExpiryHint')),
          h(Input, { type: 'number', value: draft.inviteTtlMinutes, placeholder: '0', min: 0, max: 43200, disabled: busy,
            className: 'dsh-sw-input',
            'aria-label': t('settingsExpiryLabel'), onChange: event => change({ inviteTtlMinutes: event.target.value }) })),
        h('div', { 'data-settings-card': 'singleUseInvite', role: 'group', 'aria-label': t('settingsSingleUse'), style: styles.settingsCard },
          h('div', { style: styles.settingsCardHeader }, settingHeading('settingsSingleUse', 'settingsSingleUseHint'),
            h(NativeSwitch, { checked: draft.singleUseInvite, className: 'dsh-sw-switch', label: t('settingsSingleUse'), disabled: busy,
              onChange: next => change({ singleUseInvite: Boolean(next) }) }))),
        h('div', { 'data-settings-card': 'pendingLimit', role: 'group', 'aria-label': t('settingsPendingLimit'), style: styles.settingsCard },
          h('div', { style: styles.settingsCardHeader }, settingHeading('settingsPendingLimit', 'settingsPendingLimitHint')),
          h(Input, { type: 'number', value: draft.pendingLimit, placeholder: '8', min: 1, max: 32, disabled: busy,
            className: 'dsh-sw-input',
            'aria-label': t('settingsPendingLimit'), onChange: event => change({ pendingLimit: event.target.value }) })),
        h('div', { 'data-settings-card': 'clearPendingOnRotateOrDisable', role: 'group', 'aria-label': t('settingsClearPending'), style: styles.settingsCard },
          h('div', { style: styles.settingsCardHeader }, settingHeading('settingsClearPending', 'settingsClearPendingHint'),
            h(NativeSwitch, { checked: draft.clearPendingOnRotateOrDisable, className: 'dsh-sw-switch', label: t('settingsClearPending'), disabled: busy,
              onChange: next => change({ clearPendingOnRotateOrDisable: Boolean(next) }) }))),
        h('div', { 'data-settings-card': 'autoReconnect', role: 'group', 'aria-label': t('settingsAutoReconnect'), style: styles.settingsCard },
          h('div', { style: styles.settingsCardHeader }, settingHeading('settingsAutoReconnect', 'settingsAutoReconnectHint'),
            h(NativeSwitch, { checked: draft.autoReconnect, className: 'dsh-sw-switch', label: t('settingsAutoReconnect'), disabled: busy,
              onChange: next => change({ autoReconnect: Boolean(next) }) }))),
        dirty && !valid ? h('div', { style: styles.error, role: 'alert' }, t('settingsInvalid')) : null,
        h('div', { style: styles.settingsActions },
          h(Button, { disabled: busy || alreadyDefaults, onClick: restoreDefaults }, t('settingsRestoreDefaults'))),
        notice ? h('div', { style: styles[notice.tone], role: notice.tone === 'error' ? 'alert' : 'status' }, notice.text) : null,
      )
    }

    function InvitationSettingsView({ t, view, form }) {
      if (view === 'summary') return h(InvitationSettingsSummary, { t, form })
      return h(InvitationSettingsPage, { t, form })
    }

    function MainPanel({ t, openNavigation, nativeCapable }) {
      const snapshot = useSyncExternalStore(rooms.subscribeState, rooms.getState)
      const nav = useSyncExternalStore(rooms.subscribeNavigation, rooms.getNavigation)
      const activeShare = findRoom(snapshot, nav.shareId)
      const readable = rooms.canRead(nav.shareId)
      const shareView = nav.view
      const stateError = snapshot.error
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [roomTabByShare, setRoomTabByShare] = useState({})
      const tabFocus = useTabFocusCue()
      const [dialog, setDialog] = useState(null)
      const [sidebarSetup, setSidebarSetup] = useState(getSidebarSetupRequest)
      const [interfaces, setInterfaces] = useState([])
      const [interfaceError, setInterfaceError] = useState('')
      const [scanningInterfaces, setScanningInterfaces] = useState(false)
      const [listenerMode, setListenerMode] = useState('tailscale')
      const [stopConfirm, setStopConfirm] = useState('')
      const [inviteConfirm, setInviteConfirm] = useState('')
      const [renameTarget, setRenameTarget] = useState(null)
      const [autoApprovalTargetId, setAutoApprovalTargetId] = useState(null)
      const autoApprovalTarget = readable && shareView === 'room' && activeShare?.role === 'owner'
        ? snapshot.devices.find(device => device.id === autoApprovalTargetId && device.shareId === nav.shareId && !device.autoApprove)
        : undefined
      useEffect(() => subscribeSidebarSetup(() => setSidebarSetup(getSidebarSetupRequest())), [])
      const directoryLocale = t('formatLocale') === 'zh-CN' ? 'zh-CN' : 'en'
      const fileFormat = useMemo(() => ({
        number: new Intl.NumberFormat(directoryLocale, { maximumFractionDigits: 1 }),
        date: new Intl.DateTimeFormat(directoryLocale, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
      }), [directoryLocale])
      const [filePath, setFilePath] = useState('')
      const [fileFolderId, setFileFolderId] = useState(null)
      const [fileEntries, setFileEntries] = useState([])
      const [fileSkipped, setFileSkipped] = useState(0)
      const [fileCursor, setFileCursor] = useState(null)
      const [fileHasMore, setFileHasMore] = useState(false)
      const [fileTotal, setFileTotal] = useState(null)
      const [fileLoadFailed, setFileLoadFailed] = useState(false)
      const [openFile, setOpenFile] = useState(null)
      const fileEditor = useRef(null)
      const filePageHeading = useRef(null)
      const focusFilePage = useRef(false)
      const uploadInput = useRef(null)
      const transferAbort = useRef(null)
      const fileListRequest = useRef(0)
      const fileFolders = Array.isArray(activeShare?.folders) ? activeShare.folders : []
      const selectedFileFolder = fileFolders.find(folder => folder.id === fileFolderId) ?? fileFolders[0]
      const selectedFileFolderId = selectedFileFolder?.id
      useEffect(() => {
        if (shareView === 'files' && focusFilePage.current) {
          focusFilePage.current = false
          filePageHeading.current?.focus()
        }
      }, [shareView])
      useEffect(() => () => transferAbort.current?.abort(), [])
      useEffect(() => {
        setManagementDrawer(false)
        return () => setManagementDrawer(false)
      }, [nav.shareId, nav.view])
      useLayoutEffect(() => {
        const editor = fileEditor.current
        editor?.focus({ preventScroll: true })
        editor?.scrollIntoView({ block: 'start' })
      }, [openFile?.path])
      const [fileDraft, setFileDraft] = useState('')
      const [newFileName, setNewFileName] = useState('')
      const [fileDialog, setFileDialog] = useState(null)
      const [fileConflict, setFileConflict] = useState(null)
      const [binaryFile, setBinaryFile] = useState('')
      const [uploading, setUploading] = useState(null)
      const [downloading, setDownloading] = useState(null)
      const [guestRoster, setGuestRoster] = useState(null)
      const viewGeneration = useRef(0)
      const roomNeedsInterfaces = !!(activeShare && shareView === 'room' && activeShare.mode === 'overlay' && (activeShare.paused || activeShare.state === 'offline'))

      async function refreshInterfaces() {
        if (scanningInterfaces) return
        setScanningInterfaces(true)
        setInterfaceError('')
        try {
          const listed = await callControl('interfaces')
          const available = Array.isArray(listed) ? listed.filter(item => item && typeof item.address === 'string' && typeof item.name === 'string') : []
          setInterfaces(available)
          if (!available.length) setInterfaceError(t('interfacesUnavailable'))
        } catch (interfaceLoadError) {
          setInterfaces([])
          setInterfaceError(messageOf(interfaceLoadError))
        } finally {
          setScanningInterfaces(false)
        }
      }

      // One visible tab per browser polls the host: a hidden tab is throttled by the browser, and a
      // second tab would duplicate every request. Web Locks hands out a lease that is released when
      // the tab closes, so leader election needs no heartbeat protocol of our own.
      const [pageVisible, setPageVisible] = useState(true)
      const [tabLeader, setTabLeader] = useState(true)
      useEffect(() => {
        const update = () => setPageVisible(document.visibilityState !== 'hidden')
        document.addEventListener('visibilitychange', update)
        update()
        const locks = navigator.locks
        if (typeof locks?.request !== 'function') return () => document.removeEventListener('visibilitychange', update)
        let release
        setTabLeader(false)
        locks.request('dsh-shared-workspaces-poller', { mode: 'exclusive' }, () => new Promise(resolve => {
          release = resolve
          setTabLeader(true)
        })).catch(() => setTabLeader(true))
        return () => {
          document.removeEventListener('visibilitychange', update)
          release?.()
        }
      }, [])
      useEffect(() => { rooms.setLive(pageVisible && tabLeader) }, [pageVisible, tabLeader])
      // Narrow screens (a phone browser is a first-class way to manage a room now).
      const [narrow, setNarrow] = useState(false)
      useEffect(() => {
        const query = window.matchMedia('(max-width: 640px)')
        const update = () => setNarrow(query.matches)
        update()
        // Older Safari exposes matchMedia without addEventListener.
        if (typeof query.addEventListener === 'function') query.addEventListener('change', update)
        else query.addListener?.(update)
        return () => {
          if (typeof query.removeEventListener === 'function') query.removeEventListener('change', update)
          else query.removeListener?.(update)
        }
      }, [])

      useEffect(() => {
        setGuestRoster(null)
        if (!readable || shareView !== 'room' || activeShare?.role !== 'collaborator') return
        let alive = true, pending = false, revision
        function syncRoster() {
          if (!alive || pending) return
          pending = true
          callControl('room', { shareId: nav.shareId, ...(revision ? { revision } : {}) }).then(data => {
            if (alive && rooms.canRead(nav.shareId) && data?.unchanged !== true) {
              revision = data?.revision
              setGuestRoster(list(data?.members))
            }
          }).catch(() => { if (alive) { revision = undefined; setGuestRoster(null) } }).finally(() => { pending = false })
        }
        syncRoster()
        const timer = window.setInterval(syncRoster, 15000)
        return () => { alive = false; window.clearInterval(timer) }
      }, [nav.shareId, shareView, readable, activeShare?.role])

      useEffect(() => {
        if (roomNeedsInterfaces) void refreshInterfaces()
      }, [roomNeedsInterfaces, nav.shareId])

      async function perform(action, fields, onSuccess) {
        if (busy) return undefined
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const result = await callControl(action, fields)
          onSuccess?.(result)
          await rooms.refresh(true)
          return result
        } catch (actionError) {
          setError(messageOf(actionError))
          return undefined
        } finally {
          setBusy(false)
        }
      }

      /**
       * Fallback for insecure origins: put the text in the page, select it, and let the user press
       * Ctrl+C. Returns false when even that is impossible so the caller can still report failure.
       */
      function selectForManualCopy(value) {
        try {
          const area = document.createElement('textarea')
          area.value = value
          area.setAttribute('readonly', '')
          area.style.position = 'fixed'
          area.style.opacity = '0'
          document.body.appendChild(area)
          area.select()
          area.setSelectionRange(0, value.length)
          // Some browsers even complete the copy on http; either way the text is now selected.
          if (typeof document.execCommand === 'function') document.execCommand('copy')
          document.body.removeChild(area)
          return true
        } catch {
          return false
        }
      }

      async function copyInvite(value) {
        try {
          await navigator.clipboard.writeText(value)
          setNotice(t('inviteCopied'))
          setError('')
          return
        } catch {
          // Browsers only expose the clipboard on localhost or https. On a plain http page the
          // call throws, so select the text instead of failing silently.
          if (selectForManualCopy(value)) {
            setNotice(t('copyManual'))
            setError('')
            return
          }
          setError(t('copyFailed'))
        }
      }

      function showShare(share, view, conversationId) {
        openNavigation({ shareId: share?.id ?? null, view, conversationId })
      }

      useEffect(() => {
        viewGeneration.current++
        setDialog(null)
        setAutoApprovalTargetId(null)
        setRenameTarget(null)
        setStopConfirm('')
        setInviteConfirm('')
        setError('')
        setFilePath('')
        setFileFolderId(fileFolders[0]?.id ?? null)
        setFileEntries([])
        setFileLoadFailed(false)
        setFileCursor(null)
        setFileHasMore(false)
        setFileTotal(null)
        setFileDialog(null)
        setFileConflict(null)
        setBinaryFile('')
        setUploading(null)
        setDownloading(null)
        setFileDraft('')
        setNewFileName('')
        setOpenFile(null)
        if (readable && shareView === 'files') void loadFiles(nav.shareId, '', { initial: true, folderId: fileFolders[0]?.id })
        return () => { viewGeneration.current++ }
      }, [nav.shareId, shareView, readable])

      useEffect(() => {
        if (!sidebarSetup) return
        const request = sidebarSetup
        if (request.kind === 'delete') {
          const share = snapshot.hosted.find(item => item.id === request.shareId)
          if (!share) { consumeSidebarSetupRequest(request.id); return }
          if (nav.shareId !== share.id || nav.view !== 'room') return
          setError('')
          setNotice('')
          setStopConfirm(share.id)
          consumeSidebarSetupRequest(request.id)
          return
        }
        if (request.kind === 'create' || request.kind === 'join') {
          if (nav.shareId !== null || nav.view !== 'setup') return
          setError('')
          setNotice('')
          setDialog(request.kind)
          consumeSidebarSetupRequest(request.id)
          return
        }
        consumeSidebarSetupRequest(request.id)
      }, [sidebarSetup, nav.shareId, nav.view, snapshot])

      useEffect(() => {
        if (readable && shareView === 'conversations') void rooms.loadIndex(nav.shareId)
      }, [nav.shareId, shareView, readable, activeShare?.catalogRevision])

      const isCurrentView = (generation, shareId) => generation === viewGeneration.current && rooms.getNavigation().shareId === shareId && rooms.canRead(shareId)

      async function loadFiles(shareId, path, { preserveFile = false, initial = false, append = false, folderId = selectedFileFolderId } = {}) {
        const generation = viewGeneration.current
        const request = ++fileListRequest.current
        setBusy(true)
        setError('')
        if (!append) setFileLoadFailed(false)
        try {
          const result = await callControl('listFiles', {
            shareId, path, limit: 200, ...(folderId ? { rootId: folderId } : {}), ...(append && fileCursor ? { cursor: fileCursor } : {}),
          })
          if (!isCurrentView(generation, shareId) || request !== fileListRequest.current) return
          const entries = list(result?.entries)
          if (append) setFileEntries(previous => [...previous, ...entries])
          else {
            setFileEntries(entries)
            setFilePath(path)
            setFileFolderId(folderId ?? null)
            if (!preserveFile) {
              setOpenFile(null)
              setFileDraft('')
              setBinaryFile('')
              setFileConflict(null)
            }
          }
          setFileSkipped(typeof result?.skipped?.total === 'number' ? result.skipped.total : Number(result?.skipped) || 0)
          setFileCursor(result?.nextCursor ?? null)
          setFileHasMore(result?.hasMore === true)
          setFileTotal(typeof result?.total === 'number' ? result.total : null)
          return true
        } catch (loadError) {
          rooms.invalidateIfDenied(shareId, loadError)
          if (!isCurrentView(generation, shareId) || request !== fileListRequest.current) return
          setError(messageOf(loadError))
          if (!append) {
            setFileEntries([])
            setFileSkipped(0)
            setFileCursor(null)
            setFileHasMore(false)
            setFileTotal(null)
            setFileLoadFailed(true)
          }
        } finally {
          if (request === fileListRequest.current) setBusy(false)
        }
      }

      useEffect(() => {
        if (!readable || shareView !== 'files' || !selectedFileFolderId || selectedFileFolderId === fileFolderId) return
        setFileFolderId(selectedFileFolderId)
        void loadFiles(nav.shareId, '', { folderId: selectedFileFolderId })
      }, [selectedFileFolderId])

      async function loadMoreFiles() {
        if (!activeShare || !fileHasMore || busy || uploading || downloading) return
        await loadFiles(activeShare.id, filePath, { preserveFile: true, append: true, folderId: selectedFileFolderId })
      }

      async function readFile(shareId, path, folderId = selectedFileFolderId) {
        const generation = viewGeneration.current
        setBusy(true)
        setError('')
        setBinaryFile('')
        try {
          const result = await callControl('readFile', { shareId, path, ...(folderId ? { rootId: folderId } : {}) })
          if (!isCurrentView(generation, shareId)) return
          const file = { path, text: typeof result?.text === 'string' ? result.text : '', revision: result?.revision, rootId: folderId }
          setOpenFile(file)
          setFileDraft(file.text)
          setFileConflict(null)
        } catch (readError) {
          rooms.invalidateIfDenied(shareId, readError)
          if (!isCurrentView(generation, shareId)) return
          setOpenFile(null)
          setFileDraft('')
          if (readError?.status === 415) setBinaryFile(path)
          else setError(messageOf(readError))
        } finally {
          setBusy(false)
        }
      }

      function overlayInterfaceOptions() {
        return interfaces.map(item => ({
          id: item.address,
          title: `${item.name} · ${item.address}`,
        }))
      }

      async function saveOpenFile() {
        if (!readable || !openFile || !activeShare.permissions.edit || busy || uploading || downloading) return
        const generation = viewGeneration.current
        const shareId = activeShare.id
        const folderId = openFile.rootId ?? selectedFileFolderId
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const result = await callControl('saveFile', { shareId, path: openFile.path, text: fileDraft, revision: openFile.revision, ...(folderId ? { rootId: folderId } : {}) })
          if (!isCurrentView(generation, shareId)) return
          setOpenFile(previous => previous ? { ...previous, revision: result?.revision ?? previous.revision, text: fileDraft } : previous)
          setFileConflict(null)
          setNotice(t('fileSaved'))
          await loadFiles(shareId, filePath, { preserveFile: true, folderId })
          await rooms.refresh(true)
        } catch (saveError) {
          rooms.invalidateIfDenied(shareId, saveError)
          if (!isCurrentView(generation, shareId)) return
          if (saveError?.status === 409) setFileConflict({ path: openFile.path })
          else setError(messageOf(saveError))
        } finally {
          setBusy(false)
        }
      }

      async function reloadFileConflict() {
        if (!openFile || busy) return
        setFileConflict(null)
        await readFile(activeShare.id, openFile.path, openFile.rootId ?? selectedFileFolderId)
      }

      async function overwriteFileConflict() {
        if (!readable || !openFile || !activeShare.permissions.edit || busy) return
        const shareId = activeShare.id
        const folderId = openFile.rootId ?? selectedFileFolderId
        setBusy(true)
        setError('')
        try {
          const rooted = { shareId, ...(folderId ? { rootId: folderId } : {}) }
          const current = await callControl('readFile', { ...rooted, path: openFile.path })
          const saved = await callControl('saveFile', { ...rooted, path: openFile.path, text: fileDraft, revision: current?.revision })
          setOpenFile({ path: openFile.path, text: fileDraft, revision: saved?.revision ?? current?.revision, rootId: folderId })
          setFileConflict(null)
          setNotice(t('fileSaved'))
          await loadFiles(shareId, filePath, { preserveFile: true, folderId })
          await rooms.refresh(true)
        } catch (overwriteError) {
          rooms.invalidateIfDenied(shareId, overwriteError)
          if (overwriteError?.status === 409) setFileConflict({ path: openFile.path })
          else setError(messageOf(overwriteError))
        } finally {
          setBusy(false)
        }
      }

      async function saveConflictCopy() {
        if (!readable || !openFile || !activeShare.permissions.edit || busy) return
        const shareId = activeShare.id
        const folderId = openFile.rootId ?? selectedFileFolderId
        const sourcePath = openFile.path
        const separator = sourcePath.lastIndexOf('/')
        const directory = separator >= 0 ? sourcePath.slice(0, separator + 1) : ''
        const fileName = separator >= 0 ? sourcePath.slice(separator + 1) : sourcePath
        const dot = fileName.lastIndexOf('.')
        const stem = dot > 0 ? fileName.slice(0, dot) : fileName
        const extension = dot > 0 ? fileName.slice(dot) : ''
        setBusy(true)
        setError('')
        try {
          for (let attempt = 1; attempt <= 50; attempt += 1) {
            const copyName = `${stem} (copy${attempt === 1 ? '' : ` ${attempt}`})${extension}`
            const path = `${directory}${copyName}`
            try {
              const saved = await callControl('saveFile', { shareId, path, text: fileDraft, revision: null, ...(folderId ? { rootId: folderId } : {}) })
              setOpenFile({ path, text: fileDraft, revision: saved?.revision ?? null, rootId: folderId })
              setFileConflict(null)
              setNotice(t('copiedFile', { name: copyName }))
              await loadFiles(shareId, filePath, { preserveFile: true, folderId })
              await rooms.refresh(true)
              return
            } catch (copyError) {
              if (copyError?.status === 409) continue
              throw copyError
            }
          }
          throw new Error(t('invalidFileName'))
        } catch (copyError) {
          rooms.invalidateIfDenied(shareId, copyError)
          setError(messageOf(copyError))
        } finally {
          setBusy(false)
        }
      }

      async function createFile() {
        if (!readable || !activeShare.permissions.edit || busy) return
        const generation = viewGeneration.current
        const shareId = activeShare.id
        const folderId = selectedFileFolderId
        const rooted = { shareId, ...(folderId ? { rootId: folderId } : {}) }
        const name = newFileName.trim()
        if (!name || name === '.' || name === '..' || /[\\/]/.test(name)) {
          setError(t('invalidFileName'))
          return
        }
        const path = joinWorkspacePath(filePath, name)
        const result = await perform('saveFile', { ...rooted, path, text: '', revision: null }, () => {
          setNewFileName('')
          setBinaryFile('')
          setFileConflict(null)
        })
        if (!result || !isCurrentView(generation, shareId)) return
        if (!(await loadFiles(shareId, filePath, { folderId })) || !isCurrentView(generation, shareId)) return
        setOpenFile({ path, text: '', revision: result.revision ?? null, rootId: folderId })
        setFileDraft('')
        setNotice(t('fileCreated'))
      }

      async function submitFileDialog(dialog, value) {
        if (!readable || busy || uploading || downloading) return
        const shareId = activeShare.id
        const folderId = selectedFileFolderId
        const rooted = { shareId, ...(folderId ? { rootId: folderId } : {}) }
        try {
          if (dialog.kind === 'folder') {
            if (!activeShare.permissions.edit) return
            setBusy(true)
            setError('')
            await callControl('createFolder', { ...rooted, path: joinWorkspacePath(filePath, value) })
            setFileDialog(null)
            setNotice(t('folderCreated'))
            await loadFiles(shareId, filePath, { preserveFile: true, folderId })
            await rooms.refresh(true)
          } else if (dialog.kind === 'rename') {
            if (!activeShare.permissions.manage) return
            const from = joinWorkspacePath(filePath, dialog.entry.name)
            const to = joinWorkspacePath(filePath, value)
            if (from === to) { setFileDialog(null); return }
            setBusy(true)
            setError('')
            await callControl('renameEntry', { ...rooted, from, to })
            setFileDialog(null)
            if (openFile?.path === from || openFile?.path?.startsWith(`${from}/`)) { setOpenFile(null); setFileDraft('') }
            if (binaryFile === from || binaryFile?.startsWith(`${from}/`)) setBinaryFile('')
            setNotice(t('renameDone'))
            await loadFiles(shareId, filePath, { preserveFile: true, folderId })
            await rooms.refresh(true)
          } else if (dialog.kind === 'delete') {
            if (!activeShare.permissions.manage) return
            const target = joinWorkspacePath(filePath, dialog.entry.name)
            setBusy(true)
            setError('')
            await callControl('deleteEntry', { ...rooted, path: target })
            setFileDialog(null)
            if (openFile?.path === target || openFile?.path?.startsWith(`${target}/`)) { setOpenFile(null); setFileDraft('') }
            if (binaryFile === target || binaryFile?.startsWith(`${target}/`)) setBinaryFile('')
            setNotice(t('deleted'))
            await loadFiles(shareId, filePath, { preserveFile: true, folderId })
            await rooms.refresh(true)
          }
        } catch (actionError) {
          rooms.invalidateIfDenied(shareId, actionError)
          setError(messageOf(actionError))
        } finally {
          setBusy(false)
        }
      }

      async function uploadFiles(selected) {
        if (!readable || !activeShare.permissions.edit || busy || uploading || downloading) return
        const files = Array.from(selected || [])
        if (!files.length) return
        const shareId = activeShare.id
        const folderId = selectedFileFolderId
        const rooted = fields => ({ shareId, ...(folderId ? { rootId: folderId } : {}), ...fields })
        const controller = new AbortController()
        const { signal } = controller
        const cancelled = () => Object.assign(new Error(t('uploadCancelled')), { name: 'AbortError' })
        transferAbort.current = controller
        setBusy(true)
        setError('')
        setNotice('')
        try {
          for (const file of files) {
            if (signal.aborted) throw cancelled()
            if (!file.name || /[\\/]/.test(file.name)) throw new Error(t('invalidFileName'))
            if (file.size > 500 * 1024 * 1024) throw new Error(t('uploadTooLarge'))
            const path = joinWorkspacePath(filePath, file.name)
            const existing = fileEntries.find(entry => entry.name.toLowerCase() === file.name.toLowerCase())
            if (existing && existing.kind === 'directory') throw new Error(t('invalidFileName'))
            setUploading({ name: file.name, loaded: 0, total: file.size, phase: 'preparing' })
            const hash = createSha256()
            let hashed = 0
            while (hashed < file.size) {
              if (signal.aborted) throw cancelled()
              const end = Math.min(hashed + 1024 * 1024, file.size)
              const piece = new Uint8Array(await file.slice(hashed, end).arrayBuffer())
              if (signal.aborted) throw cancelled()
              hash.update(piece)
              hashed += piece.length
              setUploading({ name: file.name, loaded: hashed, total: file.size, phase: 'preparing' })
            }
            const sha256 = hash.digest()
            let revision = null
            if (existing) revision = (await callControl('beginDownload', rooted({ path }), signal)).revision
            const begun = await callControl('beginUpload', rooted({ path, size: file.size, sha256, revision }), signal)
            const chunkSize = Number(begun?.chunkSize) > 0 ? Number(begun.chunkSize) : 1024 * 1024
            let offset = 0
            try {
              while (offset < file.size) {
                if (signal.aborted) throw cancelled()
                let tries = 0
                while (offset < file.size) {
                  if (signal.aborted) throw cancelled()
                  const end = Math.min(offset + chunkSize, file.size)
                  const piece = new Uint8Array(await file.slice(offset, end).arrayBuffer())
                  if (signal.aborted) throw cancelled()
                  const data = bytesToBase64(piece)
                  try {
                    const result = await callControl('uploadChunk', rooted({ uploadId: begun.uploadId, offset, data }), signal)
                    const received = Number(result?.received)
                    if (!Number.isSafeInteger(received) || received <= offset || received > file.size) throw new Error(t('transferInvalid'))
                    offset = received
                    setUploading({ name: file.name, loaded: offset, total: file.size, phase: 'uploading' })
                    break
                  } catch (chunkError) {
                    if (signal.aborted) throw chunkError
                    tries += 1
                    if (tries > 3) throw chunkError
                    const status = await callControl('uploadStatus', rooted({ uploadId: begun.uploadId }), signal).catch(error => {
                      if (signal.aborted) throw error
                      return null
                    })
                    if (!status) throw chunkError
                    const recovered = Number(status.received)
                    if (!Number.isSafeInteger(recovered) || recovered < 0 || recovered > file.size) throw chunkError
                    offset = recovered
                    if (offset > 0) setUploading({ name: file.name, loaded: offset, total: file.size, phase: 'uploading' })
                  }
                }
              }
              await callControl('finishUpload', rooted({ uploadId: begun.uploadId }), signal)
            } catch (uploadError) {
              await callControl('abortUpload', rooted({ uploadId: begun.uploadId })).catch(() => {})
              throw uploadError
            }
            setUploading({ name: file.name, loaded: file.size, total: file.size })
            setNotice(t('uploaded', { name: file.name }))
          }
          await loadFiles(shareId, filePath, { preserveFile: true, folderId })
          await rooms.refresh(true)
        } catch (uploadError) {
          if (signal.aborted) setNotice(t('uploadCancelled'))
          else {
            rooms.invalidateIfDenied(shareId, uploadError)
            setError(messageOf(uploadError))
          }
        } finally {
          if (transferAbort.current === controller) transferAbort.current = null
          setUploading(null)
          setBusy(false)
        }
      }

      async function downloadFile(entry, path) {
        if (!readable || busy || uploading || downloading) return
        const shareId = activeShare.id
        const folderId = selectedFileFolderId
        const rooted = fields => ({ shareId, ...(folderId ? { rootId: folderId } : {}), ...fields })
        const controller = new AbortController()
        const { signal } = controller
        const cancelled = () => Object.assign(new Error(t('downloadCancelled')), { name: 'AbortError' })
        transferAbort.current = controller
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const meta = await callControl('beginDownload', rooted({ path }), signal)
          const total = Number(meta?.size) || 0
          const parts = []
          const expected = typeof meta?.sha256 === 'string' ? meta.sha256.toLowerCase() : null
          const hash = expected ? createSha256() : null
          let offset = 0
          setDownloading({ name: entry.name, loaded: 0, total })
          while (offset < total) {
            if (signal.aborted) throw cancelled()
            const length = Math.min(1024 * 1024, total - offset)
            const result = await callControl('downloadChunk', rooted({ path, offset, length }), signal)
            const bytes = base64ToBytes(typeof result?.data === 'string' ? result.data : '')
            if (!bytes.length) break
            if (offset + bytes.length > total) throw new Error(t('checksumFailed'))
            parts.push(bytes)
            hash?.update(bytes)
            offset += bytes.length
            setDownloading({ name: entry.name, loaded: offset, total })
            if (parts.length % 8 === 0) await new Promise(resolve => setTimeout(resolve, 0))
          }
          if (offset !== total) throw new Error(t('checksumFailed'))
          if (signal.aborted) throw cancelled()
          if (hash && hash.digest() !== expected) throw new Error(t('checksumFailed'))
          const blob = new Blob(parts, { type: 'application/octet-stream' })
          const url = URL.createObjectURL(blob)
          const anchor = document.createElement('a')
          anchor.href = url
          anchor.download = entry.name
          document.body.appendChild(anchor)
          anchor.click()
          anchor.remove()
          setTimeout(() => URL.revokeObjectURL(url), 10000)
          setNotice(t('downloadDone', { name: entry.name }))
        } catch (downloadError) {
          if (signal.aborted) setNotice(t('downloadCancelled'))
          else {
            rooms.invalidateIfDenied(shareId, downloadError)
            setError(messageOf(downloadError))
          }
        } finally {
          if (transferAbort.current === controller) transferAbort.current = null
          setDownloading(null)
          setBusy(false)
        }
      }

      function cancelTransfer() {
        transferAbort.current?.abort()
      }

      function removeRoom(id) {
        const current = rooms.getNavigation().shareId === id
        rooms.remove(id)
        if (current) showShare(null, 'setup')
      }

      function renderDeleteRoom(share) {
        return stopConfirm === share.id
          ? h(React.Fragment, null,
              h('span', { style: styles.muted }, t('confirmDeleteRoom')),
              h(Button, { small: true, tone: 'danger', disabled: busy || !!stateError, onClick: () => { setStopConfirm(''); setInviteConfirm(''); void perform('unshare', { shareId: share.id }, () => removeRoom(share.id)) } }, t('deleteRoom')),
              h(Button, { small: true, disabled: busy, onClick: () => setStopConfirm('') }, t('cancel')))
          : h(Button, { small: true, tone: 'danger', disabled: busy || !!stateError, onClick: () => { setInviteConfirm(''); setStopConfirm(share.id) } }, t('deleteRoom'))
      }

      function pauseRoom(share) {
        setInviteConfirm('')
        void perform('pause', { shareId: share.id }, result => {
          rooms.upsertHosted({ ...share, ...result, paused: true })
          setNotice(t('sharedPaused'))
        })
      }

      function revokeInvite(share) {
        setInviteConfirm('')
        void perform('revokeInvite', { shareId: share.id }, () => {
          setNotice(t('inviteDisabled'))
        })
      }

      function renderRequests(shareId) {
        const requests = snapshot.requests.filter(request => request.shareId === shareId)
        if (!requests.length) return h('div', { style: { ...styles.card, ...styles.muted } }, t('requestsEmpty'))
        return h('div', { style: styles.stack }, requests.map(request => h('article', { key: request.id, style: styles.card },
          h('div', { style: styles.spread },
            h('div', { style: styles.stack },
              h('strong', { style: { fontSize: 14, fontWeight: 500 } }, t('requestFrom', { label: request.label || request.address || '' })),
              h('span', { style: styles.subtle }, request.address || ''),
              h('span', { style: styles.subtle }, request.title || ''),
            ),
            h(Badge, { tone: statusTone(request.status) }, statusLabel(t, request.status)),
          ),
          request.status === 'pending' ? h('div', { style: styles.row },
            h(Button, { small: true, tone: 'primary', disabled: busy, onClick: () => { void perform('pairApprove', { id: request.id }) } }, t('approve')),
            h(Button, { small: true, tone: 'danger', disabled: busy, onClick: () => { void perform('pairReject', { id: request.id }) } }, t('reject')),
          ) : null,
        )))
      }

      function setAutoApproval(device, enabled) {
        if (!readable || shareView !== 'room' || activeShare?.role !== 'owner' || device.shareId !== nav.shareId || busy) return
        setAutoApprovalTargetId(null)
        void perform('setAutoApproval', { id: device.id, shareId: device.shareId, enabled, ...(enabled ? { confirmed: true } : {}) }, () => {
          setNotice(t(enabled ? 'autoApprovalEnabled' : 'autoApprovalDisabled'))
        })
      }

      function submitRename(name) {
        const target = renameTarget
        if (!target || busy || !readable || target.shareId !== activeShare?.id) return
        setRenameTarget(null)
        if (target.kind === 'host' && activeShare.role === 'owner') {
          void perform('renameHost', { shareId: target.shareId, name }, () => setNotice(t('nameChanged')))
        } else if (target.kind === 'self' && activeShare.role === 'collaborator') {
          void perform('renameSelf', { shareId: target.shareId, name }, result => {
            const nextName = result?.name || name
            rooms.upsertJoined({ ...activeShare, selfName: nextName,
              authors: list(activeShare.authors).map(author => author.senderId === result?.senderId ? { ...author, name: nextName } : author) })
            setNotice(t('nameChanged'))
          })
        } else if (target.kind === 'device' && activeShare.role === 'owner') {
          void perform('renameDevice', { shareId: target.shareId, id: target.id, name }, () => setNotice(t('nameChanged')))
        }
      }

      function renderDevices(shareId) {
        const devices = snapshot.devices.filter(device => device.shareId === shareId)
          .sort((a, b) => Number(b.online === true) - Number(a.online === true))
        if (!devices.length) return h('div', { style: { ...styles.card, ...styles.muted } }, t('devicesEmpty'))
        return h('div', { style: styles.stack }, devices.map(device => h('article', { key: device.id, style: styles.card },
          h('div', { style: styles.spread },
            h('div', { style: styles.stack },
              h('strong', { style: { fontSize: 14, fontWeight: 500 } }, t('deviceAt', { label: device.label || '', address: device.address || '' })),
              h('span', { style: styles.subtle }, device.title || ''),
            ),
            h(Badge, { tone: device.online ? 'success' : 'neutral' }, t(device.online ? 'memberOnline' : 'memberOffline')),
          ),
          h('div', { style: styles.row },
            ...Object.entries(permissionLabels).map(([permission, label]) => h('label', { key: permission, style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--dsw-alias-label-secondary)', cursor: busy ? 'not-allowed' : 'pointer' } },
              h('input', { type: 'checkbox', className: 'dsh-sw-checkbox', checked: readable && device.permissions?.[permission] === true, disabled: busy || !readable,
                onChange: event => { void perform('grant', { id: device.id, permission, enabled: event.target.checked }) } }),
              t(label),
            )),
            h(Button, { small: true, pressed: device.autoApprove === true, disabled: busy || !readable,
              onClick: () => { if (device.autoApprove === true) setAutoApproval(device, false); else setAutoApprovalTargetId(device.id) } },
              t(device.autoApprove ? 'autoApprovalOn' : 'autoApproval')),
            h(Button, { small: true, disabled: busy || !readable || !!activeShare?.paused,
              onClick: () => setRenameTarget({ kind: 'device', shareId, id: device.id, name: device.label || '', initial: device.label || '', max: 64 }) }, t('renamePerson')),
            h(Button, { small: true, tone: 'danger', disabled: busy, onClick: () => { void perform('revoke', { id: device.id }) } }, t('revoke')),
          ),
        )))
      }

      function renderPrompts(shareId) {
        const prompts = snapshot.prompts.filter(prompt => prompt.shareId === shareId)
        if (!prompts.length) return h('div', { style: { ...styles.card, ...styles.muted } }, t('promptsEmpty'))
        return h('div', { style: styles.stack }, prompts.map(prompt => h('article', { key: prompt.id, style: styles.card },
          h('div', { style: styles.spread }, h('strong', { style: { fontSize: 14, fontWeight: 500 } }, t('promptFrom', { label: prompt.label || '' })), h(Badge, { tone: 'warning' }, t('statusPending'))),
          h('div', { style: styles.stack }, h('span', { style: styles.subtle }, t('promptText')), h('div', { style: styles.message }, prompt.text || '')),
          h('div', { style: styles.warning }, t('aiApprovalWarning')),
          h('div', { style: styles.row },
            h(Button, { small: true, tone: 'primary', disabled: busy, onClick: () => { void perform('approvePrompt', { id: prompt.id }) } }, t('approvePrompt')),
            h(Button, { small: true, tone: 'danger', disabled: busy, onClick: () => { void perform('rejectPrompt', { id: prompt.id }) } }, t('rejectPrompt')),
          ),
        )))
      }

      function liveInvite(share) {
        return share?.invite ?? null
      }

      function openManagementDrawer() {
        setError('')
        setNotice('')
        setManagementDrawer(true, mode => { setListenerMode(mode); setDialog('listener') })
      }

      function renderHome() {
        const pending = new Map()
        for (const item of [...snapshot.requests, ...snapshot.prompts]) pending.set(item.shareId, (pending.get(item.shareId) || 0) + 1)
        return h(React.Fragment, null,
          h('div', { style: styles.row },
            h(Button, { tone: 'primary', disabled: busy, onClick: () => setDialog('create') }, t('createRoom')),
            h(Button, { disabled: busy, onClick: () => setDialog('join') }, t('joinRoom')),
          ),
          h(RoomList, { t, entries: snapshot.hosted, owner: true, pending, busy, onOpen: showShare }),
          h(RoomList, { t, entries: snapshot.joined, busy, onOpen: showShare }),
        )
      }

      function renderRoomScreen() {
        if (!activeShare) return h(Section, { title: t('room') },
          h('p', { style: styles.muted }, nav.shareId ? t('roomUnavailable') : t('chooseRoom')),
          ...roomRows(snapshot).map(room => h('button', { key: room.id, type: 'button', className: 'dsh-sw-hit', style: styles.treeButton, onClick: () => showShare(room, 'room') },
            h(Icon, { kind: 'folder' }), h('span', { style: truncate }, room.title || room.id), h(Badge, { tone: statusTone(room.state) }, statusLabel(t, room.state)))),
        )
        const owner = activeShare.role === 'owner'
        const paused = owner && activeShare.paused
        const permissionRows = Object.entries(permissionLabels).map(([id, label]) => ({ id, label: t(permissionSummaryLabels[id]), allowed: readable && activeShare.permissions?.[id] === true }))
        const invite = owner && readable ? liveInvite(activeShare) : null
        const endpointError = !owner && (activeShare.identityMismatch ? t('hostIdentityMismatch') : activeShare.error ? t('pairingError', { error: activeShare.error }) : '')
        const editingEndpoint = !owner && activeShare.state === 'offline' && activeShare.canUpdateEndpoint === true
        const shareRequests = list(snapshot.requests).filter(item => item.shareId === activeShare.id)
        const shareDevices = list(snapshot.devices).filter(item => item.shareId === activeShare.id)
        const sharePrompts = list(snapshot.prompts).filter(item => item.shareId === activeShare.id)
        const roomTabs = [
          { id: 'overview', label: t('overviewTab') },
          ...(owner && !paused ? [{ id: 'requests', label: t('requestsTitle'), count: shareRequests.length }] : []),
          ...(owner ? [{ id: 'devices', label: t('devicesTitle'), count: shareDevices.length }] : []),
          ...(owner && !paused ? [{ id: 'prompts', label: t('promptsTitle'), count: sharePrompts.length }] : []),
          ...(!owner && readable ? [{ id: 'members', label: t('membersTab'), count: list(guestRoster).length + 1 }] : []),
          ...(readable ? [{ id: 'files', label: t('filesTab') }] : []),
        ]
        const requestedRoomTab = roomTabByShare[activeShare.id] ?? 'overview'
        const selectedRoomTab = roomTabs.some(item => item.id === requestedRoomTab) ? requestedRoomTab : 'overview'
        const selectRoomTab = id => {
          if (id === 'files') { focusFilePage.current = true; showShare(activeShare, 'files'); return }
          setRoomTabByShare(previous => ({ ...previous, [activeShare.id]: id }))
        }
        return h(Section, { title: t('room') },
          h('article', { style: styles.card },
            h('div', { style: styles.spread },
              h('div', { style: styles.row },
                h('strong', null, activeShare.title || activeShare.id),
                h('span', { style: styles.subtle }, t('hostNameShown', { name: activeShare.hostName || t('hostNameFallback') })),
                owner ? h(Button, { small: true, disabled: busy || !readable, title: t('renameHostTitle'),
                  onClick: () => setRenameTarget({ kind: 'host', shareId: activeShare.id, initial: activeShare.hostName || '', max: 40 }) }, t('renamePerson'))
                  : h(Button, { small: true, disabled: busy || !readable || activeShare.state !== 'approved', title: t('renameSelfTitle'),
                    onClick: () => setRenameTarget({ kind: 'self', shareId: activeShare.id, initial: activeShare.selfName || '', max: 64 }) }, t('renamePerson'))),
              h(Badge, { tone: statusTone(activeShare.state) }, owner && !paused ? t('roleOwner') : statusLabel(t, activeShare.state))),
            owner && !paused && activeShare.address ? h('div', { style: styles.subtle }, `${t('listenerAddress')}: ${activeShare.address}${activeShare.port ? `:${activeShare.port}` : ''}`) : null,
            paused ? h('div', { style: styles.warning }, t('sharedPaused')) : null,
            owner && paused && activeShare.autoReconnectError ? h('div', { style: styles.error, role: 'alert' },
              t('autoReconnectFailed', { error: activeShare.autoReconnectError })) : null,
            endpointError ? h('div', { style: styles.error, role: 'alert' }, endpointError) : null,
            readable && nativeCapable && !nativeCapable() ? h('div', { style: styles.warning, role: 'status' }, t('corePatchRequired')) : null,
            editingEndpoint && !activeShare.identityMismatch ? h('div', { style: styles.subtle }, t('waitingForHost')) : null,
            paused || editingEndpoint
              ? h(RoomConnectionForm, { key: activeShare.id, t, room: activeShare, owner,
                  busy: busy || !!stateError, refreshing: scanningInterfaces, interfaces: overlayInterfaceOptions(), error: interfaceError,
                  onRefresh: () => { void refreshInterfaces() },
                  onSubmit: fields => { void perform(owner ? 'restore' : 'updateEndpoint', fields, result => {
                    if (owner) rooms.upsertHosted({ ...activeShare, ...result, paused: false })
                    else if (result?.id) rooms.upsertJoined(result)
                    setNotice(t(owner ? 'sharedRestored' : 'endpointUpdated'))
                  }) },
                }) : null,
          ),
          h('div', { role: 'tablist', 'aria-label': t('roomSections'), style: styles.panelTablist }, roomTabs.map(item =>
            h('button', { key: item.id, type: 'button', role: 'tab', id: `room-tab-${item.id}`, className: 'dsh-sw-tab',
              'aria-selected': selectedRoomTab === item.id, 'aria-controls': 'room-detail-panel',
              tabIndex: selectedRoomTab === item.id ? 0 : -1,
              style: { ...styles.panelTab, ...(selectedRoomTab === item.id ? styles.panelTabSelected : null), ...(tabFocus.focusedId === item.id ? styles.panelTabKeyboardFocus : null) },
              ...tabFocus.events(item.id),
              onKeyDown: event => { tabFocus.keyboard(); moveTabFocus(event, roomTabs, selectedRoomTab, 'room-tab-', selectRoomTab) },
              onClick: () => selectRoomTab(item.id) },
              item.label, item.count ? h(Badge, { tone: 'neutral' }, item.count) : null))),
          h('section', { id: 'room-detail-panel', role: 'tabpanel', 'aria-labelledby': `room-tab-${selectedRoomTab}`, style: styles.stack },
            selectedRoomTab === 'overview' ? h('div', { style: styles.stack },
              invite ? h('div', { style: styles.card },
                h('div', { style: styles.row }, h('code', { style: { ...styles.code, flex: '1 1 240px' } }, invite),
                  h(Button, { small: true, disabled: busy, onClick: () => { void copyInvite(invite) } }, t('copyInvite')),
                  owner ? h(Button, { small: true, tone: 'danger', disabled: busy || !!stateError, onClick: () => { setStopConfirm(''); setInviteConfirm(activeShare.id) } }, t('revokeInvite')) : null),
                owner ? h('div', { style: styles.subtle }, t('inviteReusable')) : null,
                owner && inviteConfirm === activeShare.id ? h('div', { style: styles.row },
                  h('span', { style: styles.warning }, t('revokeInviteConfirm')),
                  h(Button, { small: true, tone: 'danger', disabled: busy || !!stateError, onClick: () => revokeInvite(activeShare) }, t('revokeInvite')),
                  h(Button, { small: true, disabled: busy, onClick: () => setInviteConfirm('') }, t('cancel'))) : null,
              ) : null,
              !owner ? h(Section, { title: t('roomPermissions'), action: h('span', { style: styles.permissionCount }, t('permissionsAllowedCount', { count: permissionRows.filter(item => item.allowed).length })) },
                h('div', { role: 'list', 'aria-label': t('roomPermissions'), style: styles.permissionListing },
                  ...permissionRows.map(permission => h('div', { key: permission.id, role: 'listitem', style: styles.permissionItem },
                    h('span', { style: styles.permissionName }, permission.label),
                    h('span', { style: { ...styles.permissionState, ...(permission.allowed ? styles.permissionStateAllowed : null) } },
                      h('span', { 'aria-hidden': true, style: { ...styles.permissionMark, ...(permission.allowed ? styles.permissionMarkAllowed : null) } }, permission.allowed ? '✓' : ''),
                      t(permission.allowed ? 'enabled' : 'notEnabled')))))) : null,
              h('div', { style: styles.roomFooter },
                owner ? h(React.Fragment, null,
                  !paused ? h(Button, { small: true, disabled: busy || !!stateError, onClick: () => pauseRoom(activeShare) }, t('pauseSharing')) : null,
                  renderDeleteRoom(activeShare),
                ) : h(Button, { small: true, tone: 'danger', variant: 'ghost', disabled: busy, onClick: () => { void perform('leave', { shareId: activeShare.id }, () => removeRoom(activeShare.id)) } }, t('leave')),
              ),
            ) : null,
            selectedRoomTab === 'requests' ? h(Section, { title: t('requestsTitle') }, renderRequests(activeShare.id)) : null,
            selectedRoomTab === 'devices' ? h(Section, { title: t('devicesTitle') }, renderDevices(activeShare.id)) : null,
            selectedRoomTab === 'prompts' ? h(Section, { title: t('promptsTitle') }, renderPrompts(activeShare.id)) : null,
            selectedRoomTab === 'members' ? h(Section, { title: t('membersTab') }, h('div', { style: styles.card },
              h('div', { style: styles.spread }, t('roleOwner'), h(Badge, { tone: 'success' }, t('memberOnline'))),
              ...list(guestRoster).map((member, index) => h('div', { key: `${member.label}:${index}`, style: styles.spread }, member.label,
                // A hidden tab is throttled by its own browser; say so rather than showing "offline".
                h(Badge, { tone: member.online ? 'success' : 'neutral' },
                  t(member.online ? (member.visible === false ? 'memberBackground' : 'memberOnline') : 'memberOffline')))),
            )) : null,
          ),
        )
      }

      function renderFileBrowser() {
        if (!activeShare) return null
        const canEdit = readable && activeShare.permissions.edit
        const canManage = readable && activeShare.permissions.manage === true
        const fileOpsBusy = busy || !!uploading || !!downloading
        const parts = filePath ? filePath.split('/').filter(Boolean) : []
        const crumbs = [{ path: '', label: t('rootFolder') }, ...parts.map((label, index) => ({ path: parts.slice(0, index + 1).join('/'), label }))]
        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 16 } },
          h('div', { style: styles.spread },
            h('div', { style: styles.stack }, h('h2', { ref: filePageHeading, tabIndex: -1, style: styles.sectionHeading }, t('filesHeading')), h('span', { style: styles.muted }, activeShare.title)),
            h(Button, { small: true, disabled: fileOpsBusy, onClick: () => showShare(activeShare, 'room') }, t('room')),
          ),
          fileFolders.length ? h('div', { role: 'group', 'aria-label': t('workspaceFolders'), style: { ...styles.row, gap: 6, overflowX: 'auto', paddingBottom: 2 } },
            fileFolders.map(folder => {
              const selected = folder.id === selectedFileFolderId
              return h(Button, { key: folder.id, small: true, tone: selected ? 'primary' : undefined, 'aria-pressed': selected, disabled: fileOpsBusy, title: folder.name,
                onClick: () => {
                  if (selected) return
                  setFileFolderId(folder.id)
                  void loadFiles(activeShare.id, '', { folderId: folder.id })
                } },
                h('span', { style: { display: 'block', maxWidth: 'min(36vw, 220px)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, folder.name))
            })) : null,
          h('div', { style: styles.card },
            h('div', { style: styles.spread },
              h('nav', { 'aria-label': t('folderPath'), style: { ...styles.row, gap: 5, minWidth: 0 } }, crumbs.map((crumb, index) => {
                const current = index === crumbs.length - 1
                return h(React.Fragment, { key: crumb.path },
                  index ? h('span', { 'aria-hidden': true, style: styles.subtle }, '/') : null,
                  current ? h('span', { 'aria-current': 'location', style: { ...styles.muted, overflowWrap: 'anywhere', minWidth: 0 } }, crumb.label)
                    : h(Button, { small: true, disabled: fileOpsBusy, title: crumb.label, onClick: () => { void loadFiles(activeShare.id, crumb.path, { folderId: selectedFileFolderId }) } },
                        h('span', { style: { display: 'block', maxWidth: 'min(32vw, 200px)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, crumb.label)),
                )
              })),
              h(Button, { small: true, disabled: fileOpsBusy, onClick: () => { void loadFiles(activeShare.id, filePath, { preserveFile: true, folderId: selectedFileFolderId }) } }, t('reload')),
            ),
            canEdit ? h('div', { style: styles.row },
              h(Field, { label: t('newFileName'), value: newFileName, onChange: setNewFileName, placeholder: t('newFilePlaceholder'), style: { flex: '1 1 240px' } }),
              h(Button, { tone: 'primary', small: true, disabled: fileOpsBusy || !newFileName.trim(), onClick: createFile }, t('newFile')),
              h(Button, { small: true, disabled: fileOpsBusy, onClick: () => setFileDialog({ kind: 'folder' }) }, t('newFolder')),
              h('input', {
                ref: uploadInput, type: 'file', multiple: true, style: { display: 'none' },
                onChange: event => {
                  const selected = Array.from(event.target.files || [])
                  event.target.value = ''
                  void uploadFiles(selected)
                },
              }),
              h(Button, { small: true, disabled: fileOpsBusy, onClick: () => uploadInput.current?.click() }, t('upload')),
            ) : null,
            uploading ? h('div', { style: styles.row },
              h('span', { style: styles.subtle, role: 'status' }, t(uploading.phase === 'preparing' ? 'uploadPreparing' : 'uploading', { name: uploading.name, loaded: formatBytes(uploading.loaded), total: formatBytes(uploading.total) })),
              h(Button, { small: true, onClick: cancelTransfer }, t('cancelTransfer')),
            ) : null,
            downloading ? h('div', { style: styles.row },
              h('span', { style: styles.subtle, role: 'status' }, `${t('download')} ${downloading.name} · ${formatBytes(downloading.loaded)} / ${formatBytes(downloading.total)}`),
              h(Button, { small: true, onClick: cancelTransfer }, t('cancelTransfer')),
            ) : null,
            fileEntries.length
              ? h('div', { style: { ...styles.stack, gap: 2 } },
                  narrow ? null : h('div', { style: { ...styles.fileGrid, ...styles.fileMeta, paddingBlock: 4, borderBottom: '1px solid var(--dsw-alias-border-l2)' } },
                    h('span', null, t('fileNameColumn')), h('span', null, t('fileSizeColumn')), h('span', null, t('fileModifiedColumn'))),
                  fileEntries.map(entry => {
                  const isFile = entry.kind === 'file'
                  const nextPath = joinWorkspacePath(filePath, entry.name)
                  const modified = typeof entry.mtimeMs === 'number' ? new Date(entry.mtimeMs) : null
                  return h('div', { key: `${entry.kind}:${entry.name}`, style: { ...styles.fileRow, ...(narrow ? { flexWrap: 'wrap' } : null) } },
                    h('button', {
                      type: 'button',
                      // A phone cannot show three columns; the name gets its own line and the size and
                      // time collapse into a second one.
                      style: { ...styles.treeButton, ...styles.fileGrid, ...styles.fileMain, ...(narrow ? { gridTemplateColumns: '1fr', rowGap: 2 } : null) }, disabled: fileOpsBusy, className: 'dsh-sw-hit dsh-sw-file-row', onClick: () => { if (isFile) void readFile(activeShare.id, nextPath, selectedFileFolderId); else void loadFiles(activeShare.id, nextPath, { folderId: selectedFileFolderId }) },
                    },
                      h('span', { style: { ...styles.row, flexWrap: 'nowrap', minWidth: 0, gap: 8 } }, h(Icon, { kind: isFile ? 'file' : 'folder' }),
                        h('span', { title: entry.name, style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, entry.name)),
                      narrow
                        ? h('span', { style: styles.fileMeta }, `${formatBytes(entry.size)} · ${modified && Number.isFinite(modified.getTime()) ? fileFormat.date.format(modified) : '—'}`)
                        : h('span', { style: styles.fileMeta, title: isFile && Number.isFinite(entry.size) ? `${fileFormat.number.format(entry.size)} B` : undefined }, formatBytes(entry.size)),
                      narrow ? null : h('span', { style: styles.fileMeta }, modified && Number.isFinite(modified.getTime()) ? h('time', { dateTime: modified.toISOString() }, fileFormat.date.format(modified)) : '—'),
                    ),
                    h('div', { style: styles.fileActions },
                      isFile ? h(Button, { small: true, disabled: fileOpsBusy, onClick: () => { void downloadFile(entry, nextPath) } }, t('download')) : null,
                      canManage ? h(Button, { small: true, disabled: fileOpsBusy, onClick: () => setFileDialog({ kind: 'rename', entry }) }, t('rename')) : null,
                      canManage ? h(Button, { small: true, disabled: fileOpsBusy, onClick: () => setFileDialog({ kind: 'delete', entry }) }, t('delete')) : null,
                    ),
                  )
                }))
              : h('div', { style: styles.muted }, t(fileLoadFailed ? 'directoryLoadFailed' : busy ? 'loading' : 'emptyFolder')),
            fileHasMore ? h('div', { style: styles.row },
              h(Button, { small: true, disabled: fileOpsBusy, onClick: () => { void loadMoreFiles() } }, t('loadMore'))) : null,
            fileSkipped > 0
              ? h('p', { style: { ...styles.subtle, margin: 0 } }, t('skippedEntries', { count: fileSkipped }))
              : null,
          ),
          binaryFile ? h('div', { style: styles.warning, role: 'status' }, `${t('binaryFileHint')} · ${binaryFile}`) : null,
          openFile ? h('section', { ref: fileEditor, tabIndex: -1, 'aria-label': openFile.path, style: styles.card },
            h('div', { style: styles.spread }, h('h3', { style: styles.sectionHeading }, t('fileHeading')),
              h('code', { style: styles.code }, `${fileFolders.find(folder => folder.id === openFile.rootId)?.name ? `${fileFolders.find(folder => folder.id === openFile.rootId).name} / ` : ''}${openFile.path}`)),
            fileConflict ? h('div', { style: { ...styles.warning, display: 'flex', flexDirection: 'column', gap: 10 }, role: 'status' },
              h('div', null, t('fileConflict')),
              h('div', { style: styles.row },
                h(Button, { small: true, disabled: fileOpsBusy, onClick: () => { void reloadFileConflict() } }, t('reload')),
                h(Button, { small: true, disabled: fileOpsBusy, onClick: () => { void overwriteFileConflict() } }, t('overwrite')),
                h(Button, { small: true, disabled: fileOpsBusy, onClick: () => { void saveConflictCopy() } }, t('saveCopy')),
              )) : null,
            h(TextArea, { label: t('fileText'), value: fileDraft, onChange: setFileDraft, rows: 14, readOnly: !canEdit }),
            canEdit ? h('div', { style: styles.row }, h(Button, { tone: 'primary', disabled: fileOpsBusy || !!fileConflict || fileDraft === openFile.text, onClick: saveOpenFile }, t('saveFile'))) : h('span', { style: styles.subtle }, t('readOnly')),
          ) : null,
        )
      }

      const immersiveConversation = readable && shareView === 'conversations' && !!nav.conversationId
      return h('main', { style: immersiveConversation ? styles.conversationPage : { ...styles.page, ...(narrow ? { padding: '14px 10px' } : null) } },
        h('div', { style: immersiveConversation ? { display: 'flex', flexDirection: 'column', width: '100%', height: '100%', minHeight: 0 } : styles.body },
          !immersiveConversation ? h(React.Fragment, null,
            h('header', { style: styles.spread },
              h('div', { style: styles.row }, h('h1', { style: styles.title }, t('title')),
                h('span', { style: styles.subtle, title: t('debugPathHint') }, `v${PLUGIN_VERSION}`)),
              shareView === 'setup'
                ? h(Button, { small: true, tone: 'quiet', disabled: busy, onClick: openManagementDrawer }, t('manageTab'))
                : h(Button, { small: true, disabled: busy, onClick: () => { setNotice(''); setError(''); showShare(null, 'setup') } }, t('roomList')),
            ),
          ) : null,
          error || stateError || nav.error ? h('div', { style: styles.error, role: 'alert' }, t('actionFailed', { error: error || stateError || nav.error })) : null,
          notice ? h('div', { style: styles.success, role: 'status' }, notice) : null,
          !notice && nav.notice ? h('div', { style: styles.warning, role: 'status' }, nav.notice) : null,
          shareView === 'setup' ? renderHome()
            : !readable || shareView === 'room' ? renderRoomScreen()
              : shareView === 'files' ? renderFileBrowser() : renderRoomScreen(),
          dialog && shareView === 'setup' ? h(SetupDialog, { t, kind: dialog, startMode: listenerMode, snapshot, onClose: () => setDialog(null),
            onRoom: (room, message) => {
              setDialog(null)
              setNotice(message || '')
              showShare(room, 'room')
            },
          }) : null,
          autoApprovalTarget ? h(AutoApprovalDialog, { key: autoApprovalTarget.id, t, label: autoApprovalTarget.label,
            onCancel: () => setAutoApprovalTargetId(null), onConfirm: () => setAutoApproval(autoApprovalTarget, true) }) : null,
          fileDialog ? h(FileActionDialog, {
            key: `${fileDialog.kind}:${fileDialog.entry?.name ?? ''}`, t, kind: fileDialog.kind, entry: fileDialog.entry, busy,
            onClose: () => { if (!busy) setFileDialog(null) },
            onSubmit: value => { void submitFileDialog(fileDialog, value) },
          }) : null,
          renameTarget ? h(RenameNameDialog, {
            key: `${renameTarget.kind}:${renameTarget.id || renameTarget.shareId}`, t,
            title: t(renameTarget.kind === 'host' ? 'renameHostTitle' : renameTarget.kind === 'self' ? 'renameSelfTitle' : 'renameDeviceTitle'),
            label: t('nameLabel'), initial: renameTarget.initial, maxLength: renameTarget.max, busy,
            hint: renameTarget.kind === 'self' ? t('renameSelfHint') : renameTarget.kind === 'device' ? t('renameDeviceHint') : '',
            onClose: () => { if (!busy) setRenameTarget(null) }, onSubmit: submitRename,
          }) : null,
          !immersiveConversation && busy ? h('div', { style: styles.subtle, role: 'status' }, t('loading')) : null,
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'layout', 'configForms'],
      apply(ctx) {
        let active
        let opening
        const t = ctx.locale.bind(NS)
        const promptBadgeStore = (() => {
          let snapshot = { sessionId: null, count: 0 }
          const listeners = new Set()
          return {
            subscribe(listener) {
              listeners.add(listener)
              return () => listeners.delete(listener)
            },
            get() { return snapshot },
            set(sessionId, count) {
              if (snapshot.sessionId === sessionId && snapshot.count === count) return
              snapshot = { sessionId, count }
              for (const listener of [...listeners]) {
                try { listener() } catch { /* ignore */ }
              }
            },
          }
        })()
        const presence = pagePresence()
        const settingsForm = ctx.configForms.get(PANEL_ID)
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'shared-workspaces: dictionaries')
        installDsh03ClientAdapter(ctx, t)
        ctx.effect(() => {
          presence.start()
          return () => {
            presence.stop()
            opening?.abort()
            closeExternal()
            rooms.dispose()
          }
        }, 'shared-workspaces: room state')

        function closeExternal(restore = false) {
          const entry = active
          if (!entry) return
          active = undefined
          if (entry.pendingPrompts?.size) {
            entry.pendingPrompts.clear()
            promptBadgeStore.set(entry.id, 0)
          }
          entry.stopState?.()
          entry.stopSelection?.()
          const listState = entry.sessions.list.getSnapshot()
          const wasSelected = (listState.byId[entry.id]?.retainedBy.mainView ?? 0) > 0
          if (restore && wasSelected && entry.localId && listState.byId[entry.localId]) {
            entry.workspace.openSession(entry.localId)
            entry.registration.unregister()
            return
          }
          if (wasSelected) closeExternalWorkspaceSession(entry.workspace, entry.id)
          entry.registration.unregister()
          if (!restore || !wasSelected) return
          rooms.navigate({ shareId: entry.shareId, view: 'room' })
          ctx.layout.selectPanel(PANEL_ID)
        }

        async function cancelPendingPrompt(entry) {
          if (!entry?.pendingPrompts?.size) return
          const requestId = [...entry.pendingPrompts][0]
          try {
            await callControl('cancelPrompt', { shareId: entry.shareId, requestId })
            entry.pendingPrompts.delete(requestId)
            if (active === entry) promptBadgeStore.set(entry.id, entry.pendingPrompts.size)
          } catch (error) {
            logDebug('prompt:cancelFailed', messageOf(error))
          }
        }

        let nativeDiag = ''
        let navigationStamp = 0

        // A paired device reading a conversation advances a watermark on the host. DSH reconciles
        // unread state when a Session is retained, so a transient retain/release is enough to clear
        // the owner's dot - the same trick the official mobile plugin uses.
        const readSeen = new Map()
        function applyReadMarks(marks) {
          const sessions = ctx.get('sessions')
          for (const mark of marks) {
            if (typeof mark?.sessionId !== 'string' || typeof mark?.readAt !== 'number') continue
            if (!(mark.readAt > (readSeen.get(mark.sessionId) ?? 0))) continue
            readSeen.set(mark.sessionId, mark.readAt)
            if (typeof sessions?.retain !== 'function') continue
            try {
              const reference = sessions.retain(mark.sessionId, { source: 'shared-workspaces' })
              reference?.release?.()
            } catch (error) {
              logDebug('readMark:failed', messageOf(error))
            }
          }
        }
        async function openNative(next, sessions, workspace, signal) {
          // Failure state is per call: two quick navigation clicks must never attribute one open's
          // failure to the other.
          const fail = (failure, error) => ({ opened: false, failure, ...(error === undefined ? {} : { error }) })
          logDebug('openNative:start', { shareId: next.shareId, conversationId: next.conversationId })
          const items = await rooms.loadIndex(next.shareId)
          logDebug('openNative:indexed', { count: Array.isArray(items) ? items.length : 0 })
          signal.throwIfAborted()
          const share = findRoom(rooms.getState(), next.shareId)
          if (!share) return fail('share')
          if (!rooms.canRead(share.id)) return fail('permission')
          // A restored room may not list a conversation the host still serves; ask the host anyway.
          const item = list(items).find(row => row.id === next.conversationId) ?? { id: next.conversationId }
          if (share.role === 'owner') {
            const known = sessions.list?.getSnapshot?.().byId?.[item.id] !== undefined
            if (known) {
              try {
                workspace.openSession(item.id)
                return true
              } catch (error) {
                logDebug('openNative:localFailed', messageOf(error))
              }
            } else {
              logDebug('openNative:localUnknown', { conversationId: item.id })
            }
          }
          if (active?.shareId === share.id && active.conversationId === item.id) {
            workspace.openSession(active.id)
            return { opened: true }
          }
          const initial = await rooms.readConversation(share.id, item.id, null, signal)
          signal.throwIfAborted()
          if (!initial) return fail('read')
          if (!rooms.canRead(share.id)) return fail('permission')
          logDebug('openNative:initial', { entries: Array.isArray(initial?.entries) ? initial.entries.length : -1, messages: Array.isArray(initial?.messages) ? initial.messages.length : -1 })
          const firstPage = nativePageFromResponse(initial)
          const id = 'shared:' + window.crypto.randomUUID()
          const localId = active?.localId ?? Object.values(sessions.list.getSnapshot().byId)
            .find(row => row.external !== true && (row.retainedBy.mainView ?? 0) > 0)?.id
          closeExternal()

          const catalogRevision = share.catalogRevision
          const read = async (cursor, readSignal) => {
            try {
              const response = await rooms.readConversation(share.id, item.id, cursor, readSignal)
              readSignal.throwIfAborted()
              return nativePageFromResponse(response)
            } catch (error) {
              if (!readSignal.aborted && [403, 404, 503].includes(error?.status) && active?.id === id) closeExternal(true)
              throw error
            }
          }
          let initialPage = firstPage
          const live = true
          const writable = share.permissions?.chat === true
          // The external Session API is a core capability: a stock DSH build has no
          // registerExternalSession, and calling it would only surface a TypeError.
          if (typeof sessions?.registerExternalSession !== 'function') {
            logDebug('openNative:unsupported', { hasSessions: !!sessions })
            return fail('unsupported')
          }
          let capabilities = new Set()
          try {
            const hello = await callControl('hello', { shareId: share.id }, signal)
            if (Array.isArray(hello?.capabilities)) capabilities = new Set(hello.capabilities)
            logDebug('openNative:capabilities', { protocol: hello?.protocol ?? null, capabilities: [...capabilities] })
          } catch (error) {
            logDebug('openNative:helloFailed', messageOf(error))
          }
          const supportsStreamDelta = capabilities.has('stream-delta')
          const supportsPromptStatus = capabilities.has('prompt-status')
          const supportsConversationStream = capabilities.has('conversation-stream')
          const supportsConversationHead = capabilities.has('conversation-head')
          const supportsNativeStream = capabilities.has('native-conversation-stream')
          const supportsNativeQueue = supportsNativeStream && capabilities.has('native-conversation-queue')
          const supportsNativeResume = supportsNativeQueue && capabilities.has('native-conversation-resume')
          const supportsSharedSkills = capabilities.has('shared-skills')
          const pendingPrompts = new Set()
          const watchPromptStatus = sentId => {
            void (async () => {
              for (let attempts = 0; attempts < 1300; attempts += 1) {
                await new Promise(resolve => setTimeout(resolve, 1500))
                if (active?.id !== id) return
                try {
                  const state = await callControl('promptStatus', { shareId: share.id, requestId: sentId })
                  if (state?.status !== 'queued' && state?.status !== 'sending') {
                    pendingPrompts.delete(sentId)
                    if (active?.id === id) promptBadgeStore.set(id, pendingPrompts.size)
                    return
                  }
                } catch (error) {
                  if ([403, 404].includes(error?.status)) {
                    pendingPrompts.delete(sentId)
                    if (active?.id === id) promptBadgeStore.set(id, pendingPrompts.size)
                    return
                  }
                }
              }
            })()
          }
          const lastEntrySeq = page => (page?.entries?.length ? page.entries[page.entries.length - 1].event.seq : -1)
          let kickWatch = null
          const watchNativeConversation = async function* (readSignal) {
            let failures = 0
            const pause = ms => new Promise(resolve => {
              if (readSignal.aborted) { resolve(); return }
              let timer
              const done = () => {
                clearTimeout(timer)
                readSignal.removeEventListener('abort', done)
                resolve()
              }
              timer = setTimeout(done, ms)
              readSignal.addEventListener('abort', done, { once: true })
            })
            while (!readSignal.aborted) {
              const controller = new AbortController()
              const kick = () => { try { controller.abort() } catch { /* ignore */ } }
              kickWatch = kick
              const signal = AbortSignal.any([readSignal, controller.signal])
              try {
                const iterator = streamControl('conversationStream', {
                  shareId: share.id, conversationId: item.id, nativeStream: true,
                }, signal)[Symbol.asyncIterator]()
                let step = await new Promise((resolve, reject) => {
                  let settled = false
                  const timer = setTimeout(() => {
                    if (settled) return
                    settled = true
                    kick()
                    reject(Object.assign(new Error('Streaming response is unavailable.'), { code: 'stream-timeout' }))
                  }, 12_000)
                  iterator.next().then(value => {
                    if (settled) return
                    settled = true
                    clearTimeout(timer)
                    resolve(value)
                  }, error => {
                    if (settled) return
                    settled = true
                    clearTimeout(timer)
                    reject(error)
                  })
                })
                for (;;) {
                  if (signal.aborted) return
                  if (step.done) break
                  const frame = step.value
                  failures = 0
                  if (frame && typeof frame === 'object') {
                    if (frame.type === 'snapshot') {
                      yield { kind: 'native-replace', opening: frame }
                    } else if (frame.type === 'event') {
                      yield { kind: 'native-event', entry: frame, running: frame.running === true }
                    } else if (frame.type === 'assistant-stream') {
                      yield { kind: 'native-frame', frame: frame.frame, running: frame.running === true }
                    } else if (frame.type === 'queue') {
                      yield { kind: 'native-projection', inbox: frame.inbox, running: frame.running === true }
                    } else if (frame.type === 'error') {
                      throw Object.assign(new Error(typeof frame.message === 'string' ? frame.message : 'Stream error.'), { status: frame.status })
                    }
                  }
                  step = await iterator.next()
                }
                if (!readSignal.aborted) throw new Error('Native conversation stream ended unexpectedly.')
              } catch (error) {
                if (readSignal.aborted) return
                if (controller.signal.aborted && error?.code !== 'stream-timeout') continue
                const text = messageOf(error)
                logDebug('watch:nativeError', text)
                if ([403, 404].includes(error?.status) && active?.id === id) { closeExternal(true); return }
                failures += 1
                await pause(Math.min(5000, 300 * failures))
              } finally {
                controller.abort()
                if (kickWatch === kick) kickWatch = null
              }
            }
          }
          let registration
          try {
            registration = sessions.registerExternalSession({
            sessionId: id, title: item.title ?? next.conversationId, owner: share.id, readOnly: !writable,
            // DSH's own model menu reads these two: a shared conversation's routes live on the
            // computer that owns it, so the room answers instead of this machine's catalog.
            async models() {
              return modelSnapshot(await callControl('models', { shareId: share.id, conversationId: item.id }))
            },
            async selectModel(selection) {
              const result = await callControl('changeModel', {
                shareId: share.id, conversationId: item.id, provider: selection.provider, model: selection.model,
                ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
              })
              logDebug('model:selected', { conversationId: item.id, provider: selection.provider, model: selection.model })
              return modelSnapshot(result)
            },
            ...(writable ? {
              async prompt(text, requestId, promptSignal, mode, images) {
                try {
                  let guestSkill
                  const invocation = supportsSharedSkills && typeof text === 'string'
                    ? text.match(/^\/([a-z0-9][a-z0-9_-]{0,127})(?=\s|$)/u) : null
                  const entry = active
                  if (invocation && entry?.id === id) {
                    await loadSkillCatalog(entry)
                    if (entry.id === id && !entry.skillNames?.includes(invocation[1])) {
                      try {
                        const local = await callControl('localSkill', { name: invocation[1] }, promptSignal)
                        if (local?.skill?.name === invocation[1] && typeof local.skill.content === 'string') {
                          guestSkill = { name: local.skill.name, content: local.skill.content }
                        }
                      } catch (error) {
                        logDebug('skills:localUnavailable', messageOf(error))
                      }
                    }
                  }
                  logDebug('prompt:send', { conversationId: item.id, length: text.length, requestId: requestId ?? null,
                    mode: mode === 'steer' ? 'steer' : 'queue', images: Array.isArray(images) ? images.length : 0,
                    ...(guestSkill ? { skill: guestSkill.name } : {}) })
                  const result = await callControl('submitPrompt', { shareId: share.id, conversationId: item.id, text,
                    ...(mode === 'steer' ? { mode: 'steer' } : {}),
                    ...(Array.isArray(images) && images.length > 0 ? { images } : {}),
                    ...(guestSkill ? { guestSkill } : {}),
                    ...(typeof requestId === 'string' && requestId ? { requestId } : {}) }, promptSignal)
                  if (result?.status === 'queued' && supportsPromptStatus) {
                    const sentId = typeof result?.id === 'string' ? result.id : requestId
                    if (typeof sentId === 'string' && sentId && !pendingPrompts.has(sentId)) {
                      pendingPrompts.add(sentId)
                      promptBadgeStore.set(id, pendingPrompts.size)
                      watchPromptStatus(sentId)
                    }
                    logDebug('prompt:queued', { conversationId: item.id, requestId: sentId ?? null })
                  } else {
                    logDebug('prompt:accepted', { conversationId: item.id, status: result?.status ?? 'sent' })
                  }
                  kickWatch?.()
                  // Pending and auto-approved prompts are both accepted by the host; the message
                  // reaches the transcript after approval, so a rejected echo would invite a resend.
                  return { ok: true, value: { accepted: true } }
                } catch (error) {
                  return { ok: false, error: { code: 'shared/prompt-failed', message: messageOf(error) } }
                }
              },
              async cancel() {
                try {
                  await callControl('cancelTurn', { shareId: share.id, conversationId: item.id })
                  logDebug('prompt:cancel', { conversationId: item.id })
                  return { ok: true, value: { accepted: true } }
                } catch (error) {
                  return { ok: false, error: { code: 'shared/cancel-failed', message: messageOf(error) } }
                }
              },
              ...(supportsNativeQueue ? {
                async updateQueue(itemId, action) {
                  if (typeof itemId !== 'string' || !action || typeof action !== 'object') {
                    return { ok: false, error: { code: 'shared/queue-failed', message: 'The waiting message could not be changed.' } }
                  }
                  try {
                    const text = action.kind === 'edit' && Array.isArray(action.content)
                      ? action.content.filter(part => part?.type === 'text').map(part => part.text ?? '').join('') : undefined
                    await callControl('updateQueue', {
                      shareId: share.id, conversationId: item.id, itemId, operation: action.kind,
                      ...(text === undefined ? {} : { text }),
                    })
                    kickWatch?.()
                    return { ok: true, value: { accepted: true } }
                  } catch (error) {
                    return { ok: false, error: { code: 'shared/queue-failed', message: messageOf(error) } }
                  }
                },
                // DSH 0.4 added an explicit idle-queue Resume action. Older Hosts do not
                // advertise it, so their shared sessions keep the previous no-button behaviour.
                ...(supportsNativeResume ? {
                  async resumeQueue() {
                    try {
                      await callControl('resumeQueue', { shareId: share.id, conversationId: item.id })
                      kickWatch?.()
                      return { ok: true, value: { accepted: true } }
                    } catch (error) {
                      return { ok: false, error: { code: 'shared/queue-failed', message: messageOf(error) } }
                    }
                  },
                } : {}),
              } : {}),
            } : {}),
            async readAttachment(attachment) {
              try {
                const result = await callControl('readAttachment', { shareId: share.id, conversationId: item.id, attachment })
                if (!result || typeof result.data !== 'string') throw new Error('Attachment is unavailable.')
                return {
                  ok: true,
                  value: {
                    attachment: result.attachment && typeof result.attachment === 'object' ? result.attachment : attachment,
                    data: base64ToBytes(result.data),
                  },
                }
              } catch (error) {
                return { ok: false, error: { code: 'shared/attachment-failed', message: messageOf(error) } }
              }
            },
            open(readSignal) {
              readSignal.throwIfAborted()
              if (!rooms.canRead(share.id)) throw new Error('Shared conversation access was revoked.')
              const page = initialPage
              initialPage = undefined
              return page === undefined ? read(null, readSignal) : Promise.resolve(page)
            },
            loadOlder: ({ cursor }, readSignal) => read(cursor, readSignal),
            mergePages: mergeNativePages,
            async *watch(readSignal) {
              if (!live) { await waitForAbort(readSignal); return }
              if (supportsNativeStream) { yield* watchNativeConversation(readSignal); return }
              let seen = lastEntrySeq(firstPage)
              let seenRunning = firstPage?.running === true
              // Live text: the host sends a growing snapshot, the core wants dense frames, so the
              // delta is computed here and framed with consecutive revisions.
              let streamAttempt = null
              let streamRevision = 0
              let streamText = ''
              const streamFrames = stream => {
                const frames = []
                if (stream.attemptId !== streamAttempt) {
                  streamAttempt = stream.attemptId
                  streamRevision = 1
                  streamText = ''
                  frames.push({ type: 'start', attemptId: stream.attemptId, revision: 1,
                    startedAfterSeq: stream.startedAfterSeq ?? -1, turn: stream.turn ?? 1, step: stream.step ?? 1 })
                  frames.push({ type: 'chunk', attemptId: stream.attemptId, revision: ++streamRevision, index: 0, time: Date.now(),
                    chunk: { type: 'block-start', index: 0, blockType: 'text' } })
                }
                let nextText = streamText
                if (typeof stream.delta === 'string' && Number.isSafeInteger(stream.offset) && stream.offset === streamText.length) {
                  nextText = streamText + stream.delta
                } else if (typeof stream.text === 'string') {
                  nextText = stream.text
                }
                if (nextText.length > streamText.length) {
                  const text = nextText.slice(streamText.length)
                  frames.push({ type: 'chunk', attemptId: streamAttempt, revision: ++streamRevision, index: 0, time: Date.now(),
                    chunk: { type: 'text-delta', index: 0, text } })
                  streamText = nextText
                }
                return frames
              }
              let failures = 0
              let longPoll = !supportsConversationStream
              // Every wake-up must detach its abort listener; otherwise a long-lived conversation
              // keeps one closure per poll on the signal until it is finally closed.
              const pause = ms => new Promise(resolve => {
                if (readSignal.aborted) { resolve(); return }
                let timer
                const done = () => {
                  clearTimeout(timer)
                  readSignal.removeEventListener('abort', done)
                  resolve()
                }
                timer = setTimeout(done, ms)
                readSignal.addEventListener('abort', done, { once: true })
              })
              while (!readSignal.aborted) {
                if (!longPoll) {
                  const controller = new AbortController()
                  kickWatch = () => { try { controller.abort() } catch { /* ignore */ } }
                  const streamSignal = AbortSignal.any([readSignal, controller.signal])
                  try {
                    const iterator = streamControl('conversationStream', {
                      shareId: share.id, conversationId: item.id, sinceSeq: seen, running: seenRunning,
                      frameBatch: true,
                      ...(streamAttempt === null ? {} : { streamAttempt, streamLength: streamText.length }),
                    }, streamSignal)[Symbol.asyncIterator]()
                    let firstFrame = true
                    for (;;) {
                      let step
                      if (firstFrame) {
                        step = await new Promise((resolve, reject) => {
                          let settled = false
                          const timer = setTimeout(() => {
                            if (settled) return
                            settled = true
                            reject(Object.assign(new Error('Streaming response is unavailable.'), { code: 'stream-timeout' }))
                          }, 12_000)
                          iterator.next().then(value => {
                            if (settled) return
                            settled = true
                            clearTimeout(timer)
                            resolve(value)
                          }, error => {
                            if (settled) return
                            settled = true
                            clearTimeout(timer)
                            reject(error)
                          })
                        })
                        firstFrame = false
                      } else {
                        step = await iterator.next()
                      }
                      if (step.done) break
                      const frame = step.value
                      if (readSignal.aborted) return
                      failures = 0
                      const incoming = frame?.type === 'batch' && Array.isArray(frame.events) ? frame.events : [frame]
                      for (const item of incoming) {
                        if (readSignal.aborted) return
                        if (item?.type === 'stream' && item.stream) {
                          for (const out of streamFrames(item.stream)) yield { kind: 'stream', frame: out }
                        } else if (item?.type === 'entries') {
                          const entries = Array.isArray(item.entries) ? item.entries : []
                          const running = item.running === true
                          if (entries.length > 0) {
                            seen = entries[entries.length - 1].event.seq
                            logDebug('watch:new', { seq: seen, entries: entries.length, running, types: entries.slice(0, 8).map(entry => entry?.event?.type) })
                            yield { kind: 'append', entries, running }
                          }
                          seenRunning = running
                        } else if (item?.type === 'running') {
                          const running = item.running === true
                          if (running !== seenRunning) {
                            seenRunning = running
                            logDebug('watch:running', running)
                            yield { kind: 'append', entries: [], running }
                          }
                        } else if (item?.type === 'resync') {
                          const full = await read(null, readSignal)
                          if (readSignal.aborted || !full) return
                          seen = lastEntrySeq(full)
                          seenRunning = full.running === true
                          streamAttempt = null
                          streamText = ''
                          logDebug('watch:resync', { seq: seen, entries: full.entries.length })
                          yield { kind: 'replace', page: full }
                        } else if (item?.type === 'error') {
                          throw Object.assign(new Error(typeof item.message === 'string' ? item.message : 'Stream error.'), { status: item.status })
                        }
                      }
                    }
                    if (readSignal.aborted) return
                    await pause(250)
                    continue
                  } catch (error) {
                    if (controller.signal.aborted && !readSignal.aborted) continue
                    if (readSignal.aborted) return
                    const text = messageOf(error)
                    logDebug('watch:error', text)
                    const unknownOperation = /unknown collaboration operation|Unknown collaboration operation|Unknown control operation|Streaming response is unavailable/i.test(text)
                    if ((unknownOperation || error?.code === 'stream-timeout') && failures === 0) {
                      controller.abort()
                      longPoll = true
                      continue
                    }
                    if ([403, 404].includes(error?.status) && active?.id === id) { closeExternal(true); return }
                    failures += 1
                    if (failures === 3) logDebug('watch:offline', text)
                    await pause(Math.min(5000, 800 * failures))
                    continue
                  }
                }
                if (longPoll) {
                  let result
                  const controller = new AbortController()
                  kickWatch = () => { try { controller.abort() } catch { /* ignore */ } }
                  const signal = AbortSignal.any([readSignal, controller.signal])
                  try {
                    result = await callControl('conversationWatch', {
                      shareId: share.id, conversationId: item.id, sinceSeq: seen, running: seenRunning, waitMs: 10000,
                      ...(supportsStreamDelta ? { streamDelta: true } : {}),
                      ...(streamAttempt === null ? {} : { streamAttempt, streamLength: streamText.length }),
                    }, signal)
                    failures = 0
                  } catch (error) {
                    if (controller.signal.aborted && !readSignal.aborted) continue
                    const text = messageOf(error)
                    logDebug('watch:error', text)
                    if ([403, 404].includes(error?.status) && active?.id === id) { closeExternal(true); return }
                    if (failures === 0 && /unknown collaboration operation|Unknown collaboration operation/i.test(text)) {
                      longPoll = false
                      continue
                    }
                    failures += 1
                    if (failures === 3) logDebug('watch:offline', text)
                    await pause(Math.min(5000, 800 * failures))
                    continue
                  }
                  if (readSignal.aborted) return
                  if (result?.stream) {
                    for (const frame of streamFrames(result.stream)) yield { kind: 'stream', frame }
                  }
                  if (result?.truncated === true) {
                    const full = await read(null, readSignal)
                    if (readSignal.aborted || !full) return
                    seen = lastEntrySeq(full)
                    seenRunning = full.running === true
                    logDebug('watch:resync', { seq: seen, entries: full.entries.length })
                    yield { kind: 'replace', page: full }
                    continue
                  }
                  const entries = Array.isArray(result?.entries) ? result.entries : []
                  const running = result?.running === true
                  if (entries.length > 0) {
                    seen = entries[entries.length - 1].event.seq
                    seenRunning = running
                    logDebug('watch:new', { seq: seen, entries: entries.length, running, types: entries.slice(0, 8).map(entry => entry?.event?.type) })
                    yield { kind: 'append', entries, running }
                    continue
                  }
                  if (running !== seenRunning) {
                    seenRunning = running
                    logDebug('watch:running', running)
                    yield { kind: 'append', entries: [], running }
                  }
                  continue
                }
                await pause(2500)
                if (readSignal.aborted) return
                if (typeof document !== 'undefined' && document.hidden) continue
                if (supportsConversationHead) {
                  try {
                    const head = await callControl('conversationHead', { shareId: share.id, conversationId: item.id }, readSignal)
                    if (head?.known && Number.isSafeInteger(head.seq) && head.seq <= seen) {
                      const running = head.running === true
                      if (running !== seenRunning) {
                        seenRunning = running
                        logDebug('watch:running', running)
                        yield { kind: 'append', entries: [], running }
                      }
                      continue
                    }
                  } catch (error) {
                    if (readSignal.aborted) return
                    if ([403, 404].includes(error?.status) && active?.id === id) { closeExternal(true); return }
                  }
                }
                let page
                try {
                  page = await read(null, readSignal)
                } catch (error) {
                  logDebug('watch:error', messageOf(error))
                  if ([403, 404].includes(error?.status) && active?.id === id) { closeExternal(true); return }
                  continue
                }
                if (readSignal.aborted || !page) return
                const seq = lastEntrySeq(page)
                if (seq === seen && (page.running === true) === seenRunning) continue
                seenRunning = page.running === true
                const fresh = page.entries.filter(entry => entry.event.seq > seen)
                if (fresh.length > 0 && fresh.length < page.entries.length) {
                  seen = seq
                  yield { kind: 'append', entries: fresh, running: seenRunning }
                  continue
                }
                seen = seq
                yield { kind: 'replace', page }
              }
            },
            })
          } catch (error) {
            logDebug('openNative:registerFailed', messageOf(error))
            return fail('register', messageOf(error))
          }
          logDebug('openNative:registered', { externalId: id, writable })
          // The panel shows the room once the native chat owns the conversation, so no stale
          // conversation page is left behind.
          rooms.navigate({ shareId: share.id, view: 'room' })
          // Tell the host this device opened the conversation so its unread dot can clear. Fire and
          // forget: a rejected watermark must never stop the conversation from opening.
          if (share.role !== 'owner') {
            void callControl('markRead', { shareId: share.id, conversationId: item.id }).catch(() => {})
          }
          const entry = { id, shareId: share.id, conversationId: item.id, localId, sessions, workspace, registration, pendingPrompts,
            writable, capabilities, skillCatalog: null, skillNames: [], skillListeners: new Set() }
          active = entry
          try {
            workspace.openSession(id)
            entry.stopSelection = sessions.retainInfo(id).subscribe(() => {
              if (active === entry && !(sessions.retainInfo(id).getSnapshot().retainedBy.mainView > 0)) closeExternal()
            })
            entry.stopState = rooms.subscribeState(() => {
              if (active !== entry) return
              if (!rooms.canRead(share.id)) closeExternal(true)
              else if (findRoom(rooms.getState(), share.id)?.catalogRevision !== catalogRevision) {
                void rooms.loadIndex(share.id).then(rows => {
                  if (active === entry && rows && !rows.some(row => row.id === item.id)) closeExternal(true)
                })
              }
            })
          } catch (error) {
            closeExternal()
            throw error
          }
          return { opened: true }
        }

        function navigationDiag(sessions, workspace, next) {
          return `ws=${workspace ? 'y' : 'n'} sid=${next.conversationId ? 'y' : 'n'} view=${next.view ?? '-'} reg=${typeof sessions?.registerExternalSession === 'function' ? 'y' : 'n'}`
        }

        function firstConversationId(shareId) {
          return list(rooms.getIndexes().get(shareId)?.items)[0]?.id ?? null
        }

        function openNavigation(next) {
          opening?.abort()
          const stamp = ++navigationStamp
          logDebug('openNavigation', { view: next.view ?? null, conversationId: next.conversationId ?? null, hasWorkspace: !!ctx.get('uiWorkspace'), hasSessionId: !!next.conversationId })
          const sessions = ctx.get('sessions')
          const workspace = ctx.get('uiWorkspace')
          // Only a named shared conversation belongs on the native chat surface. Setup, room and file
          // views are ordinary panel pages, so switching to them must never look like a failed
          // conversation open.
          if (next.view !== 'conversations') {
            logDebug('openNavigation:panel', { view: next.view ?? null })
            showPanel({ shareId: next.shareId ?? null, view: next.view ?? 'setup' })
            return
          }
          if (!workspace?.openSession) {
            logDebug('openNavigation:fallback', { reason: 'uiWorkspace.openSession missing' })
            nativeDiag = navigationDiag(sessions, workspace, next)
            showPanel({ shareId: next.shareId, view: 'room', error: `${t('nativeRequired')} (${nativeDiag})` })
            return
          }
          let conversationId = next.conversationId
          if (!conversationId) {
            conversationId = firstConversationId(next.shareId)
            if (!conversationId) {
              const indexed = rooms.getIndexes().get(next.shareId)
              if (!indexed) {
                void rooms.loadIndex(next.shareId).then(items => {
                  if (stamp !== navigationStamp) return
                  const first = list(items)[0]
                  if (first?.id) openNavigation({ shareId: next.shareId, view: 'conversations', conversationId: first.id })
                  else showPanel({ shareId: next.shareId, view: 'room', notice: t('conversationsEmpty') })
                })
                return
              }
              logDebug('openNavigation:noConversation', { shareId: next.shareId })
              showPanel({ shareId: next.shareId, view: 'room', notice: t('conversationsEmpty') })
              return
            }
          }
          const target = conversationId === next.conversationId ? next : { ...next, conversationId }
          const controller = new AbortController()
          opening = controller
          const signal = AbortSignal.any([controller.signal, ctx.layout.beginNavigation()])
          void openNative(target, sessions, workspace, signal).then(result => {
            logDebug('openNative:result', { opened: result.opened, failure: result.failure || null })
            if (!result.opened && !signal.aborted) {
              showPanel({ shareId: target.shareId, view: 'room', error: nativeFailureText(result.failure, result.error) })
            }
          }, error => {
            logDebug('openNative:error', messageOf(error))
            if (signal.aborted) return
            console.warn('[shared-workspaces] native conversation navigation failed:', messageOf(error))
            showPanel({ shareId: target.shareId, view: 'room', error: nativeFailureText('error', messageOf(error)) })
          })
        }

        /** Explain why a shared conversation could not reach the native chat surface. */
        function nativeFailureText(failure, detail) {
          const reason = detail ? ` ${detail}` : ''
          if (failure === 'unsupported') return `${t('corePatchRequired')}${reason}`
          if (failure === 'register') return `${t('corePatchRequired')} [register]${reason}`
          return `${t('conversationUnavailable')} [${failure || 'unknown'}]${reason}`
        }

        async function createConversation(shareId) {
          const share = findRoom(rooms.getState(), shareId)
          if (!share || !rooms.canRead(shareId)) return
          try {
            logDebug('createConversation:start', { shareId })
            const created = await callControl('newConversation', { shareId, title: `${t('newConversationTitle')} ${new Date().toLocaleString()}` })
            await rooms.loadIndex(shareId, true)
            const createdId = created?.conversationId ?? created?.id ?? created?.sessionId
            if (createdId) openNavigation({ shareId, view: 'conversations', conversationId: createdId })
          } catch (error) {
            console.warn('[shared-workspaces] create conversation failed:', messageOf(error))
          }
        }

        function showPanel(next) {
          closeExternal(true)
          rooms.navigate(next)
          ctx.layout.selectPanel(PANEL_ID)
        }

        function handleSidebarSetup(kind, shareId) {
          if (kind === 'pause') {
            void pauseHostedRoom(shareId)
            return
          }
          if (kind === 'delete') {
            const share = rooms.getState().hosted.find(item => item.id === shareId)
            if (!share) return
            openNavigation({ shareId: share.id, view: 'room' })
            requestSidebarSetup('delete', shareId)
            return
          }
          if (kind === 'create' || kind === 'join') {
            openNavigation({ shareId: null, view: 'setup' })
            requestSidebarSetup(kind)
          }
        }

        function headerAction({ sessionId, t: translate }) {
          const badge = useSyncExternalStore(promptBadgeStore.subscribe, promptBadgeStore.get)
          if (!active || active.id !== sessionId) return null
          const pending = badge.sessionId === sessionId ? badge.count : 0
          return h(React.Fragment, null,
            pending > 0 ? h(Button, { small: true, tone: 'quiet', onClick: () => { void cancelPendingPrompt(active) } },
              `${translate('promptWaiting')} · ${translate('cancelPrompt')}`) : null,
            h(Button, { small: true, tone: 'quiet', onClick: () => closeExternal(true) },
              translate(active.localId ? 'backToLocal' : 'backToConversations')))
        }
        // Native bubbles and action rows stay intact. The new seat uses DSH's durable message id;
        // the old bubble-top seat remains only as a fallback for pre-migration attribution records.
        function SharedMessageAuthor({ sessionId, messageId, rpcId }) {
          const current = useSyncExternalStore(rooms.subscribeState, rooms.getState)
          const navigation = useSyncExternalStore(rooms.subscribeNavigation, rooms.getNavigation)
          if (typeof sessionId !== 'string' || (typeof messageId !== 'string' && typeof rpcId !== 'string')) return null
          // The native chat uses an opaque external session id for a visitor. Attribution is
          // keyed by the room's conversation id, which is also the host's real session id.
          const conversationId = active && active.id === sessionId ? active.conversationId : sessionId
          const matches = row => typeof messageId === 'string'
            ? row.messageId === messageId
            : !row.messageId && row.rpcId === rpcId
          let candidates
          if (active && active.id === sessionId) {
            if (!rooms.canRead(active.shareId)) return null
            const room = findRoom(current, active.shareId)
            if (!room) return null
            candidates = [room]
          } else {
            candidates = roomRows(current).filter(room =>
              list(room.authors).some(author => author.conversationId === conversationId && matches(author)))
            if (!candidates.length) return null
          }
          const preferred = candidates.find(room => room.id === navigation.shareId) || candidates[0]
          const author = list(preferred.authors).find(row => row.conversationId === conversationId && matches(row))
          const name = typeof author?.name === 'string' ? author.name.trim() : ''
          if (!name) return null
          return h(React.Fragment, null,
            typeof messageId === 'string' ? h('style', null,
              '[data-clock="start"]:has([data-shared-message-author]) > span:first-child { padding-right: 0; }'
              + '[data-clock="start"]:has([data-shared-message-author]) > button { order: 2; }') : null,
            h('div', {
              'data-shared-message-author': author.senderId,
              title: name,
              style: typeof messageId === 'string'
                ? { order: 1, display: 'inline-flex', alignItems: 'center', minWidth: 0, maxWidth: '100%', overflow: 'hidden', paddingInline: 2,
                  color: 'var(--dsw-alias-label-tertiary)', fontSize: 'var(--dsh-content-font-size-secondary, 13px)',
                  lineHeight: 'calc(24px + var(--dsh-content-font-delta, 0px))', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
                : { alignSelf: 'flex-end', maxWidth: '100%', overflow: 'hidden', paddingInline: 2,
                  color: 'var(--dsw-alias-label-tertiary)', fontSize: 'var(--dsh-content-font-size-secondary, 13px)',
                  lineHeight: 'calc(18px + var(--dsh-content-font-delta-secondary, 0px))', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
            }, name))
        }
        // Expose the host's approved skills through DSH's own slash-trigger registry. The guest's
        // local skill source stays registered too, so its own public and .dsh skills remain usable.
        const loadSkillCatalog = entry => {
          if (entry.skillCatalog === null) {
            entry.skillCatalog = callControl('skills', { shareId: entry.shareId }).then(result => {
              const rows = Array.isArray(result?.skills) ? result.skills : []
              entry.skillNames = rows.map(row => row?.name).filter(name => typeof name === 'string')
              for (const listener of [...entry.skillListeners]) {
                try { listener() } catch { /* a closed composer may already have gone away */ }
              }
              return rows
            }).catch(error => {
              entry.skillCatalog = null
              logDebug('skills:unavailable', messageOf(error))
              return []
            })
          }
          return entry.skillCatalog
        }
        const skillSource = {
          trigger: '/', name: 'shared-workspace-skills', order: 2,
          async candidates(session, { query = '', signal } = {}) {
            const entry = active
            if (!entry || entry.id !== session?.sessionId || !entry.writable || !entry.capabilities?.has('shared-skills')) return []
            const rows = await loadSkillCatalog(entry)
            if (signal?.aborted) return []
            const words = String(query).toLocaleLowerCase().split(/\s+/u).filter(Boolean)
            return rows.filter(row => {
              if (!row || typeof row.name !== 'string' || typeof row.description !== 'string') return false
              const haystack = `${row.name} ${row.description} ${row.whenToUse ?? ''}`.toLocaleLowerCase()
              return words.every(word => haystack.includes(word))
            }).sort((a, b) => Number(b.name.startsWith(words[0] ?? '\u0000')) - Number(a.name.startsWith(words[0] ?? '\u0000'))
              || a.name.localeCompare(b.name)).slice(0, 30).map(row => ({ name: row.name, description: row.description }))
          },
          warm(session) {
            const entry = active
            if (entry && entry.id === session?.sessionId && entry.writable && entry.capabilities?.has('shared-skills')) {
              void loadSkillCatalog(entry)
            }
          },
          lexicon(session) {
            return active && active.id === session?.sessionId ? active.skillNames : []
          },
          subscribeLexicon(session, listener) {
            const entry = active
            if (!entry || entry.id !== session?.sessionId) return () => {}
            entry.skillListeners.add(listener)
            return () => entry.skillListeners.delete(listener)
          },
          onPick({ candidate }) {
            return { text: `/${candidate.name} ` }
          },
        }
        const inputTriggers = typeof ctx.get === 'function' ? ctx.get('inputTriggers') : undefined
        ctx.effect(() => installInteractionMotion(), 'shared-workspaces: interaction motion')
        if (typeof inputTriggers?.registerSource === 'function') {
          ctx.effect(() => inputTriggers.registerSource(skillSource), 'shared-workspaces: host skill picker')
        }
        ctx.effect(() => rooms.subscribeState(() => applyReadMarks(rooms.getState().readMarks ?? [])), 'shared-workspaces: read watermarks')
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, props => h(MainPanel, { ...props, openNavigation, createConversation,
          nativeCapable: () => typeof ctx.get('sessions')?.registerExternalSession === 'function' })))
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: `${PANEL_ID}:management-drawer`,
          locale: NS,
        }, () => h(ManagementDrawerHost, { t })))
        ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: `${PANEL_ID}#${PANEL_ID}`,
          locale: NS,
        }, props => h(InvitationSettingsView, { t, view: props.view, form: props.form })))
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: `${PANEL_ID}:settings`,
          order: 30,
          label: () => t('settingsTitle'),
          locale: NS,
        }, () => h(InvitationSettingsPage, { t, form: settingsForm })))
        ctx.slots.inject('conversation.session.header.corner', () => ctx.slots.register({
          name: 'conversation.session.header.corner',
          locale: NS,
        }, headerAction))
        ctx.slots.inject('conversation.chat.user-actions', () => ctx.slots.register({
          name: 'conversation.chat.user-actions',
          id: `${PANEL_ID}:message-author`,
          order: 15,
          locale: NS,
        }, props => h(SharedMessageAuthor, { ...props, messageId: props.messageId ?? props.owner?.messageId ?? null })))
        ctx.slots.inject('conversation.chat.user.before', () => ctx.slots.register({
          name: 'conversation.chat.user.before',
          locale: NS,
          select: owner => owner?.source?.kind === 'user' && typeof owner.source.rpcId === 'string' ? owner.source.rpcId : null,
        }, props => h(SharedMessageAuthor, { ...props, rpcId: props.matched ?? props.owner?.source?.rpcId ?? null })))
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action', id: `${PANEL_ID}:tree`, locale: NS,
        }, props => h(SharedSidebar, { ...props, openNavigation, createConversation, onSetup: handleSidebarSetup })))
        ctx.slots.inject('sidebar.session.row.leading', () => ctx.slots.register({
          name: 'sidebar.session.row.leading',
          id: `${PANEL_ID}:owner-shared`,
          order: 300,
          locale: NS,
        }, props => h(SharedRowBadge, { ...props, t })))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: -10,
          label: () => t('navLabel'),
          locale: NS,
        }, SidebarIcon))
        if (ImageLightbox && typeof React.useCallback === 'function') {
          for (const name of SHARED_IMAGE_SLOTS) ctx.slots.inject(name, () => ctx.slots.register({
            name, priority: 50, locale: NS,
          }, props => h(DeferredSharedImages, {
            ...props, t, shared: Boolean(active && props.sessionId && active.id === props.sessionId),
          })))
        }
      },
    }
  },
})

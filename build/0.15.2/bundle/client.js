window.__ModuleLoader__.load({
  id: 'dsh-shared-workspaces',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { Button: NativeButton, Input, Modal, Switch: NativeSwitch } = require('@deepseek-ai/dsh-client-ui-primitives')
    const { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } = React

    const NS = 'sharedWorkspaces'
    const PANEL_ID = 'dsh-shared-workspaces'
    // Rendered in the panel header so a stale client bundle (changes land only after a full DSH
    // restart) is obvious at a glance instead of looking like a broken feature.
    const PLUGIN_VERSION = '0.15.2'
    const API_PATH = '/api/shared-workspaces/control'
    const API_MARKER = 'X-DSH-Shared-Workspaces'

    // Dynamic Client modules cannot import their bundle's JSON locale assets.
    // Keep the two UI dictionaries registered with the native locale service;
    // locale/en.json and locale/zh.json provide the bundle metadata.
    const en = {
      manageNetwork: 'Network', manageDiagnostics: 'Diagnostics', manageActivity: 'Activity',
      manageCheckIdle: 'Read-only check of the host', manageCheckRun: 'Run check', manageCheckLoading: 'Checking…', doctorCheckUpdated: 'Last checked at {time}',
      manageLogOpen: 'View log', manageLogRefresh: 'Refresh', manageLogCopy: 'Copy logs', manageLogCopied: 'Copied',
      manageLogEmpty: 'No log lines yet.', manageCopyFailed: 'Clipboard is unavailable in this browser',
      managePatchReady: 'Ready', managePatchMissing: 'Needs installation', managePatchUnsupported: 'Needs attention',
      managePatchChecking: 'Checking…', manageDetails: 'Details', manageDebugHint: 'Save diagnostic events on the host',
      manageClose: 'Close details', managePauseWarning: 'Pausing temporarily disconnects rooms.', manageWorking: 'Working…',
      newConversation: 'New conversation', newConversationTitle: 'New conversation', allowChat: 'Chat in host conversations', allowReasoning: 'Show thinking process', sharedWorkspaceBadge: 'Shared by you', hostNameField: 'Host name', hostNamePlaceholder: 'e.g. Study desktop', hostNameShown: '{name} (host)', hostNameFallback: 'Host', ipv6MoreShow: 'Enter address', ipv6MoreHide: 'Fewer options', tailscaleReady: 'Once both machines share the network, start the listener.', debugMode: 'Debug mode (writes logs silently)', doctorTitle: 'Environment check', doctorHint: 'Read-only: plugin version, DSH version, core patch state, listener and log.', doctorRun: 'Check now', doctorPlugin: 'Plugin', doctorDsh: 'DSH', doctorPatch: 'Core patch', doctorPatchComplete: '{installed}/{total} files match', doctorPatchPartial: '{installed}/{total} files match - reinstall', doctorListener: 'Listener', doctorListenerOff: 'Stopped', doctorRooms: 'Rooms / joined', doctorLog: 'Log', doctorLogMissing: 'No log yet', logView: 'View recent log', sectionExpand: 'Expand {title}', sectionCollapse: 'Collapse {title}', logEmpty: 'No log lines yet.', logWriteFailed: 'The host could not write its log: {error}', logFallback: 'Writing to a fallback path because the home directory is not writable.', logHint: 'Debug lines live on the computer running DSH. Read them here when the browser cannot open that file.', corePatchTitle: 'Core patch', corePatchHint: 'A shared conversation needs external Session support in DSH itself. The patch ships inside this package: install it on this machine, then restart DSH.', corePatchInstall: 'Install core patch', corePatchDone: 'Installed {count} files. Restart DSH to finish.', corePatchAlreadyCurrent: 'This machine was already up to date. Nothing was written.', corePatchDoneWeb: 'Installed {count} files. Restart the process running DSH to finish.', remoteBrowserNotice: 'Managing from a remote browser: this session is authenticated as the owner, but it is not running on the host machine.', copyManual: 'Copying is blocked by this browser (plain http). The invitation is selected - press Ctrl+C.', corePatchCheck: 'Check again', corePatchInstalled: 'Installed on this machine ({installed}/{total}). Nothing to install in this state.', corePatchMissing: 'Not installed yet ({installed}/{total}).', corePatchUnsupported: 'Cannot install here: {reason}', corePatchPath: 'DSH directory: {path}', corePatchPathSource: 'from environment variable {name}', corePatchRootField: 'DSH install directory (optional)', corePatchRootHint: 'Leave empty to detect automatically. Fill it when DSH lives somewhere unusual, for example E:\\deepseek\\DSH Desktop\\resources\\app\\dsh.', corePatchReasonNotRoot: 'That folder is not a DSH install directory', corePatchTried: 'Searched: {paths}', corePatchReasonRootMissing: 'DSH install directory not found', corePatchReasonPacked: 'The running DSH is packed into app.asar; the resources/app folder on disk is only a copy, so writing there changes nothing', corePatchReasonVersion: 'Unsupported DSH build: the patch targets the official 0.2.2-rc.5 only', corePatchNative: 'This DSH build already ships the external Session API, so no patch is needed. Modified builds are not supported.', corePatchVersionDetail: 'Found DSH {dsh}, the patch is built for {patch}.', corePatchReasonPayload: 'This package carries no patch payload', debugPathHint: 'Logs go to $DSH_HOME/shared-workspaces-debug.log - on Windows usually C:\\Users\\<you>\\.dsh\\shared-workspaces-debug.log', nativeRequired: 'Update DSH to open this shared conversation in its native chat.', conversationUnavailable: 'This conversation cannot be opened. It may have been removed, or this device lost access.', corePatchRequired: 'This DSH build has no external Session API, so shared conversations cannot open here. Install the core patch for this DSH version on this device, then restart DSH. Browsing files still works.',
      navLabel: 'Shared workspaces', title: 'Shared workspaces', subtitle: 'Work on a host-owned workspace through an approved connection.',
      createRoom: 'Create room', joinRoom: 'Join room', quickCreate: 'Create', quickJoin: 'Join', roomList: 'Rooms', advancedPort: 'Advanced options', myHosted: 'Rooms I host', myJoined: 'Rooms I joined', activeRoom: 'Sharing', startOnCreate: 'Creating a room starts the listener. Manage it under Manage.', pendingCount: '{count} pending',
      manageTab: 'Manage', joinTab: 'Join', listener: 'Connection listener', listenerOnline: 'Listening', listenerOffline: 'Stopped',
      listenerAddress: 'Address', port: 'Port (optional)', startListener: 'Start listener', stopListener: 'Pause listener',
      connectionMode: 'Connection method', modeTailscale: 'NAT traversal', modeOverlay: 'Virtual networking', modeCustomServer: 'Custom server', modeUnavailable: 'Not available yet', modeIpv6: 'IPv6 direct', ipv6Instructions: 'Both computers need a public IPv6 address, and the firewall here must allow the chosen port.', ipv6Field: 'This computer\'s public IPv6', ipv6None: 'This computer has no public IPv6 address, so this method cannot be used.', ipv6InviteHint: 'The code works for 10 minutes and only once.', ipv6Placeholder: 'Choose an address', ipv6Temporary: ' (temporary, changes)', ipv6TemporaryHint: 'This is a temporary privacy address: it changes on reboot or after a day, and the invitation has to be sent again. The unmarked address on the same adapter is stable.', ipv6Found: 'IPv6 on this computer: {list}', ipv6Manual: 'Or type a public IPv6 address by hand', ipv6ReasonLinkLocal: 'link-local, cannot cross a network', ipv6ReasonLoopback: 'loopback', ipv6ReasonUniqueLocal: 'private', ipv6ReasonIpv4Mapped: 'IPv4-mapped', ipv6ReasonOther: 'not globally routable', ipv6ReasonInternal: 'internal interface', ipv6Check: 'Check that the router has IPv6 enabled and that this network hands out a public address.', selectIpv6Address: 'Choose this computer\'s public IPv6 address first.',
      tailscaleInstructions: 'Connect both computers to the same Tailscale network.', overlayInstructions: 'Both computers must join the same virtual network first, using virtual networking software.', interfaceField: 'Local virtual IPv4', chooseInterface: 'Choose a local virtual IPv4', refreshInterfaces: 'Refresh interfaces', interfacesUnavailable: 'No supported virtual IPv4 interfaces found. Join the same overlay network on both computers first.', selectOverlayAddress: 'Select your virtual IPv4 address first.',
      workspaceToShare: 'Workspace', chooseWorkspace: 'Choose a workspace', shareWorkspace: 'Share workspace', noWorkspaces: 'No workspaces are available.',
      hostedTitle: 'Shared workspaces', hostedEmpty: 'No workspaces are being shared.', invite: 'Invitation', copyInvite: 'Copy invitation', inviteCopied: 'Invitation copied.', copyFailed: 'Could not copy the invitation.',
      pauseSharing: 'Pause sharing', restoreSharing: 'Restore sharing', statusPaused: 'Paused',
      sharedPaused: 'Sharing is paused. Saved device pairings are retained.', sharedRestored: 'Sharing restored. Paired devices reconnect with read-only access; automatic approval is off.',
      pauseRoomAction: 'Pause room',
      deleteRoom: 'Delete room', confirmDeleteRoom: 'Delete this room and its saved device pairings? Workspace files and conversations are kept.',
      savedInterface: 'Use saved IPv4 ({address})', savedPort: 'Saved port: {port}', endpointHost: 'Host IPv4 address', updateEndpoint: 'Update address and reconnect',
      waitingForHost: 'Waiting for the host to restore sharing. The device pairing is still saved.',
      endpointUpdated: 'Connection settings updated. Reconnecting…', invalidEndpointAddress: 'Enter a valid host IPv4 address.',
      hostIdentityMismatch: 'The host identity does not match this pairing. Check the address. If the host identity changed, pair again using a new invitation.',
      cancel: 'Cancel',
      requestsTitle: 'Pairing requests', requestsEmpty: 'No pairing requests.', requestFrom: 'Request from {label}', approve: 'Approve', reject: 'Reject',
      devicesTitle: 'Paired devices', devicesEmpty: 'No paired devices.', deviceAt: '{label} · {address}', writeAccess: 'Allow file changes', readOnly: 'Read only', writable: 'Can edit files', revoke: 'Revoke access',
      autoApproval: 'Automatic approval', autoApprovalOn: 'Automatic approval on', confirmAutoApproval: 'Enable automatic approval?',
      trustCollaborator: 'I trust this collaborator', autoApprovalExplain: 'New AI prompts from {label} will go straight to AI in this room. Pending prompts still need your approval. Model tools stay disabled.',
      autoApprovalEnabled: 'Automatic approval enabled.', autoApprovalDisabled: 'Automatic approval disabled.', promptsTitle: 'Prompts awaiting approval', promptsEmpty: 'No prompts are waiting for approval.', promptFrom: 'From {label}', promptText: 'Prompt', approvePrompt: 'Approve prompt', rejectPrompt: 'Reject prompt',
      aiApprovalWarning: 'Prompts require host approval unless automatic approval is enabled for your device. Model tools stay disabled in shared conversations.',
      joinHeading: 'Join a shared workspace', inviteField: 'Invitation', invitePlaceholder: 'Paste the invitation from the host', labelField: 'Your display name', labelPlaceholder: 'Name shown to the host', join: 'Request to join', joinedTitle: 'Your shared workspaces', joinedEmpty: 'You have not joined a workspace.',
      statusPending: 'Pending approval', statusApproved: 'Connected', statusRejected: 'Rejected', statusRevoked: 'Access revoked', statusOffline: 'Host offline', statusUnknown: 'Unknown status',
      pairingError: 'Connection error: {error}', leave: 'Leave workspace', openFiles: 'Browse files', openConversations: 'Discussions', filesHeading: 'Workspace files', rootFolder: 'Workspace root', folderPath: 'Folder path', fileNameColumn: 'Name', fileSizeColumn: 'Size', fileModifiedColumn: 'Modified', formatLocale: 'en', emptyFolder: 'This folder is empty.', directoryLoadFailed: 'Could not load this folder.', skippedEntries: 'Skipped {count} entries that cannot be shown: links, denied or non-regular files.', newFile: 'New file', newFileName: 'File name', newFilePlaceholder: 'example.txt', fileCreated: 'File created.', invalidFileName: 'Enter a file name without path separators.',
      invalidPortRange: 'Port must be between 1024 and 65535.',
      conversationsEmpty: 'No discussions yet.', fileHeading: 'File', fileText: 'File contents', saveFile: 'Save file', fileSaved: 'File saved.', closeDetail: 'Back to shared workspaces',
      loading: 'Loading…', reload: 'Refresh', actionFailed: 'Action failed: {error}', noListenerForShare: 'Start the listener before sharing a workspace.',
      shareReady: 'Workspace shared. Send the invitation to the collaborator.', noInvite: 'Paste an invitation first.', noLabel: 'Enter a display name first.', noWorkspace: 'Choose a workspace first.',
      roleOwner: 'Host', room: 'Room', enterRoom: 'Open room', chooseRoom: 'Choose a shared workspace to open its room.', noRooms: 'No shared workspaces yet.', roomUnavailable: 'This room is no longer available.',
      workspaceMore: 'More actions for {title}', viewFolder: 'View folder', memberOnline: 'Online', memberOffline: 'Offline', memberBackground: 'Background tab', roomPermissions: 'Your room permissions',
      allowNewConversation: 'Allow new discussions', allowChangeModel: 'Allow model changes', enabled: 'Allowed', notEnabled: 'Not allowed',
      historyShareNotice: 'Creating a room shares the existing discussions as read-only text. Later messages in the original discussions are not shared.',
      backToConversations: 'All discussions',
      historySnapshot: 'Read-only history', backToLocal: 'Return to previous chat',
    }
    const zh = {
      manageNetwork: '网络', manageDiagnostics: '诊断', manageActivity: '运行记录',
      manageCheckIdle: '只读检查主机运行环境', manageCheckRun: '运行自检', manageCheckLoading: '检查中…', doctorCheckUpdated: '上次检查：{time}',
      manageLogOpen: '查看日志', manageLogRefresh: '刷新日志', manageLogCopy: '复制日志', manageLogCopied: '已复制',
      manageLogEmpty: '还没有日志内容。', manageCopyFailed: '当前浏览器无法复制',
      managePatchReady: '已就绪', managePatchMissing: '需要安装', managePatchUnsupported: '需要查看原因',
      managePatchChecking: '正在检测', manageDetails: '详情', manageDebugHint: '在主机保存排查信息',
      manageClose: '关闭详情', managePauseWarning: '暂停后，房间会暂时断开。', manageWorking: '处理中…',
      newConversation: '新建对话', newConversationTitle: '新对话', allowChat: '可以在主机对话', allowReasoning: '允许查看思考过程', sharedWorkspaceBadge: '你共享的工作区', hostNameField: '主机名称', hostNamePlaceholder: '例如：书房的台式机', hostNameShown: '{name}（主机）', hostNameFallback: '主机', ipv6MoreShow: '手动填地址', ipv6MoreHide: '收起更多', tailscaleReady: '两台电脑在同一网络后，点「启动监听」即可。', debugMode: '调试模式（后台静默记录日志）', doctorTitle: '环境自检', doctorHint: '只读检查：插件版本、DSH 版本、核心补丁状态、监听与日志。', doctorRun: '立即检查', doctorPlugin: '插件', doctorDsh: 'DSH', doctorPatch: '核心补丁', doctorPatchComplete: '{installed}/{total} 个文件匹配', doctorPatchPartial: '{installed}/{total} 个文件匹配，建议重装', doctorListener: '监听', doctorListenerOff: '已停止', doctorRooms: '房间 / 已加入', doctorLog: '日志', doctorLogMissing: '还没有日志', logView: '查看最近日志', sectionExpand: '展开「{title}」', sectionCollapse: '收起「{title}」', logEmpty: '还没有日志内容。', logWriteFailed: '宿主写日志失败：{error}', logFallback: 'home 目录不可写，已改写到备用路径。', logHint: '日志在运行 DSH 的那台电脑上；浏览器打不开那个文件时，可以在这里直接看。', corePatchTitle: '核心补丁', corePatchHint: '共享对话依赖 DSH 自身的外部会话接口。补丁已随这个插件一起分发：在这台机器上装完后重启 DSH 即可。', corePatchInstall: '安装核心补丁', corePatchDone: '已安装 {count} 个文件，重启 DSH 后生效。', corePatchAlreadyCurrent: '本机本来就是最新，这次没有写入任何文件。', corePatchDoneWeb: '已安装 {count} 个文件，重启运行 DSH 的那个进程后生效。', remoteBrowserNotice: '正在用远程浏览器管理：这次会话已确认是房主身份，但不是在本机打开的。', copyManual: '这个浏览器（http）不允许自动复制，邀请码已帮你选中，按 Ctrl+C 即可。', corePatchCheck: '重新检测', corePatchInstalled: '本机已安装（{installed}/{total}），无需再装。', corePatchMissing: '尚未安装（{installed}/{total}）。', corePatchUnsupported: '这台机器装不了：{reason}', corePatchPath: 'DSH 目录：{path}', corePatchPathSource: '来自环境变量 {name}', corePatchRootField: 'DSH 安装目录（可选）', corePatchRootHint: '留空就自动查找；装在非常规位置时填这里，例如 E:\\deepseek\\DSH Desktop\\resources\\app\\dsh。', corePatchReasonNotRoot: '这个目录不是 DSH 安装目录', corePatchTried: '已查找：{paths}', corePatchReasonRootMissing: '没找到 DSH 安装目录', corePatchReasonPacked: '运行中的 DSH 打包在 app.asar 里；磁盘上那份 resources/app 只是副本，写进去不生效', corePatchReasonVersion: '只支持官方版 DSH 0.2.2-rc.5，这台不是', corePatchNative: '这台 DSH 已自带所需接口，不需要装补丁（第三方修改版不在支持范围内）。', corePatchVersionDetail: '检测到 DSH {dsh}，补丁针对 {patch}。', corePatchReasonPayload: '这个安装包没有随带补丁', debugPathHint: '日志在 $DSH_HOME/shared-workspaces-debug.log，Windows 下通常是 C:\\Users\\<你的用户名>\\.dsh\\shared-workspaces-debug.log', nativeRequired: '请更新 DSH，才能用原生聊天打开这个共享对话。', conversationUnavailable: '打不开这个对话：它可能已被移除，或这台设备已失去权限。', corePatchRequired: '这台设备的 DSH 没有外部会话接口（需要装对应版本的核心补丁），暂时打不开共享对话；浏览文件和收发消息不受影响，装好补丁重启 DSH 即可。',
      navLabel: '共享工作区', title: '共享工作区', subtitle: '通过获准的连接协作使用主机持有的工作区。',
      createRoom: '创建房间', joinRoom: '加入房间', quickCreate: '创建', quickJoin: '加入', roomList: '房间列表', advancedPort: '高级选项', myHosted: '我创建的房间', myJoined: '我加入的房间', activeRoom: '共享中', startOnCreate: '创建房间时将启动监听，可在「管理」中暂停。', pendingCount: '{count} 条待处理',
      manageTab: '管理', joinTab: '加入', listener: '连接监听', listenerOnline: '正在监听', listenerOffline: '已停止',
      listenerAddress: '地址', port: '端口（可选）', startListener: '启动监听', stopListener: '暂停监听',
      connectionMode: '连接方式', modeTailscale: '内网穿透', modeOverlay: '虚拟组网', modeCustomServer: '自配置服务器', modeUnavailable: '暂未开放', modeIpv6: 'IPv6 直连', ipv6Instructions: '两台电脑都要有公网 IPv6，并且这台机器的防火墙要放行所选端口。', ipv6Field: '本机公网 IPv6', ipv6None: '这台电脑没有公网 IPv6，这个方式用不了。', ipv6InviteHint: '邀请码 10 分钟内有效，只能用一次。', ipv6Placeholder: '选择一个地址', ipv6Temporary: '（临时，会变）', ipv6TemporaryHint: '这是临时地址：重启或隔天会自动更换，届时邀请需要重新发。同一网卡上没标“临时”的那条更稳定。', ipv6Found: '本机现有 IPv6：{list}', ipv6Manual: '或手动填入公网 IPv6 地址', ipv6ReasonLinkLocal: '链路本地，不能跨网', ipv6ReasonLoopback: '回环', ipv6ReasonUniqueLocal: '私有地址', ipv6ReasonIpv4Mapped: 'IPv4 映射', ipv6ReasonOther: '不可公网路由', ipv6ReasonInternal: '内部接口', ipv6Check: '请确认路由器已开启 IPv6，且当前网络分配的是公网地址。', selectIpv6Address: '请先选择本机公网 IPv6 地址。',
      tailscaleInstructions: '先让两台电脑加入同一个 Tailscale 网络。', overlayInstructions: '两台电脑必须先加入同一个虚拟网络（使用虚拟组网软件）。', interfaceField: '本机虚拟 IPv4 地址', chooseInterface: '选择本机虚拟 IPv4 地址', refreshInterfaces: '刷新网卡', interfacesUnavailable: '没有找到支持的虚拟 IPv4 网卡。请先让两台电脑加入同一个虚拟网络。', selectOverlayAddress: '请先选择本机虚拟 IPv4 地址。',
      workspaceToShare: '工作区', chooseWorkspace: '选择工作区', shareWorkspace: '共享工作区', noWorkspaces: '没有可用的工作区。',
      hostedTitle: '已共享工作区', hostedEmpty: '当前没有共享的工作区。', invite: '邀请信息', copyInvite: '复制邀请', inviteCopied: '邀请信息已复制。', copyFailed: '无法复制邀请信息。',
      pauseSharing: '暂停共享', restoreSharing: '恢复共享', statusPaused: '已暂停',
      sharedPaused: '共享已暂停，已保存的设备配对仍保留。', sharedRestored: '共享已恢复。已配对设备以只读权限重连，自动审批已关闭。',
      pauseRoomAction: '暂停房间',
      deleteRoom: '删除房间', confirmDeleteRoom: '删除此房间和已保存的设备配对？工作区文件及对话会保留。',
      savedInterface: '使用已保存的 IPv4（{address}）', savedPort: '上次使用的端口：{port}', endpointHost: '主机 IPv4 地址', updateEndpoint: '更新地址并重连',
      waitingForHost: '等待主机恢复共享。设备配对仍保留。',
      endpointUpdated: '已更新连接设置，正在重新连接…', invalidEndpointAddress: '请输入有效的主机 IPv4 地址。',
      hostIdentityMismatch: '主机身份与此配对不符。请核对地址；若主机身份确实变更，请使用新邀请重新配对。',
      cancel: '取消',
      requestsTitle: '配对请求', requestsEmpty: '没有配对请求。', requestFrom: '来自 {label} 的请求', approve: '批准', reject: '拒绝',
      devicesTitle: '已配对设备', devicesEmpty: '没有已配对设备。', deviceAt: '{label} · {address}', writeAccess: '允许修改文件', readOnly: '只读', writable: '可修改文件', revoke: '撤销访问',
      autoApproval: '自动审批', autoApprovalOn: '自动审批已开启', confirmAutoApproval: '开启自动审批？',
      trustCollaborator: '我信任此协作者', autoApprovalExplain: '开启后，设备「{label}」在本房间新提交的 AI 提示词会直接发送给 AI。已有待审批请求仍需手动批准，模型工具仍禁用。',
      autoApprovalEnabled: '自动审批已开启。', autoApprovalDisabled: '自动审批已关闭。', promptsTitle: '待批准的提示词', promptsEmpty: '没有待批准的提示词。', promptFrom: '来自 {label}', promptText: '提示词', approvePrompt: '批准提示词', rejectPrompt: '拒绝提示词',
      aiApprovalWarning: '提示词默认由主机审批。主机为此设备开启自动审批后，新提示词会直接发送给 AI。共享对话中的模型工具始终禁用。',
      joinHeading: '加入共享工作区', inviteField: '邀请信息', invitePlaceholder: '粘贴主机提供的邀请信息', labelField: '你的显示名称', labelPlaceholder: '显示给主机的名称', join: '申请加入', joinedTitle: '已加入的共享工作区', joinedEmpty: '你还没有加入工作区。',
      statusPending: '等待批准', statusApproved: '已连接', statusRejected: '已拒绝', statusRevoked: '访问已撤销', statusOffline: '主机离线', statusUnknown: '未知状态',
      pairingError: '连接错误：{error}', leave: '离开工作区', openFiles: '浏览文件', openConversations: '对话', filesHeading: '工作区文件', rootFolder: '工作区根目录', folderPath: '目录路径', fileNameColumn: '名称', fileSizeColumn: '大小', fileModifiedColumn: '修改时间', formatLocale: 'zh-CN', emptyFolder: '此文件夹为空。', directoryLoadFailed: '无法读取此文件夹。', skippedEntries: '已跳过 {count} 个条目（链接、无权限或非普通文件，不会列出）。', newFile: '新建文件', newFileName: '文件名', newFilePlaceholder: '例如：说明.txt', fileCreated: '文件已创建。', invalidFileName: '请输入不带路径分隔符的文件名。',
      invalidPortRange: '端口必须介于 1024 和 65535 之间。',
      conversationsEmpty: '还没有对话。', fileHeading: '文件', fileText: '文件内容', saveFile: '保存文件', fileSaved: '文件已保存。', closeDetail: '返回共享工作区',
      loading: '加载中…', reload: '刷新', actionFailed: '操作失败：{error}', noListenerForShare: '请先启动监听，再共享工作区。',
      shareReady: '工作区已共享，可以把邀请信息发给协作者。', noInvite: '请先粘贴邀请信息。', noLabel: '请填写显示名称。', noWorkspace: '请先选择工作区。',
      roleOwner: '主机', room: '房间', enterRoom: '进入房间', chooseRoom: '选择一个共享工作区，进入对应房间。', noRooms: '暂无共享工作区。', roomUnavailable: '这个房间已不可用。',
      workspaceMore: '{title}的更多操作', viewFolder: '查看文件夹', memberOnline: '在线', memberOffline: '离线', memberBackground: '标签页在后台', roomPermissions: '我的房间权限',
      allowNewConversation: '允许新建对话', allowChangeModel: '允许改模型', enabled: '已允许', notEnabled: '未允许',
      historyShareNotice: '创建房间会共享此工作区已有对话的只读正文，原对话以后新增的消息不会自动共享。',
      backToConversations: '返回对话列表',
      historySnapshot: '只读历史', backToLocal: '返回之前的本地对话',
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
      createFields: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 16 },
      dialogBody: { display: 'grid', gap: 14, gridTemplateColumns: 'minmax(0, 1fr)', overflowY: 'auto', maxHeight: 'max(96px, calc(100dvh - 244px))', overflowWrap: 'anywhere', padding: 2 },
      section: { display: 'flex', flexDirection: 'column', gap: 12 },
      sectionHeading: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: 0, fontSize: 15, lineHeight: '22px', fontWeight: 500 },
      card: { display: 'flex', flexDirection: 'column', gap: 12, padding: 16, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 12, background: 'var(--dsw-alias-bg-layer-1)' },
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
      message: { padding: 12, borderRadius: 9, background: 'var(--dsw-alias-bg-layer-2)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 13, lineHeight: 1.6 },
      code: { overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 12 },
    }

    function callControl(action, fields, signal) {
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

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    const permissionLabels = { edit: 'writeAccess', newConversation: 'allowNewConversation', chat: 'allowChat', changeModel: 'allowChangeModel', reasoning: 'allowReasoning' }
    const ownerPermissions = { edit: true, newConversation: true, chat: true, changeModel: true, reasoning: true }
    const roomPermissions = permissions => Object.fromEntries(Object.keys(permissionLabels).map(key => [key, permissions?.[key] === true]))
    const list = value => Array.isArray(value) ? value : []
    // The room answers with the owner's real routes; anything else is an empty menu.
    const modelSnapshot = value => ({ groups: list(value?.groups), current: value?.current ?? null })
    const noopSubscribe = () => () => {}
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
      const stateListeners = new Set(), navigationListeners = new Set(), indexListeners = new Set()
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
        getState: () => snapshot, subscribeState, refresh, setLive,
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
        upsertHosted({ invite: _invite, ...share }) {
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
          navigationListeners.clear()
          indexListeners.clear()
        },
      }
    }
    const rooms = roomStore()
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

    function Button({ children, onClick, disabled, pressed, tone = 'secondary', small, type = 'button', title }) {
      const variant = pressed || tone === 'primary' ? 'primary' : tone === 'quiet' || tone === 'plain' || pressed === false ? 'ghost' : 'outline'
      return h(NativeButton, { type, title, disabled, onClick, 'aria-pressed': pressed,
        variant, size: small ? 'sm' : 'md', style: tone === 'danger' && !disabled ? { color: 'var(--dsw-alias-state-error-primary)' } : undefined,
      }, children)
    }

    function Field({ label, value, onChange, placeholder, type = 'text', min, max, style }) {
      return h('label', { style: { ...styles.label, ...style } },
        h('span', null, label),
        h(Input, { type, value: value ?? '', placeholder, min, max, onChange: event => onChange(event.target.value) }),
      )
    }

    function TextArea({ label, value, onChange, placeholder, rows = 5, readOnly = false, style }) {
      return h('label', { style: { ...styles.label, ...style } },
        h('span', null, label),
        h('textarea', { value: value ?? '', placeholder, rows, readOnly, onChange: event => onChange?.(event.target.value), style: { ...styles.textarea, ...(readOnly ? { opacity: 0.88 } : null) } }),
      )
    }

    function SelectField({ label, value, options, onChange, placeholder, disabled }) {
      return h('label', { style: styles.label },
        h('span', null, label),
        h('select', { value: value ?? '', disabled, onChange: event => onChange(event.target.value), style: { ...styles.input, cursor: disabled ? 'not-allowed' : 'pointer' } },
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
    const sidebar = {
      wrap: { boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 auto', minWidth: 0, padding: '4px 8px 6px' },
      head: { display: 'flex', alignItems: 'center', gap: 4 },
      headToggle: { ...compactRow, flex: '1 1 auto', minWidth: 0, minHeight: 30, padding: '4px 6px', gap: 6, fontWeight: 500 },
      action: { ...compactRow, flex: 'none', minHeight: 26, height: 26, padding: '0 7px', gap: 3, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 6, color: 'var(--dsw-alias-label-secondary)', fontSize: 11 },
      actionPrimary: { ...compactRow, flex: 'none', minHeight: 26, height: 26, padding: '0 7px', gap: 3, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 6, background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)', fontSize: 11 },
      count: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', minWidth: 18, height: 17, padding: '0 5px', borderRadius: 999, background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-tertiary)', fontSize: 10, fontWeight: 400, fontVariantNumeric: 'tabular-nums' },
      groups: { display: 'flex', flexDirection: 'column', gap: 2, margin: 0, padding: 0, maxHeight: 'min(240px, 34vh)', overflowY: 'auto', overscrollBehavior: 'contain', listStyle: 'none' },
      groupLabel: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, padding: '5px 7px 2px', color: 'var(--dsw-alias-label-tertiary)', fontSize: 10.5, lineHeight: '14px', listStyle: 'none' },
      roomRow: { display: 'flex', alignItems: 'center', minWidth: 0, borderRadius: 7, padding: '1px 2px' },
      roomButton: { ...compactRow, flex: '1 1 auto', minWidth: 0, minHeight: 29, padding: '3px 5px', gap: 5, fontSize: 12 },
      status: { display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, fontSize: 10.5, lineHeight: '14px', whiteSpace: 'nowrap' },
      dot: { width: 6, height: 6, borderRadius: '50%', background: 'currentColor', flex: 'none' },
      children: { display: 'flex', flexDirection: 'column', gap: 1, margin: '0 0 3px 21px', padding: '0 0 0 8px', borderLeft: '1px solid var(--dsw-alias-border-l2)', listStyle: 'none' },
      child: { ...compactRow, minHeight: 26, padding: '3px 5px', gap: 6, borderRadius: 5, fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' },
      empty: { padding: '6px 7px 8px', color: 'var(--dsw-alias-label-tertiary)', fontSize: 11.5, lineHeight: 1.5, listStyle: 'none' },
      emptyActions: { display: 'flex', gap: 5, marginTop: 5 },
      menu: { display: 'flex', flexDirection: 'column', gap: 1, margin: '0 2px 4px 22px', padding: 4, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, background: 'var(--dsw-alias-bg-layer-1)' },
      menuItem: { ...compactRow, minHeight: 27, padding: '3px 6px', borderRadius: 5, fontSize: 11.5, whiteSpace: 'nowrap' },
    }

    function WorkspaceActions({ title, t, disabled, onFolder, onRoom, pauseLabel, onPause, onDelete, children }) {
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
          style: { ...compactRow, width: 25, minHeight: 27, flex: 'none', justifyContent: 'center', color: 'var(--dsw-alias-label-tertiary)' },
          onKeyDown: event => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true) } },
          onClick: () => setOpen(value => !value) }, '⋯')),
      open && !disabled ? h('div', { role: 'menu', 'aria-label': label, style: sidebar.menu },
      h('button', { ref: action, type: 'button', role: 'menuitem', style: sidebar.menuItem, onClick: () => { close(); onRoom() } },
        h(Icon, { kind: 'people', size: 14 }), t('enterRoom')),
      h('button', { type: 'button', role: 'menuitem', style: sidebar.menuItem, onClick: () => { close(); onFolder() } },
        h(Icon, { kind: 'folder', size: 14 }), t('viewFolder')),
      onPause ? h('button', { type: 'button', role: 'menuitem', style: sidebar.menuItem, onClick: () => { close(); onPause() } },
        h('span', { 'aria-hidden': true }, 'Ⅱ'), pauseLabel) : null,
      onDelete ? h('button', { type: 'button', role: 'menuitem', style: { ...sidebar.menuItem, color: 'var(--dsw-alias-state-error-primary)' }, onClick: () => { close(); onDelete() } },
        h('span', { 'aria-hidden': true }, '×'), t('deleteRoom')) : null) : null)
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
      const hosted = snapshot.hosted.map(share => ({ ...share, role: 'owner', state: share.paused ? 'paused' : 'approved', permissions: ownerPermissions }))
      const joined = snapshot.joined.map(share => ({ ...share, role: 'collaborator', permissions: roomPermissions(share.permissions) }))
      const rows = [...hosted, ...joined]
      const expansionKey = JSON.stringify(rows.filter(room => expanded[room.id] && rooms.canRead(room.id)).map(room => [room.id, room.catalogRevision]))
      useEffect(() => {
        if (!watching) return
        for (const [id] of JSON.parse(expansionKey)) void rooms.loadIndex(id)
      }, [watching, expansionKey])
      const go = (room, view, conversationId) => openNavigation({ shareId: room?.id ?? null, view, conversationId })
      function roomRow(room) {
        const readable = rooms.canRead(room.id)
        const available = room.role === 'owner' || readable
        const canCreate = readable && room.permissions?.newConversation === true
        const shown = readable && !!expanded[room.id]
        const index = rooms.readIndex(indexes, room.id)
        const state = room.paused ? 'paused' : room.state || 'offline'
        const stateText = room.identityMismatch ? t('hostIdentityMismatch')
          : room.error ? t('pairingError', { error: room.error }) : statusLabel(t, state)
        const ownerPaused = room.role === 'owner' && room.paused
        const visibleState = room.identityMismatch || room.error ? t('statusRejected') : stateText
        const togglePause = () => ownerPaused ? go(room, 'room') : onSetup('pause', room.id)
        const badge = room.role === 'owner' ? t(ownerPaused ? 'statusPaused' : 'activeRoom') : visibleState
        return h('div', { key: room.id },
          h('div', { style: sidebar.roomRow },
            h(WorkspaceActions, { title: room.title || room.id, t, disabled: !available,
              onRoom: () => go(room, 'room'), onFolder: () => go(room, 'files'),
              pauseLabel: ownerPaused ? t('restoreSharing') : t('pauseRoomAction'),
              onPause: room.role === 'owner' ? togglePause : undefined,
              onDelete: room.role === 'owner' ? () => onSetup('delete', room.id) : undefined },
              h('button', { type: 'button', style: sidebar.roomButton,
                'aria-expanded': available ? shown : undefined,
                onClick: () => available ? setExpanded(previous => ({ ...previous, [room.id]: !shown })) : go(room, 'room'),
                title: room.title || room.id },
                h('span', { 'aria-hidden': true, style: { color: 'var(--dsw-alias-label-tertiary)', flex: 'none' } }, shown ? '⌄' : '›'),
                h(Icon, { kind: room.role === 'owner' ? 'people' : 'folder', size: 14 }),
                h('span', { style: { ...truncate, flex: '1 1 auto' } }, room.title || room.id),
                h('span', { style: { ...sidebar.status, color: roomStateColor(room) } },
                  h('span', { 'aria-hidden': true, style: sidebar.dot }), badge)))),
          shown ? h('ul', { style: sidebar.children },
            index?.loading ? h('li', { style: styles.subtle, role: 'status' }, t('loading')) : null,
            index?.error ? h('li', null, h('button', { type: 'button', title: index.error, style: sidebar.child, onClick: () => { void rooms.loadIndex(room.id, true) } }, t('reload'))) : null,
            canCreate ? h('li', null, h('button', { type: 'button', style: sidebar.child, onClick: () => { void createConversation(room.id) } }, h('span', { 'aria-hidden': true }, '+'), h('span', { style: truncate }, t('newConversation')))) : null,
            index?.items?.length === 0 ? h('li', { style: { ...styles.subtle, padding: '3px 5px', listStyle: 'none' } }, t('conversationsEmpty')) : null,
            ...list(index?.items).map(item => h('li', { key: item.id }, h('button', { type: 'button',
              'aria-current': nav.shareId === room.id && nav.conversationId === item.id ? 'page' : undefined,
              style: { ...sidebar.child, ...(nav.shareId === room.id && nav.conversationId === item.id ? styles.selectedTab : null) },
              title: item.history ? `${item.title} · ${t('historySnapshot')}` : item.title,
              onClick: () => go(room, 'conversations', item.id) }, h(Icon, { kind: 'file', size: 14 }), h('span', { style: truncate }, item.title || item.id))))) : null)
      }
      const section = (title, items) => h(React.Fragment, null,
        items.length ? h('li', { style: sidebar.groupLabel }, h('span', null, title), h('span', { style: sidebar.count }, String(items.length))) : null,
        ...items.map(roomRow))
      if (!wide) return h('button', { type: 'button', style: { ...compactRow, width: 36, justifyContent: 'center' }, 'aria-label': t('navLabel'), title: t('navLabel'),
        onClick: () => go(rows[0] ?? null, 'room') }, h(SidebarIcon, { size: 16 }))
      return h('section', { 'aria-label': t('navLabel'), style: sidebar.wrap },
        h('div', { style: sidebar.head },
          h('button', { type: 'button', style: sidebar.headToggle, 'aria-expanded': open, onClick: () => setOpen(value => !value) },
            h('span', { 'aria-hidden': true, style: { color: 'var(--dsw-alias-label-tertiary)' } }, open ? '⌄' : '›'),
            h(SidebarIcon, { size: 15 }), h('span', { style: truncate }, t('navLabel')),
            rows.length ? h('span', { style: sidebar.count }, String(rows.length)) : null),
          h('button', { type: 'button', style: sidebar.actionPrimary, title: t('createRoom'), 'aria-label': t('createRoom'), onClick: () => onSetup('create') }, '+', t('quickCreate')),
          h('button', { type: 'button', style: sidebar.action, title: t('joinRoom'), 'aria-label': t('joinRoom'), onClick: () => onSetup('join') }, t('quickJoin'))),
        open ? h('ul', { style: sidebar.groups },
          snapshot.error ? h('li', { style: styles.error, role: 'status' }, snapshot.error) : null,
          !rows.length ? h('li', { style: sidebar.empty }, t('noRooms'),
            h('div', { style: sidebar.emptyActions },
              h('button', { type: 'button', style: sidebar.actionPrimary, onClick: () => onSetup('create') }, '+', t('quickCreate')),
              h('button', { type: 'button', style: sidebar.action, onClick: () => onSetup('join') }, t('joinRoom')))) : null,
          section(t('myHosted'), hosted),
          section(t('myJoined'), joined),
        ) : null)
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
        ref: dialog, 'aria-labelledby': 'dsh-auto-approval-title', 'aria-describedby': 'dsh-auto-approval-text',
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
              h(Button, { small: true, disabled: busy, onClick: () => onOpen(room, 'room') }, t('enterRoom')),
              !owner && (room.identityMismatch || room.error) ? h('div', { style: { ...styles.error, width: '100%' }, role: 'alert' },
                room.identityMismatch ? t('hostIdentityMismatch') : t('pairingError', { error: room.error })) : null,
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
          h(Button, { small: true, pressed: hostMode === 'ipv6', disabled: busy, onClick: () => chooseMode('ipv6') }, t('modeCustomServer')),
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

    function ManagementPanel({ t, snapshot, onStart, onPause }) {
      const patchRoot = useSyncExternalStore(subscribePanelMemory, () => panelMemory.patchRoot)
      const debugEnabled = useSyncExternalStore(subscribeDebug, () => debugOn)
      const [detail, setDetail] = useState(null)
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
          label: t('debugMode'), onChange: next => toggleDebug(next) })),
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
      const close = () => setDetail(null)
      function startWithMode(mode) {
        setBusy(true)
        close()
        Promise.resolve().then(() => onStart(mode)).catch(error => setCheckError(messageOf(error))).finally(() => setBusy(false))
      }
      const footer = detail === 'pause' ? h(React.Fragment, null,
        h(Button, { onClick: close }, t('cancel')),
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
          onClick: () => startWithMode(mode) }, t(mode === 'overlay' ? 'modeOverlay' : mode === 'ipv6' ? 'modeCustomServer' : 'modeTailscale'))))
      return h(React.Fragment, null,
        snapshot.remote ? h('div', { style: styles.warning, role: 'status' }, t('remoteBrowserNotice')) : null,
        h(Section, { title: t('manageNetwork') }, rows[0]),
        h(Section, { title: t('manageDiagnostics') }, rows[1], rows[2]),
        h(Section, { title: t('manageActivity') }, rows[3], rows[4]),
        detail ? h(Modal, { open: true, title, closeLabel: t('manageClose'), onClose: close,
          className: 'dsh-shared-workspaces-manage-modal', footer },
          h('style', null, '.dsh-shared-workspaces-manage-modal[role="dialog"] { width: min(880px, calc(100vw - 32px)); max-width: calc(100vw - 32px); } .dsh-shared-workspaces-manage-modal .dsh-sw-manage-scroll { max-height: min(68vh, 620px); overflow: auto; }'),
          h('div', { className: 'dsh-sw-manage-scroll', style: styles.stack },
            patchError ? h('div', { style: styles.error, role: 'alert' }, patchError) : null,
            patchNotice ? h('div', { style: styles.success, role: 'status' }, patchNotice) : null,
            checkError ? h('div', { style: styles.error, role: 'alert' }, checkError) : null,
            logError ? h('div', { style: styles.error, role: 'alert' }, logError) : null,
            detail === 'listener' && snapshot.listening ? h('div', { style: styles.stack },
              h('div', { style: styles.success }, t('listenerOnline')),
              h('div', { style: styles.manageRow }, t('connectionMode'), snapshot.listening.mode === 'overlay' ? t('modeOverlay') : snapshot.listening.mode === 'ipv6' ? t('modeCustomServer') : t('modeTailscale')),
              h('div', { style: styles.manageRow }, t('listenerAddress'), (snapshot.listening.address || '') + ':' + (snapshot.listening.port || ''))) : null,
            detail === 'start' ? startOptions : null,
            detail === 'pause' ? h('div', { style: styles.warning }, t('managePauseWarning')) : null,
            detail === 'patch' ? h(React.Fragment, null,
              patchLoading ? h('div', { style: styles.subtle, role: 'status' }, t('managePatchChecking')) : null,
              gate.detail ? h('div', { style: styles[gate.tone] ?? styles.subtle, role: 'status' }, gate.detail) : null,
              h(Field, { label: t('corePatchRootField'), value: patchRoot, onChange: changePatchRoot, placeholder: 'E:\\deepseek\\DSH Desktop\\resources\\app' }),
              h('div', { style: styles.subtle }, t('corePatchRootHint')),
              patchStatus?.root ? h('div', { style: styles.subtle }, t('corePatchPath', { path: patchStatus.root })) : null,
              h(Button, { small: true, disabled: patchLoading || patchBusy, onClick: () => { void refreshPatch() } }, t('corePatchCheck'))) : null,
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
      const [tab, setTab] = useState('home')
      const [dialog, setDialog] = useState(null)
      const [sidebarSetup, setSidebarSetup] = useState(getSidebarSetupRequest)
      const [interfaces, setInterfaces] = useState([])
      const [interfaceError, setInterfaceError] = useState('')
      const [scanningInterfaces, setScanningInterfaces] = useState(false)
      const [inviteByShare, setInviteByShare] = useState({})
      const [listenerMode, setListenerMode] = useState('tailscale')
      const [stopConfirm, setStopConfirm] = useState('')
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
      const [fileEntries, setFileEntries] = useState([])
      const [fileSkipped, setFileSkipped] = useState(0)
      const [fileLoadFailed, setFileLoadFailed] = useState(false)
      const [openFile, setOpenFile] = useState(null)
      const fileEditor = useRef(null)
      useLayoutEffect(() => {
        const editor = fileEditor.current
        editor?.focus({ preventScroll: true })
        editor?.scrollIntoView({ block: 'start' })
      }, [openFile?.path])
      const [fileDraft, setFileDraft] = useState('')
      const [newFileName, setNewFileName] = useState('')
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
      // Tell the room we are in the background, so the host shows that instead of "offline".
      // `joined` is a fresh array on every poll, so depending on it directly sent one request per
      // room every three seconds. The signature only changes when the set of rooms really changes.
      const joinedSignature = list(snapshot.joined).filter(entry => entry.state === 'approved').map(entry => entry.id).join(',')
      useEffect(() => {
        for (const shareId of joinedSignature ? joinedSignature.split(',') : []) {
          void callControl('presence', { shareId, visible: pageVisible }).catch(() => {})
        }
      }, [pageVisible, joinedSignature])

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
        setTab('home')
        setAutoApprovalTargetId(null)
        setStopConfirm('')
        setError('')
        setFilePath('')
        setFileEntries([])
        setFileLoadFailed(false)
        setFileDraft('')
        setNewFileName('')
        setOpenFile(null)
        if (readable && shareView === 'files') void loadFiles(nav.shareId, '', { initial: true })
        return () => { viewGeneration.current++ }
      }, [nav.shareId, shareView, readable])

      useEffect(() => {
        if (!sidebarSetup) return
        const request = sidebarSetup
        if (request.kind === 'delete') {
          const share = snapshot.hosted.find(item => item.id === request.shareId)
          if (!share) { consumeSidebarSetupRequest(request.id); return }
          if (nav.shareId !== share.id || nav.view !== 'room') return
          setTab('home')
          setError('')
          setNotice('')
          setStopConfirm(share.id)
          consumeSidebarSetupRequest(request.id)
          return
        }
        if (request.kind === 'create' || request.kind === 'join') {
          if (nav.shareId !== null || nav.view !== 'setup') return
          setTab('home')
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

      async function loadFiles(shareId, path, { preserveFile = false, initial = false } = {}) {
        const generation = viewGeneration.current
        setBusy(true)
        setError('')
        setFileLoadFailed(false)
        try {
          const result = await callControl('listFiles', { shareId, path })
          if (!isCurrentView(generation, shareId)) return
          setFileEntries(list(result?.entries))
          setFileSkipped(Number(result?.skipped?.total) || 0)
          setFilePath(path)
          if (!preserveFile) setOpenFile(null)
          return true
        } catch (loadError) {
          rooms.invalidateIfDenied(shareId, loadError)
          if (!isCurrentView(generation, shareId)) return
          setError(messageOf(loadError))
          if (initial || path === filePath) {
            setFileEntries([])
            setFileSkipped(0)
            setFileLoadFailed(true)
          }
        } finally {
          setBusy(false)
        }
      }

      async function readFile(shareId, path) {
        const generation = viewGeneration.current
        setBusy(true)
        setError('')
        try {
          const result = await callControl('readFile', { shareId, path })
          if (!isCurrentView(generation, shareId)) return
          const file = { path, text: typeof result?.text === 'string' ? result.text : '', revision: result?.revision }
          setOpenFile(file)
          setFileDraft(file.text)
        } catch (readError) {
          rooms.invalidateIfDenied(shareId, readError)
          if (isCurrentView(generation, shareId)) { setOpenFile(null); setFileDraft(''); setError(messageOf(readError)) }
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
        if (!readable || !openFile || !activeShare.permissions.edit) return
        const generation = viewGeneration.current
        const shareId = activeShare.id
        const result = await perform('saveFile', { shareId, path: openFile.path, text: fileDraft, revision: openFile.revision }, result => {
          if (!isCurrentView(generation, shareId)) return
          setOpenFile(previous => previous ? { ...previous, revision: result?.revision ?? previous.revision, text: fileDraft } : previous)
          setNotice(t('fileSaved'))
        })
        if (result && isCurrentView(generation, shareId)) await loadFiles(shareId, filePath, { preserveFile: true })
      }

      async function createFile() {
        if (!readable || !activeShare.permissions.edit) return
        const generation = viewGeneration.current
        const name = newFileName.trim()
        if (!name || name === '.' || name === '..' || /[\\/]/.test(name)) {
          setError(t('invalidFileName'))
          return
        }
        const path = filePath ? `${filePath}/${name}` : name
        const result = await perform('saveFile', { shareId: activeShare.id, path, text: '', revision: null }, () => {
          setNewFileName('')
        })
        if (!result || !isCurrentView(generation, activeShare.id)) return
        if (!(await loadFiles(activeShare.id, filePath)) || !isCurrentView(generation, activeShare.id)) return
        setOpenFile({ path, text: '', revision: result.revision ?? null })
        setFileDraft('')
        setNotice(t('fileCreated'))
      }

      function clearInvite(id) {
        setInviteByShare(previous => {
          if (!previous[id]) return previous
          const next = { ...previous }
          delete next[id]
          return next
        })
      }

      function removeRoom(id) {
        const current = rooms.getNavigation().shareId === id
        clearInvite(id)
        rooms.remove(id)
        if (current) showShare(null, 'setup')
      }

      function renderDeleteRoom(share) {
        return stopConfirm === share.id
          ? h(React.Fragment, null,
              h('span', { style: styles.muted }, t('confirmDeleteRoom')),
              h(Button, { small: true, tone: 'danger', disabled: busy || !!stateError, onClick: () => { setStopConfirm(''); void perform('unshare', { shareId: share.id }, () => removeRoom(share.id)) } }, t('deleteRoom')),
              h(Button, { small: true, disabled: busy, onClick: () => setStopConfirm('') }, t('cancel')))
          : h(Button, { small: true, tone: 'danger', disabled: busy || !!stateError, onClick: () => setStopConfirm(share.id) }, t('deleteRoom'))
      }

      function pauseRoom(share) {
        void perform('pause', { shareId: share.id }, result => {
          rooms.upsertHosted({ ...share, ...result, paused: true })
          clearInvite(share.id)
          setNotice(t('sharedPaused'))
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
              h('input', { type: 'checkbox', checked: readable && device.permissions?.[permission] === true, disabled: busy || !readable,
                onChange: event => { void perform('grant', { id: device.id, permission, enabled: event.target.checked }) } }),
              t(label),
            )),
            h(Button, { small: true, pressed: device.autoApprove === true, disabled: busy || !readable,
              onClick: () => { if (device.autoApprove === true) setAutoApproval(device, false); else setAutoApprovalTargetId(device.id) } },
              t(device.autoApprove ? 'autoApprovalOn' : 'autoApproval')),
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

      // The room now hands the invitation back with every state refresh, so switching tabs (which
      // remounts this panel) no longer loses a code that is still valid.
      function liveInvite(share) {
        const local = inviteByShare[share?.id]
        if (local && (local.expiresAt == null || local.expiresAt > Date.now())) return local.text
        return share?.invite ?? null
      }

      function renderManageTab() {
        return h(ManagementPanel, { t, snapshot, onStart: mode => { setListenerMode(mode); setDialog('listener') },
          onPause: async () => {
            await callControl('stop', {})
            setInviteByShare({})
            await rooms.refresh(true)
          },
        })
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
          ...roomRows(snapshot).map(room => h('button', { key: room.id, type: 'button', style: styles.treeButton, onClick: () => showShare(room, 'room') },
            h(Icon, { kind: 'folder' }), h('span', { style: truncate }, room.title || room.id), h(Badge, { tone: statusTone(room.state) }, statusLabel(t, room.state)))),
        )
        const owner = activeShare.role === 'owner'
        const paused = owner && activeShare.paused
        const invite = owner && readable ? liveInvite(activeShare) : null
        const endpointError = !owner && (activeShare.identityMismatch ? t('hostIdentityMismatch') : activeShare.error ? t('pairingError', { error: activeShare.error }) : '')
        const editingEndpoint = !owner && activeShare.state === 'offline' && activeShare.canUpdateEndpoint === true
        return h(Section, { title: t('room') },
          h('article', { style: styles.card },
            h('div', { style: styles.spread },
              h('div', { style: styles.row },
                h('strong', null, activeShare.title || activeShare.id),
                h('span', { style: styles.subtle }, t('hostNameShown', { name: activeShare.hostName || t('hostNameFallback') }))),
              h(Badge, { tone: statusTone(activeShare.state) }, owner && !paused ? t('roleOwner') : statusLabel(t, activeShare.state))),
            owner && !paused && activeShare.address ? h('div', { style: styles.subtle }, `${t('listenerAddress')}: ${activeShare.address}${activeShare.port ? `:${activeShare.port}` : ''}`) : null,
            paused ? h('div', { style: styles.warning }, t('sharedPaused')) : null,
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
            invite ? h('div', { style: styles.row }, h('code', { style: { ...styles.code, flex: '1 1 240px' } }, invite),
              h(Button, { small: true, disabled: busy, onClick: () => { void copyInvite(invite) } }, t('copyInvite'))) : null,
            h('div', { style: styles.row },
              h(Button, { small: true, disabled: busy || !readable, onClick: () => {
                const first = list(rooms.readIndex(rooms.getIndexes(), activeShare.id)?.items)[0]
                if (first?.id) showShare(activeShare, 'conversations', first.id)
              } }, t('openConversations')),
              h(Button, { small: true, disabled: busy || !readable, onClick: () => showShare(activeShare, 'files') }, t('viewFolder')),
              owner ? h(React.Fragment, null,
                !paused ? h(Button, { small: true, disabled: busy || !!stateError, onClick: () => pauseRoom(activeShare) }, t('pauseSharing')) : null,
                renderDeleteRoom(activeShare),
              ) : h(Button, { small: true, tone: 'danger', disabled: busy, onClick: () => { void perform('leave', { shareId: activeShare.id }, () => removeRoom(activeShare.id)) } }, t('leave')),
              h(Button, { small: true, disabled: busy, onClick: () => { showShare(null, 'setup') } }, t('closeDetail')),
            ),
          ),
          owner ? h(React.Fragment, null,
            !paused ? h(Section, { title: t('requestsTitle') }, renderRequests(activeShare.id)) : null,
            h(Section, { title: t('devicesTitle') }, renderDevices(activeShare.id)),
            !paused ? h(Section, { title: t('promptsTitle') }, renderPrompts(activeShare.id)) : null,
          ) : h(React.Fragment, null,
            h(Section, { title: t('roomPermissions') }, h('div', { style: { ...styles.card, ...styles.row } },
              ...Object.entries(permissionLabels).map(([permission, label]) => h(Badge, { key: permission, tone: readable && activeShare.permissions[permission] ? 'success' : 'neutral' },
                `${t(label)} · ${t(readable && activeShare.permissions[permission] ? 'enabled' : 'notEnabled')}`)))),
            readable ? h(Section, { title: t('devicesTitle') }, h('div', { style: styles.card },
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
        const parts = filePath ? filePath.split('/').filter(Boolean) : []
        const crumbs = [{ path: '', label: t('rootFolder') }, ...parts.map((label, index) => ({ path: parts.slice(0, index + 1).join('/'), label }))]
        const formatSize = size => {
          if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) return '—'
          const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB']
          let unit = 0
          let value = size
          while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++ }
          return `${fileFormat.number.format(value)} ${units[unit]}`
        }
        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 16 } },
          h('div', { style: styles.spread },
            h('div', { style: styles.stack }, h('h2', { style: styles.sectionHeading }, t('filesHeading')), h('span', { style: styles.muted }, activeShare.title)),
            h(Button, { small: true, disabled: busy, onClick: () => showShare(activeShare, 'room') }, t('room')),
          ),
          h('div', { style: styles.card },
            h('div', { style: styles.spread },
              h('nav', { 'aria-label': t('folderPath'), style: { ...styles.row, gap: 5, minWidth: 0 } }, crumbs.map((crumb, index) => {
                const current = index === crumbs.length - 1
                return h(React.Fragment, { key: crumb.path },
                  index ? h('span', { 'aria-hidden': true, style: styles.subtle }, '/') : null,
                  current ? h('span', { 'aria-current': 'location', style: { ...styles.muted, overflowWrap: 'anywhere', minWidth: 0 } }, crumb.label)
                    : h(Button, { small: true, disabled: busy, title: crumb.label, onClick: () => { void loadFiles(activeShare.id, crumb.path) } },
                        h('span', { style: { display: 'block', maxWidth: 'min(32vw, 200px)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, crumb.label)),
                )
              })),
              h(Button, { small: true, disabled: busy, onClick: () => { void loadFiles(activeShare.id, filePath, { preserveFile: true }) } }, t('reload')),
            ),
            canEdit ? h('div', { style: styles.row },
              h(Field, { label: t('newFileName'), value: newFileName, onChange: setNewFileName, placeholder: t('newFilePlaceholder'), style: { flex: '1 1 240px' } }),
              h(Button, { tone: 'primary', small: true, disabled: busy || !newFileName.trim(), onClick: createFile }, t('newFile')),
            ) : null,
            fileEntries.length
              ? h('div', { style: { ...styles.stack, gap: 2 } },
                  narrow ? null : h('div', { style: { ...styles.fileGrid, ...styles.fileMeta, paddingBlock: 4, borderBottom: '1px solid var(--dsw-alias-border-l2)' } },
                    h('span', null, t('fileNameColumn')), h('span', null, t('fileSizeColumn')), h('span', null, t('fileModifiedColumn'))),
                  fileEntries.map(entry => {
                  const isFile = entry.kind === 'file'
                  const nextPath = filePath ? `${filePath.replace(/\/$/, '')}/${entry.name}` : entry.name
                  const modified = typeof entry.mtimeMs === 'number' ? new Date(entry.mtimeMs) : null
                  return h('button', {
                    key: `${entry.kind}:${entry.name}`, type: 'button',
                    // A phone cannot show three columns; the name gets its own line and the size and
                    // time collapse into a second one.
                    style: { ...styles.treeButton, ...styles.fileGrid, ...(narrow ? { gridTemplateColumns: '1fr', rowGap: 2 } : null) }, disabled: busy,
                    onMouseEnter: event => { event.currentTarget.style.backgroundColor = 'var(--dsw-alias-interactive-bg-hover)' },
                    onMouseLeave: event => { event.currentTarget.style.backgroundColor = 'transparent' },
                    onClick: () => { if (isFile) void readFile(activeShare.id, nextPath); else void loadFiles(activeShare.id, nextPath) },
                  },
                    h('span', { style: { ...styles.row, flexWrap: 'nowrap', minWidth: 0, gap: 8 } }, h(Icon, { kind: isFile ? 'file' : 'folder' }),
                      h('span', { title: entry.name, style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, entry.name)),
                    narrow
                      ? h('span', { style: styles.fileMeta }, `${formatSize(entry.size)} · ${modified && Number.isFinite(modified.getTime()) ? fileFormat.date.format(modified) : '—'}`)
                      : h('span', { style: styles.fileMeta, title: isFile && Number.isFinite(entry.size) ? `${fileFormat.number.format(entry.size)} B` : undefined }, formatSize(entry.size)),
                    narrow ? null : h('span', { style: styles.fileMeta }, modified && Number.isFinite(modified.getTime()) ? h('time', { dateTime: modified.toISOString() }, fileFormat.date.format(modified)) : '—'),
                  )
                }))
              : h('div', { style: styles.muted }, t(fileLoadFailed ? 'directoryLoadFailed' : busy ? 'loading' : 'emptyFolder')),
            fileSkipped > 0
              ? h('p', { style: { ...styles.subtle, margin: 0 } }, t('skippedEntries', { count: fileSkipped }))
              : null,
          ),
          openFile ? h('section', { ref: fileEditor, tabIndex: -1, 'aria-label': openFile.path, style: styles.card },
            h('div', { style: styles.spread }, h('h3', { style: styles.sectionHeading }, t('fileHeading')), h('code', { style: styles.code }, openFile.path)),
            h(TextArea, { label: t('fileText'), value: fileDraft, onChange: setFileDraft, rows: 14, readOnly: !canEdit }),
            canEdit ? h('div', { style: styles.row }, h(Button, { tone: 'primary', disabled: busy || fileDraft === openFile.text, onClick: saveOpenFile }, t('saveFile'))) : h('span', { style: styles.subtle }, t('readOnly')),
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
              shareView === 'setup' && tab === 'home'
                ? h(Button, { small: true, tone: 'quiet', disabled: busy, onClick: () => { setError(''); setNotice(''); setTab('manage') } }, t('manageTab'))
                : h(Button, { small: true, disabled: busy, onClick: () => { setTab('home'); setNotice(''); setError(''); showShare(null, 'setup') } }, t('roomList')),
            ),
          ) : null,
          error || stateError || nav.error ? h('div', { style: styles.error, role: 'alert' }, t('actionFailed', { error: error || stateError || nav.error })) : null,
          notice ? h('div', { style: styles.success, role: 'status' }, notice) : null,
          !notice && nav.notice ? h('div', { style: styles.warning, role: 'status' }, nav.notice) : null,
          shareView === 'setup' ? (tab === 'manage' ? renderManageTab() : renderHome())
            : !readable || shareView === 'room' ? renderRoomScreen()
              : shareView === 'files' ? renderFileBrowser() : renderRoomScreen(),
          dialog && shareView === 'setup' ? h(SetupDialog, { t, kind: dialog, startMode: listenerMode, snapshot, onClose: () => setDialog(null),
            onRoom: (room, message) => {
              setDialog(null)
              if (room.invite) setInviteByShare(previous => ({ ...previous, [room.id]: { text: room.invite, expiresAt: room.inviteExpiresAt ?? null } }))
              setNotice(message || '')
              showShare(room, 'room')
            },
          }) : null,
          autoApprovalTarget ? h(AutoApprovalDialog, { key: autoApprovalTarget.id, t, label: autoApprovalTarget.label,
            onCancel: () => setAutoApprovalTargetId(null), onConfirm: () => setAutoApproval(autoApprovalTarget, true) }) : null,
          !immersiveConversation && busy ? h('div', { style: styles.subtle, role: 'status' }, t('loading')) : null,
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      apply(ctx) {
        let active
        let opening
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'shared-workspaces: dictionaries')
        ctx.effect(() => () => {
          opening?.abort()
          closeExternal()
          rooms.dispose()
        }, 'shared-workspaces: room state')

        function closeExternal(restore = false) {
          const entry = active
          if (!entry) return
          active = undefined
          entry.stopState?.()
          entry.stopSelection?.()
          const listState = entry.sessions.list.getSnapshot()
          const wasSelected = (listState.byId[entry.id]?.retainedBy.mainView ?? 0) > 0
          if (restore && wasSelected && entry.localId && listState.byId[entry.localId]) {
            entry.workspace.openSession(entry.localId)
            entry.registration.unregister()
            return
          }
          if (wasSelected) entry.workspace.closeSession(entry.id)
          entry.registration.unregister()
          if (!restore || !wasSelected) return
          rooms.navigate({ shareId: entry.shareId, view: 'room' })
          ctx.layout.selectPanel(PANEL_ID)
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
          const lastEntrySeq = page => (page?.entries?.length ? page.entries[page.entries.length - 1].event.seq : -1)
          let kickWatch = null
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
              async prompt(text, requestId, promptSignal) {
                try {
                  logDebug('prompt:send', { conversationId: item.id, length: text.length, requestId: requestId ?? null })
                  await callControl('submitPrompt', { shareId: share.id, conversationId: item.id, text,
                    ...(typeof requestId === 'string' && requestId ? { requestId } : {}) }, promptSignal)
                  logDebug('prompt:accepted', { conversationId: item.id })
                  kickWatch?.()
                  // Pending and auto-approved prompts are both accepted by the host; the message
                  // reaches the transcript after approval, so a rejected echo would invite a resend.
                  return { ok: true, value: { accepted: true } }
                } catch (error) {
                  return { ok: false, error: { code: 'shared/prompt-failed', message: messageOf(error) } }
                }
              },
            } : {}),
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
                if (typeof stream.text === 'string' && stream.text.length > streamText.length) {
                  const text = stream.text.slice(streamText.length)
                  frames.push({ type: 'chunk', attemptId: streamAttempt, revision: ++streamRevision, index: 0, time: Date.now(),
                    chunk: { type: 'text-delta', index: 0, text } })
                  streamText = stream.text
                }
                return frames
              }
              let failures = 0
              let longPoll = true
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
                if (longPoll) {
                  let result
                  const controller = new AbortController()
                  kickWatch = () => { try { controller.abort() } catch { /* ignore */ } }
                  const signal = AbortSignal.any([readSignal, controller.signal])
                  try {
                    result = await callControl('conversationWatch', {
                      shareId: share.id, conversationId: item.id, sinceSeq: seen, running: seenRunning, waitMs: 10000,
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
          const entry = { id, shareId: share.id, conversationId: item.id, localId, sessions, workspace, registration }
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
          if (!active || active.id !== sessionId) return null
          return h(Button, { small: true, tone: 'quiet', onClick: () => closeExternal(true) },
            translate(active.localId ? 'backToLocal' : 'backToConversations'))
        }
        ctx.effect(() => rooms.subscribeState(() => applyReadMarks(rooms.getState().readMarks ?? [])), 'shared-workspaces: read watermarks')
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, props => h(MainPanel, { ...props, openNavigation, createConversation,
          nativeCapable: () => typeof ctx.get('sessions')?.registerExternalSession === 'function' })))
        ctx.slots.inject('conversation.session.header.corner', () => ctx.slots.register({
          name: 'conversation.session.header.corner',
          locale: NS,
        }, headerAction))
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
      },
    }
  },
})

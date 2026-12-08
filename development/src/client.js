window.__ModuleLoader__.load({
  id: 'dsh-shared-workspaces',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } = React

    const NS = 'sharedWorkspaces'
    const PANEL_ID = 'dsh-shared-workspaces'
    // Rendered in the panel header so a stale client bundle (changes land only after a full DSH
    // restart) is obvious at a glance instead of looking like a broken feature.
    const PLUGIN_VERSION = '0.8.23'
    const API_PATH = '/api/shared-workspaces/control'
    const API_MARKER = 'X-DSH-Shared-Workspaces'

    // Dynamic Client modules cannot import their bundle's JSON locale assets.
    // Keep the two UI dictionaries registered with the native locale service;
    // locale/en.json and locale/zh.json provide the bundle metadata.
    const en = {
      newConversation: 'New conversation', newConversationTitle: 'New conversation', allowChat: 'Chat in host conversations', allowReasoning: 'Show thinking process', sharedWorkspaceBadge: 'Shared by you', debugMode: 'Debug mode (writes logs silently)', corePatchTitle: 'Core patch', corePatchHint: 'A shared conversation needs external Session support in DSH itself. This package carries that patch for the version it was built against; install it on this machine, then restart DSH.', corePatchInstall: 'Install core patch', corePatchDone: 'Installed {count} files. Restart DSH to finish.', debugPathHint: 'Logs go to $DSH_HOME/shared-workspaces-debug.log - on Windows usually C:\\Users\\<you>\\.dsh\\shared-workspaces-debug.log', nativeRequired: 'Update DSH to open this shared conversation in its native chat.', conversationUnavailable: 'This conversation cannot be opened. It may have been removed, or this device lost access.', corePatchRequired: 'This DSH build has no external Session API, so shared conversations cannot open here. Install the core patch for this DSH version on this device, then restart DSH. Browsing files still works.',
      navLabel: 'Shared workspaces', title: 'Shared workspaces', subtitle: 'Work on a host-owned workspace through an approved connection.',
      manageTab: 'Manage', joinTab: 'Join', listener: 'Connection listener', listenerOnline: 'Listening', listenerOffline: 'Stopped',
      listenerAddress: 'Address', port: 'Port (optional)', startListener: 'Start listener', stopListener: 'Pause listener',
      connectionMode: 'Connection method', modeTailscale: 'NAT traversal', modeOverlay: 'Virtual networking', modeCustomServer: 'Custom server', modeUnavailable: 'Not available yet',
      tailscaleInstructions: 'Connect both computers to the same Tailscale network.', overlayInstructions: 'Both computers must join the same Astral or MCTier virtual network first.', interfaceField: 'Local virtual IPv4', chooseInterface: 'Choose a local virtual IPv4', refreshInterfaces: 'Refresh interfaces', interfacesUnavailable: 'No supported virtual IPv4 interfaces found. Join the same overlay network on both computers first.', selectOverlayAddress: 'Select your virtual IPv4 address first.',
      workspaceToShare: 'Workspace', chooseWorkspace: 'Choose a workspace', shareWorkspace: 'Share workspace', noWorkspaces: 'No workspaces are available.',
      hostedTitle: 'Shared workspaces', hostedEmpty: 'No workspaces are being shared.', invite: 'Invitation', copyInvite: 'Copy invitation', inviteCopied: 'Invitation copied.', copyFailed: 'Could not copy the invitation.',
      pauseSharing: 'Pause sharing', restoreSharing: 'Restore sharing', statusPaused: 'Paused',
      sharedPaused: 'Sharing is paused. Saved device pairings are retained.', sharedRestored: 'Sharing restored. Paired devices reconnect with read-only access; automatic approval is off.',
      deleteRoom: 'Delete room', confirmDeleteRoom: 'Delete this room and its saved device pairings? Workspace files and conversations are kept.',
      savedInterface: 'Use saved IPv4 ({address})', savedPort: 'Saved port: {port}', endpointHost: 'Host IPv4 address', updateEndpoint: 'Update address and reconnect',
      waitingForHost: 'Waiting for the host to restore sharing. The device pairing is still saved.',
      endpointUpdated: 'Connection settings updated. Reconnecting…', invalidEndpointAddress: 'Enter a valid host IPv4 address.',
      hostIdentityMismatch: 'The host identity does not match this pairing. Check the address. If the host identity changed, pair again using a new invitation.',
      confirm: 'Confirm', cancel: 'Cancel',
      requestsTitle: 'Pairing requests', requestsEmpty: 'No pairing requests.', requestFrom: 'Request from {label}', approve: 'Approve', reject: 'Reject',
      devicesTitle: 'Paired devices', devicesEmpty: 'No paired devices.', deviceAt: '{label} · {address}', writeAccess: 'Allow file changes', readOnly: 'Read only', writable: 'Can edit files', revoke: 'Revoke access',
      autoApproval: 'Automatic approval', autoApprovalOn: 'Automatic approval on', confirmAutoApproval: 'Enable automatic approval?',
      trustCollaborator: 'I trust this collaborator', autoApprovalExplain: 'New AI prompts from {label} will go straight to AI in this room. Pending prompts still need your approval. Model tools stay disabled.',
      autoApprovalEnabled: 'Automatic approval enabled.', autoApprovalDisabled: 'Automatic approval disabled.', autoPromptSent: 'Sent to AI automatically.', promptAwaitingApproval: 'Sent to the host for approval.',
      promptsTitle: 'Prompts awaiting approval', promptsEmpty: 'No prompts are waiting for approval.', promptFrom: 'From {label}', promptText: 'Prompt', approvePrompt: 'Approve prompt', rejectPrompt: 'Reject prompt',
      aiApprovalWarning: 'Prompts require host approval unless automatic approval is enabled for your device. Model tools stay disabled in shared conversations.',
      joinHeading: 'Join a shared workspace', inviteField: 'Invitation', invitePlaceholder: 'Paste the invitation from the host', labelField: 'Your display name', labelPlaceholder: 'Name shown to the host', join: 'Request to join', joinedTitle: 'Your shared workspaces', joinedEmpty: 'You have not joined a workspace.',
      statusPending: 'Pending approval', statusApproved: 'Connected', statusRejected: 'Rejected', statusRevoked: 'Access revoked', statusOffline: 'Host offline', statusUnknown: 'Unknown status',
      pairingError: 'Connection error: {error}', leave: 'Leave workspace', openFiles: 'Browse files', openConversations: 'Discussions', ownerConversations: 'View discussions',
      filesHeading: 'Workspace files', rootFolder: 'Workspace root', folderPath: 'Folder path', fileNameColumn: 'Name', fileSizeColumn: 'Size', fileModifiedColumn: 'Modified', formatLocale: 'en', emptyFolder: 'This folder is empty.', directoryLoadFailed: 'Could not load this folder.', newFile: 'New file', newFileName: 'File name', newFilePlaceholder: 'example.txt', fileCreated: 'File created.', invalidFileName: 'Enter a file name without path separators.',
      invalidPortRange: 'Port must be between 1024 and 65535.',
      conversationsHeading: 'Discussions', refreshConversation: 'Refresh discussion', conversationsEmpty: 'No discussions yet.', createConversation: 'New discussion', conversationTitle: 'Discussion title', conversationTitlePlaceholder: 'What are you working on?',
      selectConversation: 'Choose a discussion to view.', messagesEmpty: 'No messages yet.', promptField: 'AI prompt', promptPlaceholder: 'Write a message for the shared discussion', sendPrompt: 'Request AI reply',
      fileHeading: 'File', fileText: 'File contents', saveFile: 'Save file', fileSaved: 'File saved.', closeDetail: 'Back to shared workspaces',
      loading: 'Loading…', reload: 'Refresh', actionFailed: 'Action failed: {error}', noListenerForShare: 'Start the listener before sharing a workspace.',
      shareReady: 'Workspace shared. Send the invitation to the collaborator.', noConversationTitle: 'Enter a discussion title.', noPrompt: 'Enter a prompt first.',
      noInvite: 'Paste an invitation first.', noLabel: 'Enter a display name first.', noWorkspace: 'Choose a workspace first.',
      modelToolsDisabled: 'Model tools are disabled for shared conversations.', workspaceAccess: 'Workspace access',
      roleOwner: 'Host', roleCollaborator: 'Collaborator', requestStatus: 'Request status',
      room: 'Room', enterRoom: 'Open room', chooseRoom: 'Choose a shared workspace to open its room.', noRooms: 'No shared workspaces yet.', roomUnavailable: 'This room is no longer available.',
      workspaceMore: 'More actions for {title}', viewFolder: 'View folder', memberOnline: 'Online', memberOffline: 'Offline', roomPermissions: 'Your room permissions',
      allowNewConversation: 'Allow new discussions', allowChangeModel: 'Allow model changes', enabled: 'Allowed', notEnabled: 'Not allowed',
      historyShareNotice: 'Creating a room shares the existing discussions as read-only text. Later messages in the original discussions are not shared.',
      historyReloadRequired: 'The conversation list changed. Please refresh the discussion.', indexLoadFailed: 'Could not load discussions. Retry the list.', backToConversations: 'All discussions',
      historyTurn: 'Round {number}', historyGroup: 'Round', historyEarlierTurn: 'Earlier part not loaded', historyUser: 'User', historyAssistant: 'AI', historyMore: 'Load earlier messages', historyScrollHint: 'Scroll up in the history to load earlier messages.', historyLoadFailed: 'Could not load earlier messages. Try again.', historyNoTextOnPage: 'No text loaded yet.',
      historySnapshot: 'Read-only history', pickModel: 'Choose a model', changeModel: 'Change model', modelChanged: 'Model changed for future replies.', noModels: 'No models are available.', backToLocal: 'Return to previous chat',
    }
    const zh = {
      newConversation: '新建对话', newConversationTitle: '新对话', allowChat: '可以在主电脑对话', allowReasoning: '允许查看思考过程', sharedWorkspaceBadge: '你共享的工作区', debugMode: '调试模式（后台静默记录日志）', corePatchTitle: '核心补丁', corePatchHint: '共享对话依赖 DSH 自身的外部会话接口。补丁已随这个插件一起分发，在这台机器上装完后重启 DSH 即可。', corePatchInstall: '安装核心补丁', corePatchDone: '已安装 {count} 个文件，重启 DSH 后生效。', debugPathHint: '日志在 $DSH_HOME/shared-workspaces-debug.log，Windows 下通常是 C:\\Users\\<你的用户名>\\.dsh\\shared-workspaces-debug.log', nativeRequired: '请更新 DSH，才能用原生聊天打开这个共享对话。', conversationUnavailable: '打不开这个对话：它可能已被移除，或这台设备已失去权限。', corePatchRequired: '这台设备的 DSH 没有外部会话接口（需要装对应版本的核心补丁），暂时打不开共享对话；浏览文件和收发消息不受影响，装好补丁重启 DSH 即可。',
      navLabel: '共享工作区', title: '共享工作区', subtitle: '通过获准的连接协作使用主电脑持有的工作区。',
      manageTab: '管理', joinTab: '加入', listener: '连接监听', listenerOnline: '正在监听', listenerOffline: '已停止',
      listenerAddress: '地址', port: '端口（可选）', startListener: '启动监听', stopListener: '暂停监听',
      connectionMode: '连接方式', modeTailscale: '内网穿透', modeOverlay: '虚拟组网', modeCustomServer: '自配置服务器', modeUnavailable: '暂未开放',
      tailscaleInstructions: '先让两台电脑加入同一个 Tailscale 网络。', overlayInstructions: '两台电脑必须先加入同一个 Astral 或 MCTier 虚拟网络。', interfaceField: '本机虚拟 IPv4 地址', chooseInterface: '选择本机虚拟 IPv4 地址', refreshInterfaces: '刷新网卡', interfacesUnavailable: '没有找到支持的虚拟 IPv4 网卡。请先让两台电脑加入同一个虚拟网络。', selectOverlayAddress: '请先选择本机虚拟 IPv4 地址。',
      workspaceToShare: '工作区', chooseWorkspace: '选择工作区', shareWorkspace: '共享工作区', noWorkspaces: '没有可用的工作区。',
      hostedTitle: '已共享工作区', hostedEmpty: '当前没有共享的工作区。', invite: '邀请信息', copyInvite: '复制邀请', inviteCopied: '邀请信息已复制。', copyFailed: '无法复制邀请信息。',
      pauseSharing: '暂停共享', restoreSharing: '恢复共享', statusPaused: '已暂停',
      sharedPaused: '共享已暂停，已保存的设备配对仍保留。', sharedRestored: '共享已恢复。已配对设备以只读权限重连，自动审批已关闭。',
      deleteRoom: '删除房间', confirmDeleteRoom: '删除此房间和已保存的设备配对？工作区文件及对话会保留。',
      savedInterface: '使用已保存的 IPv4（{address}）', savedPort: '上次使用的端口：{port}', endpointHost: '主电脑 IPv4 地址', updateEndpoint: '更新地址并重连',
      waitingForHost: '等待主电脑恢复共享。设备配对仍保留。',
      endpointUpdated: '已更新连接设置，正在重新连接…', invalidEndpointAddress: '请输入有效的主电脑 IPv4 地址。',
      hostIdentityMismatch: '主电脑身份与此配对不符。请核对地址；若主电脑身份确实变更，请使用新邀请重新配对。',
      confirm: '确认', cancel: '取消',
      requestsTitle: '配对请求', requestsEmpty: '没有配对请求。', requestFrom: '来自 {label} 的请求', approve: '批准', reject: '拒绝',
      devicesTitle: '已配对设备', devicesEmpty: '没有已配对设备。', deviceAt: '{label} · {address}', writeAccess: '允许修改文件', readOnly: '只读', writable: '可修改文件', revoke: '撤销访问',
      autoApproval: '自动审批', autoApprovalOn: '自动审批已开启', confirmAutoApproval: '开启自动审批？',
      trustCollaborator: '我信任此协作者', autoApprovalExplain: '开启后，设备「{label}」在本房间新提交的 AI 提示词会直接发送给 AI。已有待审批请求仍需手动批准，模型工具仍禁用。',
      autoApprovalEnabled: '自动审批已开启。', autoApprovalDisabled: '自动审批已关闭。', autoPromptSent: '提示词已自动发送给 AI。', promptAwaitingApproval: '提示词已提交，等待主电脑审批。',
      promptsTitle: '待批准的提示词', promptsEmpty: '没有待批准的提示词。', promptFrom: '来自 {label}', promptText: '提示词', approvePrompt: '批准提示词', rejectPrompt: '拒绝提示词',
      aiApprovalWarning: '提示词默认由主电脑审批。主电脑为此设备开启自动审批后，新提示词会直接发送给 AI。共享对话中的模型工具始终禁用。',
      joinHeading: '加入共享工作区', inviteField: '邀请信息', invitePlaceholder: '粘贴主电脑提供的邀请信息', labelField: '你的显示名称', labelPlaceholder: '显示给主电脑的名称', join: '申请加入', joinedTitle: '已加入的共享工作区', joinedEmpty: '你还没有加入工作区。',
      statusPending: '等待批准', statusApproved: '已连接', statusRejected: '已拒绝', statusRevoked: '访问已撤销', statusOffline: '主电脑离线', statusUnknown: '未知状态',
      pairingError: '连接错误：{error}', leave: '离开工作区', openFiles: '浏览文件', openConversations: '对话', ownerConversations: '查看对话',
      filesHeading: '工作区文件', rootFolder: '工作区根目录', folderPath: '目录路径', fileNameColumn: '名称', fileSizeColumn: '大小', fileModifiedColumn: '修改时间', formatLocale: 'zh-CN', emptyFolder: '此文件夹为空。', directoryLoadFailed: '无法读取此文件夹。', newFile: '新建文件', newFileName: '文件名', newFilePlaceholder: '例如：说明.txt', fileCreated: '文件已创建。', invalidFileName: '请输入不带路径分隔符的文件名。',
      invalidPortRange: '端口必须介于 1024 和 65535 之间。',
      conversationsHeading: '对话', refreshConversation: '刷新对话', conversationsEmpty: '还没有对话。', createConversation: '新建对话', conversationTitle: '对话标题', conversationTitlePlaceholder: '你们正在协作什么？',
      selectConversation: '选择一个对话查看。', messagesEmpty: '还没有消息。', promptField: 'AI 提示词', promptPlaceholder: '输入要发送到共享对话的内容', sendPrompt: '申请 AI 回复',
      fileHeading: '文件', fileText: '文件内容', saveFile: '保存文件', fileSaved: '文件已保存。', closeDetail: '返回共享工作区',
      loading: '加载中…', reload: '刷新', actionFailed: '操作失败：{error}', noListenerForShare: '请先启动监听，再共享工作区。',
      shareReady: '工作区已共享，可以把邀请信息发给协作者。', noConversationTitle: '请填写对话标题。', noPrompt: '请先输入提示词。',
      noInvite: '请先粘贴邀请信息。', noLabel: '请填写显示名称。', noWorkspace: '请先选择工作区。',
      modelToolsDisabled: '共享对话中的模型工具已禁用。', workspaceAccess: '工作区访问权限',
      roleOwner: '主电脑', roleCollaborator: '协作者', requestStatus: '请求状态',
      room: '房间', enterRoom: '进入房间', chooseRoom: '选择一个共享工作区，进入对应房间。', noRooms: '暂无共享工作区。', roomUnavailable: '这个房间已不可用。',
      workspaceMore: '{title}的更多操作', viewFolder: '查看文件夹', memberOnline: '在线', memberOffline: '离线', roomPermissions: '我的房间权限',
      allowNewConversation: '允许新建对话', allowChangeModel: '允许改模型', enabled: '已允许', notEnabled: '未允许',
      historyShareNotice: '创建房间会共享此工作区已有对话的只读正文，原对话以后新增的消息不会自动共享。',
      historyReloadRequired: '对话列表已变化，请刷新对话。', indexLoadFailed: '无法加载对话列表，请点击刷新重试。', backToConversations: '返回对话列表',
      historyTurn: '第 {number} 轮', historyGroup: '对话轮次', historyEarlierTurn: '本轮开头尚未加载', historyUser: '用户', historyAssistant: 'AI', historyMore: '加载更早的消息', historyScrollHint: '在历史正文中向上滚动可加载更早的消息。', historyLoadFailed: '无法加载更早的消息，请重试。', historyNoTextOnPage: '已加载的页面暂无正文。',
      historySnapshot: '只读历史', pickModel: '选择模型', changeModel: '改模型', modelChanged: '模型已切换，将用于后续回复。', noModels: '没有可用的模型。', backToLocal: '返回之前的本地对话',
    }

    const styles = {
      page: { boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', minHeight: 0, overflowY: 'auto', padding: '0 clamp(20px, 4vw, 48px) 40px', color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-base)' },
      conversationPage: { boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'stretch', height: '100%', minHeight: 0, overflow: 'hidden', padding: 0, color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-base)' },
      body: { width: '100%', maxWidth: 960, paddingTop: 28, display: 'flex', flexDirection: 'column', gap: 20, boxSizing: 'border-box' },
      conversationBody: { display: 'flex', flexDirection: 'column', flex: '1 1 auto', width: '100%', minHeight: 0, boxSizing: 'border-box' },
      conversationHeader: { display: 'flex', alignItems: 'center', flex: 'none', minHeight: 64, boxSizing: 'border-box', padding: '10px 20px', borderBottom: '0.5px solid var(--dsw-alias-border-l3)', gap: 12, flexWrap: 'wrap' },
      conversationTitle: { flex: '1 1 auto', minWidth: 0, margin: 0, overflow: 'hidden', color: 'var(--dsw-alias-label-primary)', fontSize: 16, fontWeight: 500, lineHeight: '24px', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      conversationTools: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
      header: { display: 'flex', flexDirection: 'column', gap: 5 },
      title: { margin: 0, fontSize: 20, lineHeight: '28px', fontWeight: 500 },
      subtitle: { margin: 0, fontSize: 13, lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)' },
      tabs: { display: 'flex', gap: 4, padding: 4, borderRadius: 10, width: 'fit-content', background: 'var(--dsw-alias-bg-layer-2)' },
      tab: { border: 0, borderRadius: 7, padding: '7px 13px', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', font: 'inherit', fontSize: 13, cursor: 'pointer' },
      selectedTab: { background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)', boxShadow: '0 1px 2px rgba(0,0,0,.08)' },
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
      separator: { height: 1, background: 'var(--dsw-alias-border-l1)', border: 0, margin: '2px 0' },
      warning: { padding: '10px 12px', borderRadius: 8, color: 'var(--dsw-alias-state-warn-label)', background: 'var(--dsw-alias-state-warn-tertiary)', fontSize: 13, lineHeight: 1.5 },
      error: { padding: '10px 12px', borderRadius: 8, color: 'var(--dsw-alias-state-error-primary)', background: 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent)', fontSize: 13, lineHeight: 1.5 },
      success: { padding: '10px 12px', borderRadius: 8, color: 'var(--dsw-alias-state-success-primary)', background: 'var(--dsw-alias-state-success-tertiary)', fontSize: 13, lineHeight: 1.5 },
      badge: { display: 'inline-flex', alignItems: 'center', width: 'fit-content', padding: '3px 8px', borderRadius: 999, background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-secondary)', fontSize: 12, lineHeight: '18px', whiteSpace: 'nowrap' },
      button: { minHeight: 34, boxSizing: 'border-box', padding: '6px 12px', border: '1px solid var(--dsw-alias-label-primary)', borderRadius: 8, backgroundColor: 'transparent', color: 'var(--dsw-alias-label-primary)', font: 'inherit', fontSize: 13, cursor: 'pointer' },
      primaryButton: { borderColor: 'var(--dsw-alias-button-primary-fill)', backgroundColor: 'var(--dsw-alias-button-primary-fill)', color: 'var(--dsw-alias-label-primary-foreground)', fontWeight: 500 },
      dangerButton: { borderColor: 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 28%, transparent)', color: 'var(--dsw-alias-state-error-primary)' },
      disabledButton: { borderColor: 'var(--dsw-alias-border-l3)', color: 'var(--dsw-alias-label-tertiary)', cursor: 'not-allowed' },
      quietButton: { minHeight: 32, boxSizing: 'border-box', padding: '6px 9px', border: 0, borderRadius: 8, backgroundColor: 'transparent', color: 'var(--dsw-alias-label-secondary)', font: 'inherit', fontSize: 13, cursor: 'pointer' },
      quietDisabledButton: { minHeight: 32, boxSizing: 'border-box', padding: '6px 9px', border: 0, borderRadius: 8, backgroundColor: 'transparent', color: 'var(--dsw-alias-label-tertiary)', font: 'inherit', fontSize: 13, cursor: 'not-allowed' },
      smallButton: { minHeight: 30, padding: '4px 9px', fontSize: 12 },
      treeButton: { display: 'flex', alignItems: 'center', gap: 9, width: '100%', minHeight: 34, padding: '5px 8px', border: 0, borderRadius: 7, background: 'transparent', color: 'var(--dsw-alias-label-primary)', font: 'inherit', fontSize: 13, textAlign: 'left', cursor: 'pointer' },
      historyViewport: { flex: '1 1 auto', minHeight: 0, width: '100%', overflowX: 'clip', overflowY: 'auto', overscrollBehaviorY: 'contain', overflowAnchor: 'none', padding: '16px 24px 24px', boxSizing: 'border-box' },
      historyColumn: { display: 'flex', flexDirection: 'column', gap: 4, width: '100%', maxWidth: 'var(--dsh-chat-content-width, 748px)', minHeight: '100%', margin: '0 auto' },
      historyTurn: { display: 'flex', flexDirection: 'column', gap: 12, paddingBlock: 8 },
      historyMessageRow: { display: 'flex', width: '100%', minWidth: 0 },
      historyUserRow: { justifyContent: 'flex-end' },
      historyAssistantRow: { justifyContent: 'flex-start' },
      historyUserBubble: { boxSizing: 'border-box', maxWidth: 'min(calc(var(--dsh-chat-content-width, 748px) * 0.702), 82%)', padding: '9px 14px', borderRadius: 'var(--dsw-radius-lg, 16px)', background: 'var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-2))', color: 'var(--dsw-alias-label-primary)', fontSize: 'var(--dsh-content-font-size, 14px)', lineHeight: 'calc(24px + var(--dsh-content-font-delta, 0px))', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
      historyAssistantText: { width: '100%', minWidth: 0, color: 'var(--dsw-alias-label-primary)', fontSize: 'var(--dsh-content-font-size, 14px)', lineHeight: 'calc(24px + var(--dsh-content-font-delta, 0px))', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
      historyPartial: { padding: '2px 0 8px', color: 'var(--dsw-alias-label-tertiary)', fontSize: 'var(--dsh-content-font-size-secondary, 13px)', lineHeight: 'calc(18px + var(--dsh-content-font-delta-secondary, 0px))' },
      historyLoadBar: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, width: '100%', maxWidth: 748, margin: '0 auto', padding: '10px 24px 0', boxSizing: 'border-box' },
      conversationComposer: { flex: 'none', width: '100%', boxSizing: 'border-box', padding: '12px 24px 16px', borderTop: '0.5px solid var(--dsw-alias-border-l3)' },
      conversationComposerInner: { width: '100%', maxWidth: 'calc(var(--dsh-chat-content-width, 748px) + 16px)', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 8 },
      conversationComposerBox: { display: 'flex', flexDirection: 'column', gap: 8, padding: 12, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 'var(--dsw-radius-lg, 16px)', background: 'var(--dsw-alias-bg-layer-1)' },
      conversationInput: { boxSizing: 'border-box', width: '100%', minHeight: 64, maxHeight: 180, padding: '4px 2px', border: 0, borderRadius: 'var(--dsw-radius-md, 8px)', resize: 'vertical', background: 'transparent', color: 'var(--dsw-alias-label-primary)', font: 'inherit', fontSize: 'var(--dsh-content-font-size, 14px)', lineHeight: 'calc(24px + var(--dsh-content-font-delta, 0px))' },
      fileGrid: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(47px, 15%) minmax(86px, 30%)', alignItems: 'center', gap: 8, paddingInline: 8, boxSizing: 'border-box' },
      fileMeta: { fontSize: 12, lineHeight: 1.5, fontVariantNumeric: 'tabular-nums', color: 'var(--dsw-alias-label-secondary)' },
      message: { padding: 12, borderRadius: 9, background: 'var(--dsw-alias-bg-layer-2)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 13, lineHeight: 1.6 },
      code: { overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 12 },
    }

    function callControl(action, fields, signal) {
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
      })
    }

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    const permissionLabels = { edit: 'writeAccess', newConversation: 'allowNewConversation', chat: 'allowChat', changeModel: 'allowChangeModel', reasoning: 'allowReasoning' }
    const ownerPermissions = { edit: true, newConversation: true, chat: true, changeModel: true, reasoning: true }
    const roomPermissions = permissions => Object.fromEntries(Object.keys(permissionLabels).map(key => [key, permissions?.[key] === true]))
    const list = value => Array.isArray(value) ? value : []
    const noopSubscribe = () => () => {}
    const roomRows = state => [
      ...state.hosted.map(share => ({ ...share, role: 'owner', state: share.paused ? 'paused' : 'approved', permissions: ownerPermissions })),
      ...state.joined.map(share => ({ ...share, role: 'collaborator', permissions: roomPermissions(share.permissions) })),
    ]
    const findRoom = (state, id) => roomRows(state).find(room => room.id === id)

    function roomStore() {
      let snapshot = { listening: null, hosted: [], joined: [], requests: [], devices: [], prompts: [], readMarks: [], error: '' }
      let navigation = { shareId: null, view: 'setup' }
      let indexes = new Map()
      const history = new Map()
      const indexLoads = new Map()
      const stateListeners = new Set(), navigationListeners = new Set(), indexListeners = new Set()
      let timer, pending, revision = 0, disposed = false
      const notify = listeners => { for (const notifyOne of listeners) notifyOne() }
      const subscribe = (listeners, listener) => { listeners.add(listener); return () => listeners.delete(listener) }
      const setIndex = (id, entry) => { indexes = new Map(indexes).set(id, entry); notify(indexListeners) }
      const canRead = id => !snapshot.error && findRoom(snapshot, id)?.state === 'approved'
      const revisionFor = id => findRoom(snapshot, id)?.catalogRevision
      const historyBytes = page => list(page.messages).reduce((total, item) => total + String(item?.text ?? '').length * 3, 0)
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
        for (const [key, page] of history) if (page.shareId === id) history.delete(key)
      }
      const applyState = next => {
        snapshot = next
        for (const id of new Set([...indexes.keys(), ...Array.from(history.values(), item => item.shareId)])) {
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
            readMarks: list(data?.readMarks), error: '' })
        }).catch(error => {
          if (disposed || stamp !== revision) return
          applyState({ ...snapshot, error: messageOf(error) })
        }).finally(() => { if (pending === job) pending = undefined })
        pending = job
        return job
      }
      function subscribeState(listener) {
        const unsubscribe = subscribe(stateListeners, listener)
        if (stateListeners.size === 1) {
          void refresh()
          timer = window.setInterval(() => { void refresh() }, 3000)
        }
        return () => { unsubscribe(); if (!stateListeners.size) { window.clearInterval(timer); timer = undefined } }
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
          const visible = new Set(items.map(item => item.id))
          for (const [key, item] of history) {
            if (item.shareId === id) {
              if (visible.has(item.page.id)) item.revision = revision
              else history.delete(key)
            }
          }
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
      async function readConversation(shareId, conversationId, cursor, retry = true, native = false, signal) {
        signal?.throwIfAborted()
        if (!canRead(shareId)) return null
        const key = JSON.stringify([shareId, conversationId, cursor ?? null, native])
        const cached = history.get(key)
        const revision = revisionFor(shareId)
        if (cached && revision !== undefined && cached.revision === revision) {
          history.delete(key)
          history.set(key, cached)
          return cached.page
        }
        let page
        try {
          page = await callControl('conversation', { shareId, conversationId, ...(cursor == null ? {} : { cursor }), ...(native ? { native: true } : {}) }, signal)
        } catch (error) {
          invalidateIfDenied(shareId, error)
          throw error
        }
        signal?.throwIfAborted()
        if (disposed || !canRead(shareId)) return null
        if (page?.history === true && revisionFor(shareId) !== revision) {
          if (!native && (navigation.shareId !== shareId || navigation.conversationId !== conversationId)) return null
          if (retry) return readConversation(shareId, conversationId, cursor, false, native, signal)
          throw Object.assign(new Error('The conversation list changed.'), { code: 'history-reload-required' })
        }
        if (!native && page?.history === true && revision !== undefined) {
          const size = historyBytes(page)
          if (size <= 4 * 1024 * 1024) {
            history.delete(key)
            history.set(key, { shareId, page, revision, size })
            let total = Array.from(history.values()).reduce((sum, item) => sum + item.size, 0)
            while (history.size > 96 || total > 4 * 1024 * 1024) {
              const oldest = history.keys().next().value
              total -= history.get(oldest).size
              history.delete(oldest)
            }
          }
        }
        return page
      }
      return {
        getState: () => snapshot, subscribeState, refresh,
        getNavigation: () => navigation, subscribeNavigation: listener => subscribe(navigationListeners, listener),
        navigate(value) { navigation = value; notify(navigationListeners) },
        getIndexes: () => indexes, subscribeIndexes: listener => subscribe(indexListeners, listener),
        canRead, readIndex, loadIndex, readConversation,
        readNativeConversation: (shareId, conversationId, cursor, signal) => readConversation(shareId, conversationId, cursor, true, true, signal),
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
          history.clear()
          indexes.clear()
          indexLoads.clear()
          stateListeners.clear()
          navigationListeners.clear()
          indexListeners.clear()
        },
      }
    }
    const rooms = roomStore()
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

    function toggleDebug() {
      setDebugOn(!debugOn)
      if (debugOn) logDebug('debug', { on: true })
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
      const filled = !disabled && (pressed ?? (tone === 'primary'))
      const variant = disabled ? (tone === 'quiet' ? styles.quietDisabledButton : styles.disabledButton) : filled ? styles.primaryButton : tone === 'danger' ? styles.dangerButton : tone === 'quiet' ? styles.quietButton : null
      const hover = filled ? 'var(--dsw-alias-button-primary-hover)' : 'var(--dsw-alias-interactive-bg-hover)'
      const resting = variant?.backgroundColor ?? styles.button.backgroundColor
      return h('button', {
        type, title, disabled: !!disabled, 'aria-pressed': pressed,
        onClick,
        onMouseEnter: event => { if (!disabled) event.currentTarget.style.backgroundColor = hover },
        onMouseLeave: event => { event.currentTarget.style.backgroundColor = resting },
        onFocus: event => { if (!disabled) event.currentTarget.style.backgroundColor = hover },
        onBlur: event => { event.currentTarget.style.backgroundColor = resting },
        style: { ...styles.button, ...variant, ...(small ? styles.smallButton : null) },
      }, children)
    }

    function Field({ label, value, onChange, placeholder, type = 'text', min, max, style }) {
      return h('label', { style: { ...styles.label, ...style } },
        h('span', null, label),
        h('input', { type, value: value ?? '', placeholder, min, max, onChange: event => onChange(event.target.value), style: styles.input }),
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

    function WorkspaceActions({ title, t, disabled, onFolder, children }) {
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
        style: { position: 'relative', flex: 'none' },
        onBlur: event => { if (!event.currentTarget.contains(event.relatedTarget)) close() },
        onKeyDown: event => {
          if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true) }
          else if (open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); action.current?.focus() }
        },
      },
      h('div', { style: { display: 'flex', alignItems: 'center' } }, children,
        h('button', { ref: trigger, type: 'button', disabled, 'aria-label': label, 'aria-expanded': open && !disabled, 'aria-haspopup': 'menu', title: label,
          style: { ...compactRow, width: 28, flex: 'none', justifyContent: 'center', color: 'var(--dsw-alias-label-secondary)' },
          onKeyDown: event => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true) } },
          onClick: () => setOpen(value => !value) }, '⋯')),
      open && !disabled ? h('div', { role: 'menu', 'aria-label': label, style: { margin: '0 4px 4px 14px',
        padding: 4, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, background: 'var(--dsw-alias-bg-layer-1)' } },
      h('button', { ref: action, type: 'button', role: 'menuitem', style: { ...compactRow, whiteSpace: 'nowrap' }, onClick: () => { close(); onFolder() } },
        h(Icon, { kind: 'folder', size: 14 }), t('viewFolder'))) : null)
    }

    function SharedSidebar({ t, wide, openNavigation, createConversation }) {
      const [open, setOpen] = useState(false)
      const [expanded, setExpanded] = useState({})
      const watching = wide && open
      const snapshot = useSyncExternalStore(watching ? rooms.subscribeState : noopSubscribe, rooms.getState)
      const indexes = useSyncExternalStore(watching ? rooms.subscribeIndexes : noopSubscribe, rooms.getIndexes)
      const nav = useSyncExternalStore(rooms.subscribeNavigation, rooms.getNavigation)
      // The owner manages shares from the room view; the tree lists joined rooms only.
      const rows = roomRows(snapshot).filter(room => room.role !== 'owner')
      const expansionKey = JSON.stringify(rows.filter(room => expanded[room.id] && rooms.canRead(room.id)).map(room => [room.id, room.catalogRevision]))
      useEffect(() => {
        if (!watching) return
        for (const [id] of JSON.parse(expansionKey)) void rooms.loadIndex(id)
      }, [watching, expansionKey])
      const go = (room, view, conversationId) => openNavigation({ shareId: room?.id ?? null, view, conversationId })
      if (!wide) return h('button', { type: 'button', style: { ...compactRow, width: 36, justifyContent: 'center' }, 'aria-label': t('navLabel'), title: t('navLabel'),
        onClick: () => go(null, 'room') }, h(SidebarIcon, { size: 16 }))
      return h('section', { 'aria-label': t('navLabel'), style: { boxSizing: 'border-box', flex: '1 1 auto', minWidth: 0, padding: '4px 8px' } },
        h('button', { type: 'button', style: compactRow, 'aria-expanded': open, onClick: () => setOpen(value => !value) },
          h('span', { 'aria-hidden': true }, open ? '⌄' : '›'), h(SidebarIcon, { size: 15 }), h('span', { style: truncate }, t('navLabel'))),
        open ? h('div', { style: { paddingInline: 4, maxHeight: 'min(220px, 32vh)', overflowY: 'auto', overscrollBehavior: 'contain' } },
          h('button', { type: 'button', style: compactRow, onClick: () => go(findRoom(snapshot, nav.shareId), 'room') }, h(Icon, { kind: 'people', size: 15 }), t('room')),
          snapshot.error ? h('div', { style: styles.subtle, role: 'status' }, snapshot.error) : null,
          !rows.length ? h('div', { style: { ...styles.subtle, padding: 6 } }, t('noRooms')) : null,
          ...rows.map(room => {
            const available = rooms.canRead(room.id)
            const canCreate = available && room.role !== 'owner' && room.permissions?.newConversation === true
            const shown = available && !!expanded[room.id]
            const index = rooms.readIndex(indexes, room.id)
            return h('div', { key: room.id },
              h(WorkspaceActions, { title: room.title, t, disabled: !available, onFolder: () => go(room, 'files') },
                h('button', { type: 'button', style: { ...compactRow, minWidth: 0 }, 'aria-expanded': available ? shown : undefined,
                  onClick: () => available ? setExpanded(previous => ({ ...previous, [room.id]: !shown })) : go(room, 'room'), title: room.title },
                  h('span', { 'aria-hidden': true }, shown ? '⌄' : '›'), h(Icon, { kind: 'folder', size: 14 }), h('span', { style: truncate }, room.title || room.id),
                  room.paused ? h('span', { style: { ...styles.subtle, flexShrink: 0 } }, t('statusPaused')) : null)),
              shown ? h('ul', { style: { padding: '0 0 0 14px', margin: 0, listStyle: 'none' } },
                index?.loading ? h('li', { style: styles.subtle, role: 'status' }, t('loading')) : null,
                index?.error ? h('li', { style: styles.subtle }, h('button', { type: 'button', title: index.error, style: compactRow, onClick: () => { void rooms.loadIndex(room.id, true) } }, t('reload'))) : null,
                canCreate ? h('li', null, h('button', { type: 'button', style: compactRow, onClick: () => { void createConversation(room.id) } },
                  h('span', { 'aria-hidden': true }, '+'), h('span', { style: truncate }, t('newConversation')))) : null,
                index?.items?.length === 0 ? h('li', { style: styles.subtle }, t('conversationsEmpty')) : null,
                ...list(index?.items).map(item => h('li', { key: item.id }, h('button', { type: 'button',
                  'aria-current': nav.shareId === room.id && nav.conversationId === item.id ? 'page' : undefined,
                  style: { ...compactRow, ...(nav.shareId === room.id && nav.conversationId === item.id ? styles.selectedTab : null) },
                  title: item.history ? `${item.title} · ${t('historySnapshot')}` : item.title, onClick: () => go(room, 'conversations', item.id) },
                h(Icon, { kind: 'file', size: 14 }), h('span', { style: truncate }, item.title || item.id))))) : null)
          })) : null)
    }

    function SharedRowBadge({ sessionId, useWorkspaces, t }) {
      const snapshot = useSyncExternalStore(rooms.subscribeState, rooms.getState)
      const workspaces = useWorkspaces(state => state)
      const raw = workspaces?.workspaces ?? workspaces?.items ?? []
      const list = Array.isArray(raw) ? raw : Object.values(raw ?? {})
      const workspaceId = list.find(item => Array.isArray(item?.sessionIds) && item.sessionIds.includes(sessionId))?.id
      const shared = snapshot.hosted.some(share => Array.isArray(share.sessionIds) && share.sessionIds.length > 0
        ? share.sessionIds.includes(sessionId)
        : share.workspaceId !== undefined && share.workspaceId === workspaceId)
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

    function ConversationMessage({ t, role, children }) {
      const isUser = role === 'user'
      return h('div', {
        role: 'group', 'aria-label': t(isUser ? 'historyUser' : 'historyAssistant'),
        style: { ...styles.historyMessageRow, ...(isUser ? styles.historyUserRow : styles.historyAssistantRow) },
      }, h('div', { style: isUser ? styles.historyUserBubble : styles.historyAssistantText }, children))
    }

    function MainPanel({ t, openNavigation, nativeCapable }) {
      const snapshot = useSyncExternalStore(rooms.subscribeState, rooms.getState)
      const debugEnabled = useSyncExternalStore(subscribeDebug, () => debugOn)
      const nav = useSyncExternalStore(rooms.subscribeNavigation, rooms.getNavigation)
      const indexes = useSyncExternalStore(rooms.subscribeIndexes, rooms.getIndexes)
      const activeShare = findRoom(snapshot, nav.shareId)
      const readable = rooms.canRead(nav.shareId)
      const shareView = nav.view
      const activeIndex = rooms.readIndex(indexes, nav.shareId)
      const conversationList = list(activeIndex?.items)
      const stateError = snapshot.error
      const [workspaces, setWorkspaces] = useState([])
      const [workspaceError, setWorkspaceError] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [tab, setTab] = useState('manage')
      const [port, setPort] = useState('47821')
      const [hostMode, setHostMode] = useState('tailscale')
      const [interfaces, setInterfaces] = useState([])
      const [interfaceError, setInterfaceError] = useState('')
      const [scanningInterfaces, setScanningInterfaces] = useState(false)
      const [hostAddress, setHostAddress] = useState('')
      const [joinAddress, setJoinAddress] = useState('')
      const [workspaceId, setWorkspaceId] = useState('')
      const [inviteByShare, setInviteByShare] = useState({})
      const [joinInvite, setJoinInvite] = useState('')
      const [joinLabel, setJoinLabel] = useState('')
      const [stopConfirm, setStopConfirm] = useState('')
      const [autoApprovalTargetId, setAutoApprovalTargetId] = useState(null)
      const autoApprovalTarget = readable && shareView === 'room' && activeShare?.role === 'owner'
        ? snapshot.devices.find(device => device.id === autoApprovalTargetId && device.shareId === nav.shareId && !device.autoApprove)
        : undefined
      const directoryLocale = t('formatLocale') === 'zh-CN' ? 'zh-CN' : 'en'
      const fileFormat = useMemo(() => ({
        number: new Intl.NumberFormat(directoryLocale, { maximumFractionDigits: 1 }),
        date: new Intl.DateTimeFormat(directoryLocale, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
      }), [directoryLocale])
      const [filePath, setFilePath] = useState('')
      const [fileEntries, setFileEntries] = useState([])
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
      const [activeConversation, setActiveConversation] = useState(null)
      const conversationLoad = useRef(0)
      const [newConversationTitle, setNewConversationTitle] = useState('')
      const [promptDraft, setPromptDraft] = useState('')
      const [models, setModels] = useState(null)
      const [modelId, setModelId] = useState('')
      const [guestRoster, setGuestRoster] = useState(null)
      const viewGeneration = useRef(0)
      const overlayInvite = /^dshshare[23]:/.test(joinInvite.trim())
      const roomNeedsInterfaces = !!(activeShare && shareView === 'room' && activeShare.mode === 'overlay' && (activeShare.paused || activeShare.state === 'offline'))

      async function refreshInterfaces() {
        if (scanningInterfaces) return
        setScanningInterfaces(true)
        setInterfaceError('')
        try {
          const listed = await callControl('interfaces')
          const available = Array.isArray(listed) ? listed.filter(item => item && typeof item.address === 'string' && typeof item.name === 'string') : []
          setInterfaces(available)
          setHostAddress(address => available.some(item => item.address === address) ? address : '')
          setJoinAddress(address => available.some(item => item.address === address) ? address : '')
          if (!available.length) setInterfaceError(t('interfacesUnavailable'))
        } catch (interfaceLoadError) {
          setInterfaces([])
          setHostAddress('')
          setJoinAddress('')
          setInterfaceError(messageOf(interfaceLoadError))
        } finally {
          setScanningInterfaces(false)
        }
      }

      const isListening = !!snapshot.listening
      useEffect(() => {
        let current = true
        if (!isListening || nav.view !== 'setup' || tab !== 'manage') return
        callControl('workspaces').then(result => {
          if (current) { setWorkspaces(list(result)); setWorkspaceError('') }
        }).catch(error => { if (current) setWorkspaceError(messageOf(error)) })
        return () => { current = false }
      }, [isListening, nav.view, tab])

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
        if (hostMode === 'overlay' || overlayInvite || roomNeedsInterfaces) void refreshInterfaces()
      }, [hostMode, overlayInvite, roomNeedsInterfaces, nav.shareId])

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

      async function copyInvite(value) {
        try {
          await navigator.clipboard.writeText(value)
          setNotice(t('inviteCopied'))
          setError('')
        } catch {
          setError(t('copyFailed'))
        }
      }

      function showShare(share, view, conversationId) {
        openNavigation({ shareId: share?.id ?? null, view, conversationId })
      }

      useEffect(() => {
        viewGeneration.current++
        setAutoApprovalTargetId(null)
        setStopConfirm('')
        setError('')
        setFilePath('')
        setFileEntries([])
        setFileLoadFailed(false)
        setFileDraft('')
        setNewFileName('')
        setOpenFile(null)
        setActiveConversation(null)
        setPromptDraft('')
        setModels(null)
        setModelId('')
        if (readable && shareView === 'files') void loadFiles(nav.shareId, '', { initial: true })
        return () => { viewGeneration.current++ }
      }, [nav.shareId, shareView, readable])

      useEffect(() => {
        if (readable && shareView === 'conversations') void rooms.loadIndex(nav.shareId)
      }, [nav.shareId, shareView, readable, activeShare?.catalogRevision])

      useEffect(() => {
        if (!readable || shareView !== 'conversations' || !nav.conversationId) return
        setPromptDraft('')
        setModels(null)
        setModelId('')
        void loadConversation(nav.shareId, nav.conversationId)
      }, [nav.shareId, shareView, readable, nav.conversationId])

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
          setFilePath(path)
          if (!preserveFile) setOpenFile(null)
          return true
        } catch (loadError) {
          rooms.invalidateIfDenied(shareId, loadError)
          if (!isCurrentView(generation, shareId)) return
          setError(messageOf(loadError))
          if (initial || path === filePath) {
            setFileEntries([])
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

      async function loadConversation(shareId, conversationId) {
        const generation = viewGeneration.current
        setBusy(true)
        setError('')
        const isCurrent = () => isCurrentView(generation, shareId) && rooms.getNavigation().conversationId === conversationId
        try {
          const page = await rooms.readConversation(shareId, conversationId)
          if (!isCurrent() || !page) return
          setActiveConversation({ ...page, shareId, load: ++conversationLoad.current, messages: list(page.messages) })
        } catch (loadError) {
          if (isCurrent()) {
            if ([403, 404].includes(loadError.status)) setActiveConversation(null)
            setError(loadError.code === 'history-reload-required' ? t('historyReloadRequired') : messageOf(loadError))
          }
        } finally {
          setBusy(false)
        }
      }

      function overlayInterfaceOptions() {
        return interfaces.map(item => ({
          id: item.address,
          title: `${item.name} · ${item.kind || 'virtual'} · ${item.address}`,
        }))
      }

      function handleStart() {
        const value = port.trim()
        if (value && (!/^\d+$/.test(value) || Number(value) < 1024 || Number(value) > 65535)) {
          setError(t('actionFailed', { error: t('invalidPortRange') }))
          return
        }
        if (hostMode === 'overlay' && !interfaces.some(item => item.address === hostAddress)) {
          setError(t('selectOverlayAddress'))
          return
        }
        void perform('start', {
          mode: hostMode,
          ...(hostMode === 'overlay' ? { address: hostAddress } : {}),
          ...(value ? { port: Number(value) } : {}),
        })
      }

      function handleShare() {
        if (!snapshot.listening) { setError(t('noListenerForShare')); return }
        if (!workspaceId) { setError(t('noWorkspace')); return }
        const saved = snapshot.hosted.find(share => share.paused && share.workspaceId === workspaceId)
        if (saved) { showShare(saved, 'room'); return }
        void perform('share', { workspaceId }, result => {
          if (result?.id) {
            rooms.upsertHosted(result)
            if (result.invite) setInviteByShare(previous => ({ ...previous, [result.id]: result.invite }))
            showShare(result, 'room')
          }
          setNotice(t('shareReady'))
        })
      }

      function handleJoin() {
        if (!joinInvite.trim()) { setError(t('noInvite')); return }
        if (!joinLabel.trim()) { setError(t('noLabel')); return }
        if (overlayInvite && !interfaces.some(item => item.address === joinAddress)) {
          setError(t('selectOverlayAddress'))
          return
        }
        void perform('join', {
          invite: joinInvite.trim(),
          label: joinLabel.trim(),
          ...(overlayInvite ? { address: joinAddress } : {}),
        }, result => {
          setJoinInvite('')
          if (result?.id) { rooms.upsertJoined(result); showShare(result, 'room') }
          setNotice(statusLabel(t, result?.state || 'pending'))
        })
      }

      function submitNewConversation() {
        if (!readable || !activeShare.permissions.newConversation) return
        if (!newConversationTitle.trim()) { setError(t('noConversationTitle')); return }
        void perform('newConversation', { shareId: activeShare.id, title: newConversationTitle.trim() }, result => {
          setNewConversationTitle('')
          if (result?.id && rooms.getNavigation().shareId === activeShare.id) {
            void rooms.loadIndex(activeShare.id, true)
            showShare(activeShare, 'conversations', result.id)
          }
        })
      }

      function submitPrompt() {
        if (!readable || activeShare.role !== 'collaborator' || activeConversation?.history || activeConversation?.id !== nav.conversationId) return
        if (!activeConversation?.id || !promptDraft.trim()) { setError(t('noPrompt')); return }
        void perform('submitPrompt', { shareId: activeShare.id, conversationId: activeConversation.id, text: promptDraft.trim() }, result => {
          setPromptDraft('')
          setNotice(t(result?.status === 'sent' ? 'autoPromptSent' : 'promptAwaitingApproval'))
        })
      }

      async function loadModels() {
        if (!readable || !activeShare.permissions.changeModel || !activeConversation || activeConversation.history || activeConversation.id !== nav.conversationId) return
        const generation = viewGeneration.current, shareId = activeShare.id, conversationId = activeConversation.id
        setBusy(true)
        setError('')
        try {
          const result = await callControl('models', { shareId, conversationId })
          if (isCurrentView(generation, shareId) && rooms.getNavigation().conversationId === conversationId) {
            setModels(list(result).map(model => ({ id: model.id, title: model.label || model.id })))
          }
        } catch (error) {
          rooms.invalidateIfDenied(shareId, error)
          if (isCurrentView(generation, shareId)) setError(messageOf(error))
        } finally { setBusy(false) }
      }

      function submitModel() {
        if (!readable || !activeShare.permissions.changeModel || !activeConversation || activeConversation.history || activeConversation.id !== nav.conversationId || !modelId) return
        void perform('changeModel', { shareId: activeShare.id, conversationId: activeConversation.id, modelId }, () => {
          setModels(null)
          setModelId('')
          setNotice(t('modelChanged'))
        })
      }

      function clearInvite(shareId) {
        setInviteByShare(previous => { const next = { ...previous }; delete next[shareId]; return next })
      }

      function removeRoom(shareId) {
        rooms.remove(shareId)
        clearInvite(shareId)
        if (rooms.getNavigation().shareId === shareId) showShare(null, 'setup')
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

      function renderHosted() {
        if (!snapshot.hosted.length) return h('div', { style: { ...styles.card, ...styles.muted } }, t('hostedEmpty'))
        return h('div', { style: styles.stack }, snapshot.hosted.map(share => {
          const invite = share.paused ? null : inviteByShare[share.id]
          return h('article', { key: share.id, style: styles.card },
            h('div', { style: styles.spread },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 } }, h(Icon, { kind: 'folder' }), h('strong', { style: { fontSize: 14, fontWeight: 500, overflowWrap: 'anywhere' } }, share.title)),
              h(Badge, { tone: share.paused ? 'warning' : 'success' }, t(share.paused ? 'statusPaused' : 'roleOwner')),
            ),
            invite ? h('div', { style: styles.stack },
              h('span', { style: styles.subtle }, t('invite')),
              h('div', { style: styles.row },
                h('code', { style: { ...styles.code, flex: '1 1 300px', padding: '8px 10px', borderRadius: 7, background: 'var(--dsw-alias-bg-layer-2)' } }, invite),
                h(Button, { small: true, disabled: busy, onClick: () => { void copyInvite(invite) } }, t('copyInvite')),
              ),
            ) : null,
            h('div', { style: styles.row },
              h(Button, { small: true, disabled: busy, onClick: () => showShare(share, 'room') }, t('enterRoom')),
              !share.paused ? h(Button, { small: true, disabled: busy || !!stateError, onClick: () => pauseRoom(share) }, t('pauseSharing')) : null,
              renderDeleteRoom(share),
            ),
          )
        }))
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

      function renderManageTab() {
        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 20 } },
          h(Section, { title: t('corePatchTitle') },
            h('div', { style: styles.card },
              h('div', { style: styles.muted }, t('corePatchHint')),
              h('div', { style: styles.row },
                h(Button, { tone: 'primary', disabled: busy, onClick: () => {
                  void perform('installCorePatch', {}, result => setNotice(t('corePatchDone', { count: result?.installed ?? 0 })))
                } }, t('corePatchInstall')),
              ),
            ),
          ),
          h(Section, { title: t('listener') },
            h('div', { style: styles.card },
              h('div', { style: styles.spread },
                h('div', { style: styles.stack },
                  h(Badge, { tone: snapshot.listening ? 'success' : 'neutral' }, snapshot.listening ? t('listenerOnline') : t('listenerOffline')),
                  snapshot.listening ? h('div', { style: styles.stack },
                    h('span', { style: styles.muted }, `${t('connectionMode')}: ${snapshot.listening.mode === 'overlay' ? t('modeOverlay') : t('modeTailscale')}`),
                    h('span', { style: styles.muted }, `${t('listenerAddress')}: ${snapshot.listening.address || ''}:${snapshot.listening.port || ''}`),
                  ) : null,
                ),
                snapshot.listening
                  ? h(Button, { disabled: busy, onClick: () => { void perform('stop', {}, () => { setHostMode('tailscale'); setHostAddress(''); setInviteByShare({}) }) } }, t('stopListener'))
                  : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 280 } },
                      h('span', { style: styles.muted }, t('connectionMode')),
                      h('div', { style: styles.row },
                        h(Button, { pressed: hostMode === 'tailscale', disabled: busy, onClick: () => setHostMode('tailscale') }, t('modeTailscale')),
                        h(Button, { pressed: hostMode === 'overlay', disabled: busy, onClick: () => setHostMode('overlay') }, t('modeOverlay')),
                        h(Button, { disabled: true, title: t('modeUnavailable') }, t('modeCustomServer')),
                      ),
                      hostMode === 'overlay' ? h(React.Fragment, null,
                        h('div', { style: styles.warning }, t('overlayInstructions')),
                        h('div', { style: styles.row },
                          h(SelectField, { label: t('interfaceField'), value: hostAddress, options: overlayInterfaceOptions(), onChange: setHostAddress, placeholder: t('chooseInterface'), disabled: busy }),
                          h(Button, { small: true, disabled: busy || scanningInterfaces, onClick: () => { void refreshInterfaces() } }, scanningInterfaces ? t('loading') : t('refreshInterfaces')),
                        ),
                        interfaceError ? h('div', { style: styles.subtle, role: 'status' }, interfaceError) : null,
                      ) : h('div', { style: styles.subtle }, t('tailscaleInstructions')),
                      h('div', { style: { display: 'flex', alignItems: 'end', flexWrap: 'wrap', gap: 10 } },
                        h(Field, { label: t('port'), value: port, onChange: setPort, placeholder: '47821', type: 'number', min: 1024, max: 65535, style: { minWidth: 160 } }),
                        h(Button, { tone: 'primary', disabled: busy || (hostMode === 'overlay' && (scanningInterfaces || !hostAddress)), onClick: handleStart }, t('startListener')),
                      ),
                    ),
              ),
            ),
          ),
          h(Section, { title: t('hostedTitle') },
            h('div', { style: styles.card },
              h('div', { style: styles.row },
                h(SelectField, { label: t('workspaceToShare'), value: workspaceId, options: workspaces, onChange: setWorkspaceId, placeholder: t('chooseWorkspace'), disabled: busy || !snapshot.listening }),
                h(Button, { tone: 'primary', disabled: busy || !snapshot.listening || !workspaceId, onClick: handleShare }, t('shareWorkspace')),
              ),
              h('p', { style: { ...styles.subtle, margin: 0 } }, t('historyShareNotice')),
              workspaceError ? h('div', { style: styles.error, role: 'alert' }, workspaceError) : null,
              !workspaces.length && snapshot.listening ? h('div', { style: styles.muted }, t('noWorkspaces')) : null,
            ),
            renderHosted(),
          ),

        )
      }

      function renderJoined() {
        if (!snapshot.joined.length) return h('div', { style: { ...styles.card, ...styles.muted } }, t('joinedEmpty'))
        return h('div', { style: styles.stack }, snapshot.joined.map(joined => {
          const status = joined.state || 'offline'
          const errorText = joined.identityMismatch ? t('hostIdentityMismatch') : joined.error ? t('pairingError', { error: joined.error }) : ''
          const share = { id: joined.id, title: joined.title, role: 'collaborator', writable: !!joined.writable }
          return h('article', { key: joined.id, style: styles.card },
            h('div', { style: styles.spread },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 } }, h(Icon, { kind: 'folder' }), h('strong', { style: { fontSize: 14, fontWeight: 500, overflowWrap: 'anywhere' } }, joined.title || joined.id)),
              h(Badge, { tone: statusTone(status) }, statusLabel(t, status)),
            ),
            joined.writable ? h('span', { style: styles.subtle }, t('writable')) : null,
            errorText ? h('div', { style: styles.error, role: 'alert' }, errorText) : null,
            h('div', { style: styles.row },
              h(Button, { small: true, disabled: busy || status !== 'approved', onClick: () => showShare(share, 'files') }, t('openFiles')),
              h(Button, { small: true, disabled: busy, onClick: () => showShare(share, 'room') }, t('enterRoom')),
              h(Button, { small: true, tone: 'danger', disabled: busy, onClick: () => { void perform('leave', { shareId: joined.id }, () => removeRoom(joined.id)) } }, t('leave')),
            ),
          )
        }))
      }

      function renderJoinTab() {
        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 20 } },
          h(Section, { title: t('joinHeading') },
            h('div', { style: styles.card },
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
              h('div', { style: styles.warning }, t('aiApprovalWarning')),
              h('div', { style: styles.row }, h(Button, { tone: 'primary', disabled: busy || (overlayInvite && (scanningInterfaces || !joinAddress)), onClick: handleJoin }, t('join'))),
            ),
          ),
          h(Section, { title: t('joinedTitle') }, renderJoined()),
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
        const invite = owner && readable ? inviteByShare[activeShare.id] : null
        const endpointError = !owner && (activeShare.identityMismatch ? t('hostIdentityMismatch') : activeShare.error ? t('pairingError', { error: activeShare.error }) : '')
        const editingEndpoint = !owner && activeShare.state === 'offline' && activeShare.canUpdateEndpoint === true
        return h(Section, { title: t('room') },
          h('article', { style: styles.card },
            h('div', { style: styles.spread }, h('strong', null, activeShare.title || activeShare.id),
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
              h(Button, { small: true, disabled: busy, onClick: () => { setTab(owner ? 'manage' : 'join'); showShare(null, 'setup') } }, t('closeDetail')),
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
                h(Badge, { tone: member.online ? 'success' : 'neutral' }, t(member.online ? 'memberOnline' : 'memberOffline')))),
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
                  h('div', { style: { ...styles.fileGrid, ...styles.fileMeta, paddingBlock: 4, borderBottom: '1px solid var(--dsw-alias-border-l2)' } },
                    h('span', null, t('fileNameColumn')), h('span', null, t('fileSizeColumn')), h('span', null, t('fileModifiedColumn'))),
                  fileEntries.map(entry => {
                  const isFile = entry.kind === 'file'
                  const nextPath = filePath ? `${filePath.replace(/\/$/, '')}/${entry.name}` : entry.name
                  const modified = typeof entry.mtimeMs === 'number' ? new Date(entry.mtimeMs) : null
                  return h('button', {
                    key: `${entry.kind}:${entry.name}`, type: 'button', style: { ...styles.treeButton, ...styles.fileGrid }, disabled: busy,
                    onMouseEnter: event => { event.currentTarget.style.backgroundColor = 'var(--dsw-alias-interactive-bg-hover)' },
                    onMouseLeave: event => { event.currentTarget.style.backgroundColor = 'transparent' },
                    onClick: () => { if (isFile) void readFile(activeShare.id, nextPath); else void loadFiles(activeShare.id, nextPath) },
                  },
                    h('span', { style: { ...styles.row, flexWrap: 'nowrap', minWidth: 0, gap: 8 } }, h(Icon, { kind: isFile ? 'file' : 'folder' }),
                      h('span', { title: entry.name, style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, entry.name)),
                    h('span', { style: styles.fileMeta, title: isFile && Number.isFinite(entry.size) ? `${fileFormat.number.format(entry.size)} B` : undefined }, formatSize(entry.size)),
                    h('span', { style: styles.fileMeta }, modified && Number.isFinite(modified.getTime()) ? h('time', { dateTime: modified.toISOString() }, fileFormat.date.format(modified)) : '—'),
                  )
                }))
              : h('div', { style: styles.muted }, t(fileLoadFailed ? 'directoryLoadFailed' : busy ? 'loading' : 'emptyFolder')),
          ),
          openFile ? h('section', { ref: fileEditor, tabIndex: -1, 'aria-label': openFile.path, style: styles.card },
            h('div', { style: styles.spread }, h('h3', { style: styles.sectionHeading }, t('fileHeading')), h('code', { style: styles.code }, openFile.path)),
            h(TextArea, { label: t('fileText'), value: fileDraft, onChange: setFileDraft, rows: 14, readOnly: !canEdit }),
            canEdit ? h('div', { style: styles.row }, h(Button, { tone: 'primary', disabled: busy || fileDraft === openFile.text, onClick: saveOpenFile }, t('saveFile'))) : h('span', { style: styles.subtle }, t('readOnly')),
          ) : null,
        )
      }

      function renderConversationView() {
        if (!readable) return null
        const isCollaborator = activeShare.role === 'collaborator'
        const index = activeIndex
        const inConversation = !!nav.conversationId
        const selected = conversationList.find(item => item.id === nav.conversationId)
        const conversation = activeConversation?.shareId === nav.shareId && activeConversation?.id === nav.conversationId && conversationList.some(item => item.id === nav.conversationId)
          ? activeConversation : null
        const title = conversation?.title || selected?.title || t('conversationsHeading')
        const modelControls = conversation && !conversation.history && activeShare.permissions.changeModel
          ? models === null
            ? h(Button, { small: true, disabled: busy, onClick: () => { void loadModels() } }, t('changeModel'))
            : models.length
              ? h('div', { style: styles.row },
                  h(SelectField, { label: t('pickModel'), value: modelId, options: models, onChange: setModelId, placeholder: t('pickModel'), disabled: busy }),
                  h(Button, { tone: 'primary', small: true, disabled: busy || !modelId, onClick: submitModel }, t('changeModel')),
                  h(Button, { small: true, disabled: busy, onClick: () => { setModels(null); setModelId('') } }, t('cancel')),
                )
              : h('span', { style: styles.subtle }, t('noModels'))
          : null
        return h('div', { style: styles.conversationBody },
          h('header', { style: styles.conversationHeader },
            inConversation ? h(Button, { tone: 'quiet', small: true, onClick: () => showShare(activeShare, 'conversations') }, t('backToConversations')) : null,
            h('div', { style: { ...styles.stack, flex: '1 1 auto', gap: 0, minWidth: 0 } },
              h('h2', { style: styles.conversationTitle }, inConversation ? title : t('conversationsHeading')),
              !inConversation ? h('span', { style: styles.subtle }, activeShare.title) : null,
            ),
            h('div', { style: styles.conversationTools },
              inConversation && conversation?.history ? h(Badge, null, t('historySnapshot')) : null,
              selected ? h(Button, { tone: 'quiet', small: true, disabled: busy, onClick: () => { void loadConversation(activeShare.id, nav.conversationId) } }, t('refreshConversation')) : null,
              h(Button, { tone: 'quiet', small: true, disabled: busy, onClick: () => showShare(activeShare, 'room') }, t('room')),
            ),
          ),
          h('div', { style: { ...styles.card, ...styles.muted }, role: 'status' }, `${t('nativeRequired')} (${nativeDiag})`),
        )
      }

      const immersiveConversation = readable && shareView === 'conversations' && !!nav.conversationId
      return h('main', { style: immersiveConversation ? styles.conversationPage : styles.page },
        h('div', { style: immersiveConversation ? { display: 'flex', flexDirection: 'column', width: '100%', height: '100%', minHeight: 0 } : styles.body },
          !immersiveConversation ? h(React.Fragment, null,
            h('header', { style: styles.header },
              h('h1', { style: styles.title }, t('title')),
              h('p', { style: styles.subtitle }, t('subtitle'),
                h('span', { style: { ...styles.subtle, marginLeft: 8, fontSize: 11 }, title: t('debugPathHint') }, `v${PLUGIN_VERSION}`)),
              h('label', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, fontSize: 12, color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer' }, title: t('debugPathHint') },
                h('input', { type: 'checkbox', checked: debugEnabled, onChange: () => toggleDebug() }),
                t('debugMode')),
            ),
            h('div', { style: styles.tabs, role: 'tablist', 'aria-label': t('title') },
              ...[['manage', t('manageTab')], ['join', t('joinTab')]].map(([id, label]) => h('button', {
                key: id, type: 'button', role: 'tab', 'aria-selected': tab === id, style: { ...styles.tab, ...(tab === id ? styles.selectedTab : null) },
                onClick: () => { setTab(id); showShare(null, 'setup'); setError('') },
              }, label)),
            ),
          ) : null,
          error || stateError || nav.error ? h('div', { style: styles.error, role: 'alert' }, t('actionFailed', { error: error || stateError || nav.error })) : null,
          notice ? h('div', { style: styles.success, role: 'status' }, notice) : null,
          !notice && nav.notice ? h('div', { style: styles.warning, role: 'status' }, nav.notice) : null,
          shareView === 'setup' ? (tab === 'manage' ? renderManageTab() : renderJoinTab())
            : !readable || shareView === 'room' ? renderRoomScreen()
              : shareView === 'files' ? renderFileBrowser() : renderConversationView(),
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
          const initial = await rooms.readNativeConversation(share.id, item.id, null, signal)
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
              const response = await rooms.readNativeConversation(share.id, item.id, cursor, readSignal)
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
        }, props => h(SharedSidebar, { ...props, openNavigation, createConversation })))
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

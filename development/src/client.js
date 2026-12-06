window.__ModuleLoader__.load({
  id: 'dsh-shared-workspaces',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useState } = React

    const NS = 'sharedWorkspaces'
    const PANEL_ID = 'dsh-shared-workspaces'
    const API_PATH = '/api/shared-workspaces/control'
    const API_MARKER = 'X-DSH-Shared-Workspaces'

    // Dynamic Client modules cannot import their bundle's JSON locale assets.
    // Keep the two UI dictionaries registered with the native locale service;
    // locale/en.json and locale/zh.json provide the bundle metadata.
    const en = {
      navLabel: 'Shared workspaces', title: 'Shared workspaces', subtitle: 'Work on a host-owned workspace through an approved connection.',
      manageTab: 'Manage', joinTab: 'Join', listener: 'Connection listener', listenerOnline: 'Listening', listenerOffline: 'Stopped',
      listenerAddress: 'Address', port: 'Port (optional)', startListener: 'Start listener', stopListener: 'Stop listener',
      connectionMode: 'Connection method', modeTailscale: 'NAT traversal', modeOverlay: 'Virtual networking', modeCustomServer: 'Custom server', modeUnavailable: 'Not available yet',
      tailscaleInstructions: 'Connect both computers to the same Tailscale network.', overlayInstructions: 'Both computers must join the same Astral or MCTier virtual network first.', interfaceField: 'Local virtual IPv4', chooseInterface: 'Choose a local virtual IPv4', refreshInterfaces: 'Refresh interfaces', interfacesUnavailable: 'No supported virtual IPv4 interfaces found. Join the same overlay network on both computers first.', selectOverlayAddress: 'Select your virtual IPv4 address first.',
      workspaceToShare: 'Workspace', chooseWorkspace: 'Choose a workspace', shareWorkspace: 'Share workspace', noWorkspaces: 'No workspaces are available.',
      hostedTitle: 'Shared workspaces', hostedEmpty: 'No workspaces are being shared.', invite: 'Invitation', copyInvite: 'Copy invitation', inviteCopied: 'Invitation copied.', copyFailed: 'Could not copy the invitation.',
      stopSharing: 'Stop sharing', confirmStopSharing: 'Stop sharing this workspace?', confirm: 'Confirm', cancel: 'Cancel',
      requestsTitle: 'Pairing requests', requestsEmpty: 'No pairing requests.', requestFrom: 'Request from {label}', approve: 'Approve', reject: 'Reject',
      devicesTitle: 'Paired devices', devicesEmpty: 'No paired devices.', deviceAt: '{label} · {address}', writeAccess: 'Allow file changes', readOnly: 'Read only', writable: 'Can edit files', revoke: 'Revoke access',
      promptsTitle: 'Prompts awaiting approval', promptsEmpty: 'No prompts are waiting for approval.', promptFrom: 'From {label}', promptText: 'Prompt', approvePrompt: 'Approve prompt', rejectPrompt: 'Reject prompt',
      aiApprovalWarning: 'Prompts are sent to the host for approval. Model tools stay disabled in shared conversations, including after approval.',
      joinHeading: 'Join a shared workspace', inviteField: 'Invitation', invitePlaceholder: 'Paste the invitation from the host', labelField: 'Your display name', labelPlaceholder: 'Name shown to the host', join: 'Request to join', joinedTitle: 'Your shared workspaces', joinedEmpty: 'You have not joined a workspace.',
      statusPending: 'Pending approval', statusApproved: 'Connected', statusRejected: 'Rejected', statusRevoked: 'Access revoked', statusOffline: 'Host offline', statusUnknown: 'Unknown status',
      pairingError: 'Connection error: {error}', leave: 'Leave workspace', openFiles: 'Browse files', openConversations: 'Discussions', ownerConversations: 'View discussions',
      filesHeading: 'Workspace files', rootFolder: 'Workspace root', parentFolder: 'Up one folder', emptyFolder: 'This folder is empty.', directoryLoadFailed: 'Could not load this folder.', newFile: 'New file', newFileName: 'File name', newFilePlaceholder: 'example.txt', fileCreated: 'File created.', invalidFileName: 'Enter a file name without path separators.',
      invalidPortRange: 'Port must be between 1024 and 65535.',
      conversationsHeading: 'Discussions', refreshConversation: 'Refresh discussion', conversationsEmpty: 'No discussions yet.', createConversation: 'New discussion', conversationTitle: 'Discussion title', conversationTitlePlaceholder: 'What are you working on?',
      selectConversation: 'Choose a discussion to view.', messagesEmpty: 'No messages yet.', promptField: 'Send a prompt for host approval', promptPlaceholder: 'Write a message for the shared discussion', sendPrompt: 'Request AI reply',
      fileHeading: 'File', fileText: 'File contents', saveFile: 'Save file', fileSaved: 'File saved.', closeDetail: 'Back to shared workspaces',
      loading: 'Loading…', reload: 'Refresh', actionFailed: 'Action failed: {error}', noListenerForShare: 'Start the listener before sharing a workspace.',
      shareReady: 'Workspace shared. Send the invitation to the collaborator.', noConversationTitle: 'Enter a discussion title.', noPrompt: 'Enter a prompt first.',
      noInvite: 'Paste an invitation first.', noLabel: 'Enter a display name first.', noWorkspace: 'Choose a workspace first.',
      modelToolsDisabled: 'Model tools are disabled for shared conversations.', workspaceAccess: 'Workspace access',
      roleOwner: 'Host', roleCollaborator: 'Collaborator', requestStatus: 'Request status',
    }
    const zh = {
      navLabel: '共享工作区', title: '共享工作区', subtitle: '通过获准的连接协作使用主电脑持有的工作区。',
      manageTab: '管理', joinTab: '加入', listener: '连接监听', listenerOnline: '正在监听', listenerOffline: '已停止',
      listenerAddress: '地址', port: '端口（可选）', startListener: '启动监听', stopListener: '停止监听',
      connectionMode: '连接方式', modeTailscale: '内网穿透', modeOverlay: '虚拟组网', modeCustomServer: '自配置服务器', modeUnavailable: '暂未开放',
      tailscaleInstructions: '先让两台电脑加入同一个 Tailscale 网络。', overlayInstructions: '两台电脑必须先加入同一个 Astral 或 MCTier 虚拟网络。', interfaceField: '本机虚拟 IPv4 地址', chooseInterface: '选择本机虚拟 IPv4 地址', refreshInterfaces: '刷新网卡', interfacesUnavailable: '没有找到支持的虚拟 IPv4 网卡。请先让两台电脑加入同一个虚拟网络。', selectOverlayAddress: '请先选择本机虚拟 IPv4 地址。',
      workspaceToShare: '工作区', chooseWorkspace: '选择工作区', shareWorkspace: '共享工作区', noWorkspaces: '没有可用的工作区。',
      hostedTitle: '已共享工作区', hostedEmpty: '当前没有共享的工作区。', invite: '邀请信息', copyInvite: '复制邀请', inviteCopied: '邀请信息已复制。', copyFailed: '无法复制邀请信息。',
      stopSharing: '停止共享', confirmStopSharing: '确定停止共享此工作区吗？', confirm: '确认', cancel: '取消',
      requestsTitle: '配对请求', requestsEmpty: '没有配对请求。', requestFrom: '来自 {label} 的请求', approve: '批准', reject: '拒绝',
      devicesTitle: '已配对设备', devicesEmpty: '没有已配对设备。', deviceAt: '{label} · {address}', writeAccess: '允许修改文件', readOnly: '只读', writable: '可修改文件', revoke: '撤销访问',
      promptsTitle: '待批准的提示词', promptsEmpty: '没有待批准的提示词。', promptFrom: '来自 {label}', promptText: '提示词', approvePrompt: '批准提示词', rejectPrompt: '拒绝提示词',
      aiApprovalWarning: '提示词会先发送给主电脑审批。共享对话中的模型工具始终禁用，即使审批后也不会启用。',
      joinHeading: '加入共享工作区', inviteField: '邀请信息', invitePlaceholder: '粘贴主电脑提供的邀请信息', labelField: '你的显示名称', labelPlaceholder: '显示给主电脑的名称', join: '申请加入', joinedTitle: '已加入的共享工作区', joinedEmpty: '你还没有加入工作区。',
      statusPending: '等待批准', statusApproved: '已连接', statusRejected: '已拒绝', statusRevoked: '访问已撤销', statusOffline: '主电脑离线', statusUnknown: '未知状态',
      pairingError: '连接错误：{error}', leave: '离开工作区', openFiles: '浏览文件', openConversations: '对话', ownerConversations: '查看对话',
      filesHeading: '工作区文件', rootFolder: '工作区根目录', parentFolder: '返回上级目录', emptyFolder: '此文件夹为空。', directoryLoadFailed: '无法读取此文件夹。', newFile: '新建文件', newFileName: '文件名', newFilePlaceholder: '例如：说明.txt', fileCreated: '文件已创建。', invalidFileName: '请输入不带路径分隔符的文件名。',
      invalidPortRange: '端口必须介于 1024 和 65535 之间。',
      conversationsHeading: '对话', refreshConversation: '刷新对话', conversationsEmpty: '还没有对话。', createConversation: '新建对话', conversationTitle: '对话标题', conversationTitlePlaceholder: '你们正在协作什么？',
      selectConversation: '选择一个对话查看。', messagesEmpty: '还没有消息。', promptField: '发送提示词并等待主电脑批准', promptPlaceholder: '输入要发送到共享对话的内容', sendPrompt: '申请 AI 回复',
      fileHeading: '文件', fileText: '文件内容', saveFile: '保存文件', fileSaved: '文件已保存。', closeDetail: '返回共享工作区',
      loading: '加载中…', reload: '刷新', actionFailed: '操作失败：{error}', noListenerForShare: '请先启动监听，再共享工作区。',
      shareReady: '工作区已共享，可以把邀请信息发给协作者。', noConversationTitle: '请填写对话标题。', noPrompt: '请先输入提示词。',
      noInvite: '请先粘贴邀请信息。', noLabel: '请填写显示名称。', noWorkspace: '请先选择工作区。',
      modelToolsDisabled: '共享对话中的模型工具已禁用。', workspaceAccess: '工作区访问权限',
      roleOwner: '主电脑', roleCollaborator: '协作者', requestStatus: '请求状态',
    }

    const styles = {
      page: { boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', minHeight: 0, overflowY: 'auto', padding: '0 clamp(20px, 4vw, 48px) 40px', color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-base)' },
      body: { width: '100%', maxWidth: 960, paddingTop: 28, display: 'flex', flexDirection: 'column', gap: 20, boxSizing: 'border-box' },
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
      smallButton: { minHeight: 30, padding: '4px 9px', fontSize: 12 },
      treeButton: { display: 'flex', alignItems: 'center', gap: 9, width: '100%', minHeight: 34, padding: '5px 8px', border: 0, borderRadius: 7, background: 'transparent', color: 'var(--dsw-alias-label-primary)', font: 'inherit', fontSize: 13, textAlign: 'left', cursor: 'pointer' },
      message: { padding: 12, borderRadius: 9, background: 'var(--dsw-alias-bg-layer-2)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 13, lineHeight: 1.6 },
      code: { overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 12 },
    }

    function callControl(action, fields) {
      return fetch(API_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [API_MARKER]: '1' },
        body: JSON.stringify({ action, ...(fields || {}) }),
      }).then(async response => {
        let payload
        try { payload = await response.json() } catch { payload = null }
        if (!response.ok) throw new Error(typeof payload?.error === 'string' ? payload.error : `HTTP ${response.status}`)
        if (payload?.ok === false) throw new Error(typeof payload.error === 'string' ? payload.error : 'Request failed')
        return payload?.ok === true ? payload.data : (payload?.data ?? payload)
      })
    }

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    function Button({ children, onClick, disabled, pressed, tone = 'secondary', small, type = 'button', title }) {
      const filled = !disabled && (pressed ?? (tone === 'primary'))
      const variant = disabled ? styles.disabledButton : filled ? styles.primaryButton : tone === 'danger' ? styles.dangerButton : null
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
      const key = ({ pending: 'statusPending', approved: 'statusApproved', rejected: 'statusRejected', revoked: 'statusRevoked', offline: 'statusOffline' })[status]
      return t(key || 'statusUnknown')
    }

    function statusTone(status) {
      if (status === 'approved') return 'success'
      if (status === 'pending') return 'warning'
      if (status === 'rejected' || status === 'revoked') return 'danger'
      return 'neutral'
    }

    function SidebarIcon({ size = 18 }) {
      return h(Icon, { kind: 'folder', size })
    }

    function Section({ title, children, action }) {
      return h('section', { style: styles.section },
        h('div', { style: styles.spread }, h('h2', { style: styles.sectionHeading }, title), action || null),
        children,
      )
    }

    function MainPanel({ t }) {
      const [snapshot, setSnapshot] = useState({ listening: null, hosted: [], joined: [], requests: [], devices: [], prompts: [] })
      const [workspaces, setWorkspaces] = useState([])
      const [workspaceError, setWorkspaceError] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [stateError, setStateError] = useState('')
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
      const [activeShare, setActiveShare] = useState(null)
      const [shareView, setShareView] = useState('files')
      const [filePath, setFilePath] = useState('')
      const [fileEntries, setFileEntries] = useState([])
      const [fileLoadFailed, setFileLoadFailed] = useState(false)
      const [openFile, setOpenFile] = useState(null)
      const [fileDraft, setFileDraft] = useState('')
      const [newFileName, setNewFileName] = useState('')
      const [conversationList, setConversationList] = useState([])
      const [activeConversation, setActiveConversation] = useState(null)
      const [newConversationTitle, setNewConversationTitle] = useState('')
      const [promptDraft, setPromptDraft] = useState('')
      const overlayInvite = joinInvite.trim().startsWith('dshshare2:')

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

      const refresh = useCallback(async () => {
        try {
          const next = await callControl('state')
          const safe = next && typeof next === 'object' ? next : {}
          setSnapshot({
            listening: safe.listening ?? null,
            hosted: Array.isArray(safe.hosted) ? safe.hosted : [],
            joined: Array.isArray(safe.joined) ? safe.joined : [],
            requests: Array.isArray(safe.requests) ? safe.requests : [],
            devices: Array.isArray(safe.devices) ? safe.devices : [],
            prompts: Array.isArray(safe.prompts) ? safe.prompts : [],
          })
          setStateError('')
          if (safe.listening) {
            try {
              const listed = await callControl('workspaces')
              setWorkspaces(Array.isArray(listed) ? listed : [])
              setWorkspaceError('')
            } catch (loadError) {
              setWorkspaceError(messageOf(loadError))
            }
          } else {
            setWorkspaces([])
            setWorkspaceError('')
          }
        } catch (loadError) {
          setStateError(messageOf(loadError))
        }
      }, [])

      useEffect(() => {
        void refresh()
        const timer = window.setInterval(() => { void refresh() }, 3000)
        return () => { window.clearInterval(timer) }
      }, [refresh])

      useEffect(() => {
        if (hostMode === 'overlay' || overlayInvite) void refreshInterfaces()
      }, [hostMode, overlayInvite])

      async function perform(action, fields, onSuccess) {
        if (busy) return undefined
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const result = await callControl(action, fields)
          onSuccess?.(result)
          await refresh()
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

      function showShare(share, view) {
        setActiveShare({ id: share.id, title: share.title, role: share.role, writable: !!share.writable })
        setShareView(view)
        setFilePath('')
        setFileEntries([])
        setOpenFile(null)
        setActiveConversation(null)
        setConversationList([])
        if (view === 'files') void loadFiles(share.id, '')
        else void loadConversations(share)
      }

      async function loadFiles(shareId, path) {
        setBusy(true)
        setError('')
        setFileLoadFailed(false)
        try {
          const result = await callControl('listFiles', { shareId, path })
          setFileEntries(Array.isArray(result?.entries) ? result.entries : [])
          setFilePath(path)
          setOpenFile(null)
          setFileLoadFailed(false)
        } catch (loadError) {
          setError(messageOf(loadError))
          setFileEntries([])
          setFileLoadFailed(true)
        } finally {
          setBusy(false)
        }
      }

      async function readFile(shareId, path) {
        setBusy(true)
        setError('')
        try {
          const result = await callControl('readFile', { shareId, path })
          const file = { path, text: typeof result?.text === 'string' ? result.text : '', revision: result?.revision }
          setOpenFile(file)
          setFileDraft(file.text)
        } catch (readError) {
          setError(messageOf(readError))
        } finally {
          setBusy(false)
        }
      }

      async function loadConversations(share) {
        setBusy(true)
        setError('')
        try {
          const result = await callControl('conversations', { shareId: share.id })
          setConversationList(Array.isArray(result) ? result : [])
          setActiveConversation(null)
        } catch (loadError) {
          setError(messageOf(loadError))
        } finally {
          setBusy(false)
        }
      }

      async function loadConversation(shareId, conversationId) {
        setBusy(true)
        setError('')
        try {
          const result = await callControl('conversation', { shareId, conversationId })
          setActiveConversation(result && typeof result === 'object' ? result : null)
        } catch (loadError) {
          setError(messageOf(loadError))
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
        void perform('share', { workspaceId }, result => {
          if (result?.id && result?.invite) {
            setInviteByShare(previous => ({ ...previous, [result.id]: result.invite }))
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
          setNotice(statusLabel(t, result?.state || 'pending'))
        })
      }

      function submitNewConversation() {
        if (!activeShare || !newConversationTitle.trim()) { setError(t('noConversationTitle')); return }
        void perform('newConversation', { shareId: activeShare.id, title: newConversationTitle.trim() }, result => {
          setNewConversationTitle('')
          if (result?.id) {
            setConversationList(previous => [...previous, result])
            void loadConversation(activeShare.id, result.id)
          }
        })
      }

      function submitPrompt() {
        if (!activeShare || !activeConversation?.id || !promptDraft.trim()) { setError(t('noPrompt')); return }
        void perform('submitPrompt', { shareId: activeShare.id, conversationId: activeConversation.id, text: promptDraft.trim() }, () => {
          setPromptDraft('')
          setNotice(t('aiApprovalWarning'))
        })
      }

      function saveOpenFile() {
        if (!activeShare || !openFile || !activeShare.writable) return
        void perform('saveFile', { shareId: activeShare.id, path: openFile.path, text: fileDraft, revision: openFile.revision }, result => {
          setOpenFile(previous => previous ? { ...previous, revision: result?.revision ?? previous.revision, text: fileDraft } : previous)
          setNotice(t('fileSaved'))
        })
      }

      async function createFile() {
        if (!activeShare || !activeShare.writable) return
        const name = newFileName.trim()
        if (!name || name === '.' || name === '..' || /[\\/]/.test(name)) {
          setError(t('invalidFileName'))
          return
        }
        const path = filePath ? `${filePath}/${name}` : name
        const result = await perform('saveFile', { shareId: activeShare.id, path, text: '', revision: null }, () => {
          setNewFileName('')
        })
        if (!result) return
        await loadFiles(activeShare.id, filePath)
        setOpenFile({ path, text: '', revision: result.revision ?? null })
        setFileDraft('')
        setNotice(t('fileCreated'))
      }

      function renderHosted() {
        if (!snapshot.hosted.length) return h('div', { style: { ...styles.card, ...styles.muted } }, t('hostedEmpty'))
        return h('div', { style: styles.stack }, snapshot.hosted.map(share => {
          const invite = inviteByShare[share.id]
          return h('article', { key: share.id, style: styles.card },
            h('div', { style: styles.spread },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 } }, h(Icon, { kind: 'folder' }), h('strong', { style: { fontSize: 14, fontWeight: 500, overflowWrap: 'anywhere' } }, share.title)),
              h(Badge, { tone: 'success' }, t('roleOwner')),
            ),
            invite ? h('div', { style: styles.stack },
              h('span', { style: styles.subtle }, t('invite')),
              h('div', { style: styles.row },
                h('code', { style: { ...styles.code, flex: '1 1 300px', padding: '8px 10px', borderRadius: 7, background: 'var(--dsw-alias-bg-layer-2)' } }, invite),
                h(Button, { small: true, disabled: busy, onClick: () => { void copyInvite(invite) } }, t('copyInvite')),
              ),
            ) : null,
            h('div', { style: styles.row },
              h(Button, { small: true, disabled: busy, onClick: () => showShare({ ...share, role: 'owner' }, 'conversations') }, t('ownerConversations')),
              stopConfirm === share.id
                ? h(React.Fragment, null,
                    h('span', { style: styles.muted }, t('confirmStopSharing')),
                    h(Button, { small: true, tone: 'danger', disabled: busy, onClick: () => { setStopConfirm(''); void perform('unshare', { shareId: share.id }, () => setInviteByShare(previous => { const next = { ...previous }; delete next[share.id]; return next })) } }, t('confirm')),
                    h(Button, { small: true, disabled: busy, onClick: () => setStopConfirm('') }, t('cancel')),
                  )
                : h(Button, { small: true, tone: 'danger', disabled: busy, onClick: () => setStopConfirm(share.id) }, t('stopSharing')),
            ),
          )
        }))
      }

      function renderRequests() {
        if (!snapshot.requests.length) return h('div', { style: { ...styles.card, ...styles.muted } }, t('requestsEmpty'))
        return h('div', { style: styles.stack }, snapshot.requests.map(request => h('article', { key: request.id, style: styles.card },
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

      function renderDevices() {
        if (!snapshot.devices.length) return h('div', { style: { ...styles.card, ...styles.muted } }, t('devicesEmpty'))
        return h('div', { style: styles.stack }, snapshot.devices.map(device => h('article', { key: device.id, style: styles.card },
          h('div', { style: styles.spread },
            h('div', { style: styles.stack },
              h('strong', { style: { fontSize: 14, fontWeight: 500 } }, t('deviceAt', { label: device.label || '', address: device.address || '' })),
              h('span', { style: styles.subtle }, device.title || ''),
            ),
            h(Badge, null, device.writable ? t('writable') : t('readOnly')),
          ),
          h('div', { style: styles.row },
            h('label', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--dsw-alias-label-secondary)', cursor: busy ? 'not-allowed' : 'pointer' } },
              h('input', { type: 'checkbox', checked: !!device.writable, disabled: busy, onChange: event => { void perform('grant', { id: device.id, writable: event.target.checked }) } }),
              t('writeAccess'),
            ),
            h(Button, { small: true, tone: 'danger', disabled: busy, onClick: () => { void perform('revoke', { id: device.id }) } }, t('revoke')),
          ),
        )))
      }

      function renderPrompts() {
        if (!snapshot.prompts.length) return h('div', { style: { ...styles.card, ...styles.muted } }, t('promptsEmpty'))
        return h('div', { style: styles.stack }, snapshot.prompts.map(prompt => h('article', { key: prompt.id, style: styles.card },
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
                  ? h(Button, { disabled: busy, onClick: () => { void perform('stop', {}, () => { setHostMode('tailscale'); setHostAddress('') }) } }, t('stopListener'))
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
              workspaceError ? h('div', { style: styles.error, role: 'alert' }, workspaceError) : null,
              !workspaces.length && snapshot.listening ? h('div', { style: styles.muted }, t('noWorkspaces')) : null,
            ),
            renderHosted(),
          ),
          h(Section, { title: t('requestsTitle') }, renderRequests()),
          h(Section, { title: t('devicesTitle') }, renderDevices()),
          h(Section, { title: t('promptsTitle') },
            h('div', { style: styles.warning }, t('aiApprovalWarning')),
            renderPrompts(),
          ),
        )
      }

      function renderJoined() {
        if (!snapshot.joined.length) return h('div', { style: { ...styles.card, ...styles.muted } }, t('joinedEmpty'))
        return h('div', { style: styles.stack }, snapshot.joined.map(joined => {
          const status = joined.state || 'offline'
          const errorText = joined.error ? t('pairingError', { error: joined.error }) : ''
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
              h(Button, { small: true, disabled: busy || status !== 'approved', onClick: () => showShare(share, 'conversations') }, t('openConversations')),
              h(Button, { small: true, tone: 'danger', disabled: busy, onClick: () => { void perform('leave', { shareId: joined.id }) } }, t('leave')),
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

      function renderFileBrowser() {
        if (!activeShare) return null
        const canEdit = !!activeShare.writable
        const parts = filePath ? filePath.split('/').filter(Boolean) : []
        const parent = parts.slice(0, -1).join('/')
        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 16 } },
          h('div', { style: styles.spread },
            h('div', { style: styles.stack }, h('h2', { style: styles.sectionHeading }, t('filesHeading')), h('span', { style: styles.muted }, activeShare.title)),
            h(Button, { small: true, disabled: busy, onClick: () => { setActiveShare(null); setOpenFile(null) } }, t('closeDetail')),
          ),
          h('div', { style: styles.card },
            h('div', { style: styles.spread },
              h('span', { style: styles.muted }, filePath || t('rootFolder')),
              filePath ? h(Button, { small: true, disabled: busy, onClick: () => { void loadFiles(activeShare.id, parent) } }, t('parentFolder')) : null,
            ),
            canEdit ? h('div', { style: styles.row },
              h(Field, { label: t('newFileName'), value: newFileName, onChange: setNewFileName, placeholder: t('newFilePlaceholder'), style: { flex: '1 1 240px' } }),
              h(Button, { tone: 'primary', small: true, disabled: busy || !newFileName.trim(), onClick: createFile }, t('newFile')),
            ) : null,
            fileEntries.length
              ? h('div', { style: styles.stack }, fileEntries.map(entry => {
                  const isFile = entry.kind === 'file'
                  const nextPath = filePath ? `${filePath.replace(/\/$/, '')}/${entry.name}` : entry.name
                  return h('button', {
                    key: `${entry.kind}:${entry.name}`, type: 'button', style: styles.treeButton, disabled: busy,
                    onMouseEnter: event => { event.currentTarget.style.backgroundColor = 'var(--dsw-alias-interactive-bg-hover)' },
                    onMouseLeave: event => { event.currentTarget.style.backgroundColor = 'transparent' },
                    onClick: () => { if (isFile) void readFile(activeShare.id, nextPath); else void loadFiles(activeShare.id, nextPath) },
                  }, h(Icon, { kind: isFile ? 'file' : 'folder' }), h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, entry.name))
                }))
              : h('div', { style: styles.muted }, fileLoadFailed ? t('directoryLoadFailed') : t('emptyFolder')),
          ),
          openFile ? h('section', { style: styles.card },
            h('div', { style: styles.spread }, h('h3', { style: styles.sectionHeading }, t('fileHeading')), h('code', { style: styles.code }, openFile.path)),
            h(TextArea, { label: t('fileText'), value: fileDraft, onChange: setFileDraft, rows: 14, readOnly: !canEdit }),
            canEdit ? h('div', { style: styles.row }, h(Button, { tone: 'primary', disabled: busy || fileDraft === openFile.text, onClick: saveOpenFile }, t('saveFile'))) : h('span', { style: styles.subtle }, t('readOnly')),
          ) : null,
        )
      }

      function renderConversationView() {
        if (!activeShare) return null
        const isCollaborator = activeShare.role === 'collaborator'
        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 16 } },
          h('div', { style: styles.spread },
            h('div', { style: styles.stack },
              h('h2', { style: styles.sectionHeading }, t('conversationsHeading')),
              h('span', { style: styles.muted }, activeShare.title),
            ),
            h('div', { style: styles.row },
              activeConversation?.id ? h(Button, { small: true, disabled: busy, onClick: () => { void loadConversation(activeShare.id, activeConversation.id) } }, t('refreshConversation')) : null,
              h(Button, { small: true, disabled: busy, onClick: () => { setActiveShare(null); setActiveConversation(null) } }, t('closeDetail')),
            ),
          ),
          isCollaborator ? h('div', { style: styles.warning }, t('aiApprovalWarning')) : null,
          isCollaborator ? h('div', { style: styles.card },
            h(Field, { label: t('conversationTitle'), value: newConversationTitle, onChange: setNewConversationTitle, placeholder: t('conversationTitlePlaceholder') }),
            h('div', { style: styles.row }, h(Button, { tone: 'primary', disabled: busy, onClick: submitNewConversation }, t('createConversation'))),
          ) : null,
          h('section', { style: styles.section },
            h('h3', { style: styles.sectionHeading }, t('conversationsHeading')),
            conversationList.length ? h('div', { style: styles.stack }, conversationList.map(conversation => h('button', {
              key: conversation.id, type: 'button', style: { ...styles.treeButton, ...(activeConversation?.id === conversation.id ? styles.selectedTab : null) }, disabled: busy,
              onClick: () => { void loadConversation(activeShare.id, conversation.id) },
            }, h(Icon, { kind: 'file' }), h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, conversation.title || conversation.id))))
              : h('div', { style: { ...styles.card, ...styles.muted } }, t('conversationsEmpty')),
          ),
          activeConversation ? h('section', { style: styles.card },
            h('h3', { style: styles.sectionHeading }, activeConversation.title || t('conversationsHeading')),
            Array.isArray(activeConversation.messages) && activeConversation.messages.length
              ? h('div', { style: styles.stack }, activeConversation.messages.map((message, index) => h('div', { key: `${message.role}:${index}`, style: styles.message },
                  h('div', { style: { marginBottom: 5, color: 'var(--dsw-alias-label-tertiary)', fontSize: 11 } }, message.role || ''),
                  message.text || '',
                )))
              : h('div', { style: styles.muted }, t('messagesEmpty')),
            isCollaborator && activeConversation.id ? h(React.Fragment, null,
              h('div', { style: styles.warning }, t('aiApprovalWarning')),
              h(TextArea, { label: t('promptField'), value: promptDraft, onChange: setPromptDraft, placeholder: t('promptPlaceholder'), rows: 4 }),
              h('div', { style: styles.row }, h(Button, { tone: 'primary', disabled: busy || !promptDraft.trim(), onClick: submitPrompt }, t('sendPrompt'))),
            ) : null,
          ) : h('div', { style: { ...styles.card, ...styles.muted } }, t('selectConversation')),
        )
      }

      return h('main', { style: styles.page },
        h('div', { style: styles.body },
          h('header', { style: styles.header },
            h('h1', { style: styles.title }, t('title')),
            h('p', { style: styles.subtitle }, t('subtitle')),
          ),
          h('div', { style: styles.tabs, role: 'tablist', 'aria-label': t('title') },
            ...[['manage', t('manageTab')], ['join', t('joinTab')]].map(([id, label]) => h('button', {
              key: id, type: 'button', role: 'tab', 'aria-selected': tab === id, style: { ...styles.tab, ...(tab === id ? styles.selectedTab : null) },
              onClick: () => { setTab(id); setActiveShare(null); setActiveConversation(null); setError('') },
            }, label)),
          ),
          error || stateError ? h('div', { style: styles.error, role: 'alert' }, t('actionFailed', { error: error || stateError })) : null,
          notice ? h('div', { style: styles.success, role: 'status' }, notice) : null,
          activeShare
            ? h(React.Fragment, null,
                activeShare.role === 'collaborator' && shareView === 'files' ? renderFileBrowser() : renderConversationView(),
              )
            : tab === 'manage' ? renderManageTab() : renderJoinTab(),
          busy ? h('div', { style: styles.subtle, role: 'status' }, t('loading')) : null,
        ),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'shared-workspaces: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, MainPanel))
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

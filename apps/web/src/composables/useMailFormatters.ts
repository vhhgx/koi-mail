type FolderLike = {
  role?: string
  source?: string
}

export function formatEmailDate(value?: string | null) {
  if (!value) {
    return ''
  }

  return new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function getErrorMessage(error: unknown) {
  let message = ''
  if (error && typeof error === 'object') {
    const maybeError = error as {
      statusMessage?: string
      message?: string
      data?: { statusMessage?: string, message?: string }
    }
    message = maybeError.data?.statusMessage || maybeError.data?.message || maybeError.statusMessage || maybeError.message || ''
  } else if (typeof error === 'string') {
    message = error
  }

  return formatBackendMessage(message || '请求失败')
}

export function formatBackendMessage(message?: string | null) {
  if (!message) {
    return ''
  }

  const exactMap: Record<string, string> = {
    'Account id is required': '缺少账号 ID',
    'Account not found': '账号不存在',
    'Account is disabled': '账号已禁用',
    'Demo account cannot send mail': '演示账号不能发送邮件',
    'Email id is required': '缺少邮件 ID',
    'Email not found': '邮件不存在',
    'Draft id is required': '缺少草稿 ID',
    'Sent message id is required': '缺少已发送邮件 ID',
    'Message is already sent': '邮件已发送',
    'At least one recipient is required': '至少需要一个收件人',
    'Subject is required': '请填写主题',
    'Message body is required': '请填写正文',
    'OAuth accounts must be connected through the OAuth flow': 'OAuth 账号需要通过 OAuth 流程连接',
    'Password or app password is required': '请填写密码或应用专用密码',
    'IMAP host is required': '请填写 IMAP 主机',
    'IMAP port is required': '请填写 IMAP 端口',
    'SMTP host is required': '请填写 SMTP 主机',
    'SMTP port is required': '请填写 SMTP 端口',
    'IMAP host cannot be cleared': 'IMAP 主机不能为空',
    'IMAP port cannot be cleared': 'IMAP 端口不能为空',
    'SMTP host cannot be cleared': 'SMTP 主机不能为空',
    'SMTP port cannot be cleared': 'SMTP 端口不能为空',
    'Provider must be custom, gmail, or outlook': '服务商必须是 custom、gmail 或 outlook',
    'Auth type must be password or oauth': '认证方式必须是 password 或 oauth',
    'Status must be demo, connected, error, or disabled': '状态必须是 demo、connected、error 或 disabled',
    'Boolean value expected': '需要布尔值',
    'folder can only be used with history view': '文件夹筛选只能用于历史邮件',
    'view must be new, all, history, or starred': '视图必须是 new、all、history 或 starred',
    'folder is invalid': '文件夹无效',
    'limit must be a positive integer': 'limit 必须是正整数',
    'limit must be provided once': 'limit 只能提供一次',
    'folder must be a non-empty string': '文件夹必须是非空字符串',
    'labels must be an array': '标签必须是数组',
    'labels has too many entries': '标签数量过多',
    'labels must contain non-empty strings': '标签必须是非空字符串',
    'labels contains an invalid value': '标签包含无效值',
    'Unsupported OAuth provider': '不支持的 OAuth 服务商',
    'Invalid OAuth callback': 'OAuth 回调无效',
    'Invalid OAuth state': 'OAuth 状态无效',
    'OAuth response did not include an email address': 'OAuth 响应未包含邮箱地址',
    'Gmail token exchange failed': 'Gmail token 交换失败',
    'Outlook token exchange failed': 'Outlook token 交换失败',
    'Gmail token exchange did not return an access token': 'Gmail 未返回 access token',
    'Outlook token exchange did not return an access token': 'Outlook 未返回 access token',
    'Gmail OAuth response did not include an email address': 'Gmail OAuth 响应未包含邮箱地址',
    'Outlook OAuth response did not include an email address': 'Outlook OAuth 响应未包含邮箱地址',
    'OAuth reconnect required: refresh token is missing': '需要重新连接 OAuth：缺少 refresh token',
    'OAuth provider is unsupported': '不支持该 OAuth 服务商',
    'IMAP settings are incomplete': 'IMAP 设置不完整',
    'SMTP settings are incomplete': 'SMTP 设置不完整',
    'Connection test passed': '连接测试通过',
    'SMTP connection test passed': 'SMTP 连接测试通过',
    'MAIL_SECRET must be configured to a long random value in production': '生产环境必须配置足够长的随机 MAIL_SECRET',
    'Authentication required': '请先登录',
    'Admin permission required': '需要管理员权限',
    'Mailbox permission required': '没有该邮箱的访问权限',
    'Email or password is incorrect': '邮箱或密码不正确',
    'Setup is already complete': '初始化已完成',
    'You cannot disable your own account': '不能禁用自己的账号',
    'You cannot delete your own account': '不能删除自己的账号',
    'Password must be at least 8 characters': '密码至少需要 8 位',
    'Password must be at least 12 characters': '密码至少需要 12 位',
    'Password must include at least three of uppercase letters, lowercase letters, numbers, and symbols': '密码需要至少包含大写字母、小写字母、数字、符号中的 3 类',
    'Password must not contain common words, email name, or display name': '密码不能包含常见弱口令、邮箱名称或显示名称',
    'Role must be admin or user': '角色必须是 admin 或 user',
    'Status must be active or disabled': '状态必须是 active 或 disabled',
  }

  if (exactMap[message]) {
    return exactMap[message]
  }

  const patterns: Array<[RegExp, (match: RegExpMatchArray) => string]> = [
    [/^(.+) is invalid$/, (match) => `${match[1]} 无效`],
    [/^(.+) must be provided once$/, (match) => `${match[1]} 只能提供一次`],
    [/^(.+) must be a string$/, (match) => `${match[1]} 必须是字符串`],
    [/^(.+) is required$/, (match) => `${match[1]} 为必填项`],
    [/^(.+) is too long$/, (match) => `${match[1]} 过长`],
    [/^(.+) contains invalid control characters$/, (match) => `${match[1]} 包含无效控制字符`],
    [/^(.+) has an invalid email address: (.+)$/, (match) => `${match[1]} 包含无效邮箱地址：${match[2]}`],
    [/^(.+) must be between 1 and 65535$/, (match) => `${match[1]} 必须在 1 到 65535 之间`],
    [/^(.+) must be a hostname, not a URL$/, (match) => `${match[1]} 必须是主机名，不能是 URL`],
    [/^q must be (\d+) characters or fewer$/, (match) => `搜索关键词不能超过 ${match[1]} 个字符`],
    [/^limit must be between 1 and (\d+)$/, (match) => `limit 必须在 1 到 ${match[1]} 之间`],
    [/^OAuth account mismatch: expected (.+), got (.+)$/, (match) => `OAuth 账号不匹配：期望 ${match[1]}，实际 ${match[2]}`],
    [/^(.+) OAuth client id\/secret is missing$/, (match) => `${match[1]} OAuth client id/secret 缺失`],
  ]

  for (const [pattern, format] of patterns) {
    const match = message.match(pattern)
    if (match) {
      return format(match)
    }
  }

  return message
}

export function formatAccountStatus(status?: string | null) {
  const statusMap: Record<string, string> = {
    active: '正常',
    connected: '已连接',
    ready: '就绪',
    demo: '演示',
    error: '异常',
    disabled: '已禁用',
    pending: '待配置',
    unknown: '未知',
  }

  return status ? statusMap[status] ?? status : '未知'
}

export function formatWatcherStatus(status?: string | null) {
  const statusMap: Record<string, string> = {
    running: '运行中',
    idle: '空闲',
    stopped: '已停止',
    starting: '启动中',
    reconnecting: '重连中',
    error: '异常',
    skipped: '已跳过',
  }

  return status ? statusMap[status] ?? status : '已停止'
}

export function formatSyncStatus(status?: string | null) {
  const statusMap: Record<string, string> = {
    success: '成功',
    error: '失败',
    failed: '失败',
    running: '运行中',
    skipped: '已跳过',
    partial: '部分成功',
  }

  return status ? statusMap[status] ?? status : '未知'
}

export function formatSyncMode(mode?: string | null) {
  const modeMap: Record<string, string> = {
    all: '全部同步',
    account: '账号同步',
    folder: '文件夹同步',
    manual: '手动同步',
    scheduled: '定时同步',
    idle: '实时同步',
  }

  return mode ? modeMap[mode] ?? mode : '同步'
}

export function formatSentStatus(status?: string | null) {
  const statusMap: Record<string, string> = {
    sent: '已发送',
    partial: '部分发送失败',
    failed: '发送失败',
    pending: '待发送',
    scheduled: '已排期',
    error: '发送失败',
    sending: '发送中',
    appending: '正在保存副本',
    unknown: '投递结果待核实，请勿重复发送',
    'sent-local': '本地已保存',
  }

  return status ? statusMap[status] ?? status : '未知'
}

export function formatFolderSource(folder: FolderLike) {
  if (folder.role && folder.role !== 'folder') {
    const roleMap: Record<string, string> = {
      inbox: '收件箱',
      sent: '已发送',
      drafts: '草稿',
      archive: '归档',
      junk: '垃圾邮件',
      trash: '已删除',
      flagged: '星标',
    }

    return roleMap[folder.role] ?? folder.role
  }

  return folder.source === 'remote' ? '远端' : folder.source === 'local' ? '本地' : '邮箱'
}

export function formatAttachmentSize(size?: number | null) {
  if (!size) {
    return ''
  }

  if (size < 1024) {
    return `${size} B`
  }

  if (size < 1024 * 1024) {
    return `${Math.round(size / 1024)} KB`
  }

  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

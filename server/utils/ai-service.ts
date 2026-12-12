import { prisma } from './prisma.js'
import { decryptSecret, encryptSecret } from './crypto.js'
import { readStoredAttachmentContent } from './attachments.js'
import { safeHttpRequest } from './url-safety.js'
import { isIP } from 'node:net'

export type AiConfigStored = {
  enabled: boolean
  baseUrl: string
  apiKey: string
  model: string
  defaultTranslateLang: string
  defaultReplyTone: string
  personalContext: string
  dailyAutoLimit: number
}

export type AiConfigPublic = {
  adminVisible?: boolean
  enabled: boolean
  configured: boolean
  baseUrl: string
  hasApiKey: boolean
  model: string
  defaultTranslateLang: string
  defaultReplyTone: string
  personalContext: string
  dailyAutoLimit: number
  todayAutoCount: number
}

const LEGACY_AI_SETTING_KEYS = {
  enabled: 'ai.enabled',
  baseUrl: 'ai.baseUrl',
  apiKeyEncrypted: 'ai.apiKeyEncrypted',
  model: 'ai.model',
  defaultTranslateLang: 'ai.defaultTranslateLang',
  defaultReplyTone: 'ai.defaultReplyTone',
  personalContext: 'ai.personalContext',
  dailyAutoLimit: 'ai.dailyAutoLimit',
} as const

function getAiSettingKeys(userId?: string) {
  if (!userId) {
    return LEGACY_AI_SETTING_KEYS
  }
  return {
    enabled: `ai.user.${userId}.enabled`,
    baseUrl: `ai.user.${userId}.baseUrl`,
    apiKeyEncrypted: `ai.user.${userId}.apiKeyEncrypted`,
    model: `ai.user.${userId}.model`,
    defaultTranslateLang: `ai.user.${userId}.defaultTranslateLang`,
    defaultReplyTone: `ai.user.${userId}.defaultReplyTone`,
    personalContext: `ai.user.${userId}.personalContext`,
    dailyAutoLimit: `ai.user.${userId}.dailyAutoLimit`,
  } as const
}

function getTodayDateStamp() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export async function getTodayAutoAiCount(userId?: string): Promise<number> {
  if (!userId) return 0
  const row = await prisma.systemSetting.findUnique({ where: { key: `ai.user.${userId}.autoUsage` } })
  if (!row?.value) return 0
  try {
    const parsed = JSON.parse(row.value) as { date?: string; count?: number }
    return parsed.date === getTodayDateStamp() && typeof parsed.count === 'number' ? parsed.count : 0
  } catch {
    return 0
  }
}

export async function consumeAutoAiQuota(
  userId?: string,
  options?: { fallbackLegacy?: boolean },
): Promise<{ allowed: boolean; count: number; limit: number }> {
  const cfg = await getAiConfigStored(userId, options)
  const limit = cfg.dailyAutoLimit
  if (!userId) return { allowed: true, count: 0, limit }
  const count = await getTodayAutoAiCount(userId)
  if (limit > 0 && count >= limit) {
    return { allowed: false, count, limit }
  }
  const nextCount = count + 1
  await prisma.systemSetting.upsert({
    where: { key: `ai.user.${userId}.autoUsage` },
    create: { key: `ai.user.${userId}.autoUsage`, value: JSON.stringify({ date: getTodayDateStamp(), count: nextCount }) },
    update: { value: JSON.stringify({ date: getTodayDateStamp(), count: nextCount }) },
  })
  return { allowed: true, count: nextCount, limit }
}

const AI_METADATA_HOSTS = new Set(['metadata.google.internal', 'metadata', 'instance-data'])

function normalizeBaseUrl(raw: string) {
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('AI API Base URL 格式无效，请输入完整的 http:// 或 https:// 地址')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('AI API Base URL 仅支持 http 或 https 协议')
  }
  if (parsed.username || parsed.password) {
    throw new Error('AI API Base URL 不能包含用户名或密码')
  }
  const host = parsed.hostname.toLowerCase()
  if (AI_METADATA_HOSTS.has(host) || host === '169.254.169.254' || host === '100.100.100.200'
    || host === 'fd00:ec2::254' || (isIP(host) === 4 && host.startsWith('169.254.'))) {
    throw new Error('禁止使用云元数据地址作为 AI 接口')
  }
  return trimmed
}

/**
 * 只有管理员可以把 AI 接口指向内网（本地 Ollama / vLLM）；
 * 普通用户即使自行保存配置也只能访问公网地址，避免越权探测内网。
 */
async function allowsPrivateNetwork(userId?: string) {
  if (!userId) return false
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } })
  return user?.role === 'admin'
}

function describeUpstreamFailure(prefix: string, response: { status: number, body: string, privateTarget: boolean }) {
  // 内网目标的响应体不回显，否则该接口就成了内网读取通道。
  const detail = response.privateTarget ? '' : `：${response.body.slice(0, 200)}`
  return `${prefix}（HTTP ${response.status}）${detail}`
}

function resolveOpenAiEndpoint(baseUrl: string, suffix: string) {
  const normalized = normalizeBaseUrl(baseUrl)
  if (!normalized) {
    throw new Error('请先在设置中配置 AI API Base URL')
  }
  if (normalized.endsWith('/v1') || normalized.includes('/v1/')) {
    return `${normalized}${suffix}`
  }
  return `${normalized}/v1${suffix}`
}

export async function getAiConfigStored(
  userId?: string,
  options?: { fallbackLegacy?: boolean },
): Promise<AiConfigStored> {
  const keys = getAiSettingKeys(userId)
  let rows = await prisma.systemSetting.findMany({
    where: { key: { in: Object.values(keys) } },
  })
  let activeKeys: {
    enabled: string
    baseUrl: string
    apiKeyEncrypted: string
    model: string
    defaultTranslateLang: string
    defaultReplyTone: string
    personalContext: string
    dailyAutoLimit: string
  } = keys

  // Backward compatibility: if an admin has not yet saved a user-scoped config, read legacy global keys.
  if (userId && !rows.length && options?.fallbackLegacy) {
    rows = await prisma.systemSetting.findMany({
      where: { key: { in: Object.values(LEGACY_AI_SETTING_KEYS) } },
    })
    activeKeys = LEGACY_AI_SETTING_KEYS
  }

  const map = new Map(rows.map((row) => [row.key, row.value]))
  let apiKey = ''
  const encrypted = map.get(activeKeys.apiKeyEncrypted) || ''
  if (encrypted) {
    try {
      apiKey = decryptSecret(encrypted) || ''
    } catch {
      apiKey = ''
    }
  }
  const parsedLimit = Number(map.get(activeKeys.dailyAutoLimit))
  return {
    enabled: map.get(activeKeys.enabled) === 'true',
    baseUrl: map.get(activeKeys.baseUrl) || '',
    apiKey,
    model: map.get(activeKeys.model) || '',
    defaultTranslateLang: map.get(activeKeys.defaultTranslateLang) || '简体中文',
    defaultReplyTone: map.get(activeKeys.defaultReplyTone) || '专业简洁',
    personalContext: map.get(activeKeys.personalContext) || '',
    dailyAutoLimit: Number.isFinite(parsedLimit) && parsedLimit >= 0 ? Math.floor(parsedLimit) : 50,
  }
}

export async function getAiConfigPublic(
  userId?: string,
  options?: { fallbackLegacy?: boolean },
): Promise<AiConfigPublic> {
  const [cfg, todayAutoCount] = await Promise.all([
    getAiConfigStored(userId, options),
    getTodayAutoAiCount(userId),
  ])
  const configured = Boolean(cfg.baseUrl && cfg.model)
  const personal = userId && !options?.fallbackLegacy
  const visibility = personal ? await prisma.systemSetting.findUnique({
    where: { key: 'ai.user.' + userId + '.adminVisible' },
  }) : null
  return {
    ...(personal ? { adminVisible: visibility?.value === 'true' } : {}),
    enabled: cfg.enabled,
    configured,
    baseUrl: cfg.baseUrl,
    hasApiKey: Boolean(cfg.apiKey),
    model: cfg.model,
    defaultTranslateLang: cfg.defaultTranslateLang,
    defaultReplyTone: cfg.defaultReplyTone,
    personalContext: cfg.personalContext,
    dailyAutoLimit: cfg.dailyAutoLimit,
    todayAutoCount,
  }
}

export async function saveAiConfig(
  input: {
    enabled?: boolean
    baseUrl?: string
    apiKey?: string
    clearApiKey?: boolean
    adminVisible?: boolean
    model?: string
    defaultTranslateLang?: string
    defaultReplyTone?: string
    personalContext?: string
    dailyAutoLimit?: number
  },
  userId?: string,
  options?: { fallbackLegacy?: boolean },
): Promise<AiConfigPublic> {
  const keys = getAiSettingKeys(userId)
  const current = await getAiConfigStored(userId, options)
  const nextEnabled = typeof input.enabled === 'boolean' ? input.enabled : current.enabled
  const nextBaseUrl = typeof input.baseUrl === 'string'
    ? (input.baseUrl.trim() ? normalizeBaseUrl(input.baseUrl) : '')
    : current.baseUrl
  const nextModel = typeof input.model === 'string' ? input.model.trim() : current.model
  const nextTranslateLang = typeof input.defaultTranslateLang === 'string' && input.defaultTranslateLang.trim()
    ? input.defaultTranslateLang.trim().slice(0, 40)
    : current.defaultTranslateLang
  const nextReplyTone = typeof input.defaultReplyTone === 'string' && input.defaultReplyTone.trim()
    ? input.defaultReplyTone.trim().slice(0, 80)
    : current.defaultReplyTone
  const nextPersonalContext = typeof input.personalContext === 'string'
    ? input.personalContext.trim().slice(0, 1200)
    : current.personalContext
  const nextDailyAutoLimit = typeof input.dailyAutoLimit === 'number' && Number.isFinite(input.dailyAutoLimit) && input.dailyAutoLimit >= 0
    ? Math.min(1000, Math.floor(input.dailyAutoLimit))
    : current.dailyAutoLimit

  const updates: Array<{ key: string; value: string }> = [
    { key: keys.enabled, value: nextEnabled ? 'true' : 'false' },
    { key: keys.baseUrl, value: nextBaseUrl },
    { key: keys.model, value: nextModel },
    { key: keys.defaultTranslateLang, value: nextTranslateLang },
    { key: keys.defaultReplyTone, value: nextReplyTone },
    { key: keys.personalContext, value: nextPersonalContext },
    { key: keys.dailyAutoLimit, value: String(nextDailyAutoLimit) },
  ]

  if (userId && !options?.fallbackLegacy && typeof input.adminVisible === 'boolean') {
    updates.push({ key: 'ai.user.' + userId + '.adminVisible', value: String(input.adminVisible) })
  }
  if (input.clearApiKey || (nextBaseUrl !== current.baseUrl && !input.apiKey?.trim())) {
    updates.push({ key: keys.apiKeyEncrypted, value: '' })
  } else if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    const encrypted = encryptSecret(input.apiKey.trim())
    if (encrypted) {
      updates.push({ key: keys.apiKeyEncrypted, value: encrypted })
    }
  } else if (userId && current.apiKey) {
    // Preserve migrated legacy key into user-scoped slot when saving other fields without re-entering key.
    const existingUserKey = await prisma.systemSetting.findUnique({
      where: { key: keys.apiKeyEncrypted },
      select: { key: true },
    })
    if (!existingUserKey) {
      const encrypted = encryptSecret(current.apiKey)
      if (encrypted) {
        updates.push({ key: keys.apiKeyEncrypted, value: encrypted })
      }
    }
  }

  await prisma.$transaction(updates.map(item => prisma.systemSetting.upsert({
    where: { key: item.key }, create: item, update: { value: item.value },
  })))

  return await getAiConfigPublic(userId, options)
}

// Never decrypt or serialize a user's API key to build the admin view.
export async function listSharedAiSummaries() {
  const grants = await prisma.systemSetting.findMany({
    where: { key: { startsWith: 'ai.user.', endsWith: '.adminVisible' }, value: 'true' },
    select: { key: true },
  })
  const ids = grants.map(row => row.key.slice('ai.user.'.length, -'.adminVisible'.length))
  if (!ids.length) return []
  const users = await prisma.user.findMany({
    where: { id: { in: ids }, role: 'user', status: 'active' },
    select: { id: true, email: true },
  })
  const keys = users.flatMap(({ id }) => ['enabled', 'model', 'baseUrl', 'adminVisible'].map(field => 'ai.user.' + id + '.' + field))
  const rows = await prisma.systemSetting.findMany({ where: { key: { in: keys } } })
  const values = new Map(rows.map(row => [row.key, row.value]))
  return users.flatMap(user => {
    const prefix = 'ai.user.' + user.id + '.'
    if (values.get(prefix + 'adminVisible') !== 'true') return []
    let origin = ''
    try { origin = new URL(values.get(prefix + 'baseUrl') || '').origin } catch { /* no endpoint configured */ }
    return [{ email: user.email, enabled: values.get(prefix + 'enabled') === 'true',
      model: values.get(prefix + 'model') || '', origin }]
  })
}

export async function fetchAvailableAiModels(
  override?: { baseUrl?: string; apiKey?: string },
  userId?: string,
  options?: { fallbackLegacy?: boolean },
): Promise<string[]> {
  const stored = await getAiConfigStored(userId, options)
  const baseUrl = override?.baseUrl?.trim() ? normalizeBaseUrl(override.baseUrl) : stored.baseUrl
  const apiKey = override?.apiKey?.trim() || (baseUrl === stored.baseUrl ? stored.apiKey : '')
  if (!baseUrl) {
    throw new Error('请先填写 API Base URL')
  }

  const endpoint = resolveOpenAiEndpoint(baseUrl, '/models')
  const headers: Record<string, string> = { accept: 'application/json' }
  if (apiKey) {
    headers.authorization = `Bearer ${apiKey}`
  }

  const response = await safeHttpRequest(endpoint, {
    method: 'GET',
    headers,
    timeoutMs: 15_000,
    maxResponseBytes: 1024 * 1024,
    codePrefix: 'AI_UPSTREAM',
    allowPrivateNetwork: await allowsPrivateNetwork(userId),
  })
  if (response.status < 200 || response.status >= 300) {
    throw new Error(describeUpstreamFailure('获取模型列表失败', response))
  }
  const parsed = JSON.parse(response.body) as { data?: Array<{ id?: string }>; models?: Array<{ name?: string; id?: string }> }
  const ids = new Set<string>()
  if (Array.isArray(parsed.data)) {
    for (const item of parsed.data) {
      if (typeof item?.id === 'string' && item.id.trim()) ids.add(item.id.trim())
    }
  }
  if (Array.isArray(parsed.models)) {
    for (const item of parsed.models) {
      const id = item?.id || item?.name
      if (typeof id === 'string' && id.trim()) ids.add(id.trim())
    }
  }
  return [...ids].sort((a, b) => a.localeCompare(b))
}

export async function testAiConnection(
  override: { baseUrl?: string; apiKey?: string; model?: string },
  userId?: string,
  options?: { fallbackLegacy?: boolean },
): Promise<{ ok: boolean; latencyMs: number; model: string; preview: string }> {
  const stored = await getAiConfigStored(userId, options)
  const baseUrl = override.baseUrl?.trim() ? normalizeBaseUrl(override.baseUrl) : stored.baseUrl
  const apiKey = override.apiKey?.trim() || (baseUrl === stored.baseUrl ? stored.apiKey : '')
  const model = override.model?.trim() || stored.model
  if (!baseUrl) throw new Error('请先填写 API Base URL')
  if (!model) throw new Error('请先选择或输入模型名称')

  const endpoint = resolveOpenAiEndpoint(baseUrl, '/chat/completions')
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json',
  }
  if (apiKey) headers.authorization = `Bearer ${apiKey}`

  const startedAt = Date.now()
  const response = await safeHttpRequest(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'Reply with OK only.' }],
      max_tokens: 16,
      temperature: 0,
    }),
    timeoutMs: 20_000,
    maxResponseBytes: 1024 * 1024,
    codePrefix: 'AI_UPSTREAM',
    allowPrivateNetwork: await allowsPrivateNetwork(userId),
  })
  if (response.status < 200 || response.status >= 300) {
    throw new Error(describeUpstreamFailure('测试连接失败', response))
  }
  const parsed = JSON.parse(response.body) as { choices?: Array<{ message?: { content?: string } }> }
  const preview = (parsed.choices?.[0]?.message?.content || 'OK').trim().slice(0, 60)
  return {
    ok: true,
    latencyMs: Date.now() - startedAt,
    model,
    preview,
  }
}

export async function runAiChat(messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>, options?: {
  temperature?: number
  maxTokens?: number
  jsonMode?: boolean
  userId?: string
  fallbackLegacy?: boolean
}): Promise<string> {
  const cfg = await getAiConfigStored(options?.userId, { fallbackLegacy: options?.fallbackLegacy })
  if (!cfg.enabled) {
    throw new Error('AI 助手尚未启用，请先在「设置 → AI 助手」中开启')
  }
  if (!cfg.baseUrl || !cfg.model) {
    throw new Error('AI 模型配置不完整，请先在「设置 → AI 助手」中填写 Base URL、API Key 并选择模型')
  }

  const endpoint = resolveOpenAiEndpoint(cfg.baseUrl, '/chat/completions')
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json',
  }
  if (cfg.apiKey) {
    headers.authorization = `Bearer ${cfg.apiKey}`
  }

  const body: Record<string, unknown> = {
    model: cfg.model,
    messages,
    temperature: options?.temperature ?? 0.4,
    ...(options?.maxTokens ? { max_tokens: options.maxTokens } : {}),
    ...(options?.jsonMode ? { response_format: { type: 'json_object' } } : {}),
  }

  const requestOptions = {
    method: 'POST' as const,
    headers,
    timeoutMs: 90_000,
    maxResponseBytes: 4 * 1024 * 1024,
    codePrefix: 'AI_UPSTREAM',
    allowPrivateNetwork: await allowsPrivateNetwork(options?.userId),
  }
  let response = await safeHttpRequest(endpoint, { ...requestOptions, body: JSON.stringify(body) })

  // Some OpenAI-compatible gateways reject response_format: json_object; retry cleanly without it.
  if ((response.status === 400 || response.status === 422) && options?.jsonMode) {
    delete body.response_format
    response = await safeHttpRequest(endpoint, { ...requestOptions, body: JSON.stringify(body) })
  }

  if (response.status < 200 || response.status >= 300) {
    throw new Error(describeUpstreamFailure('AI 请求失败', response))
  }
  const parsed = JSON.parse(response.body) as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>
  }
  const rawContent = parsed.choices?.[0]?.message?.content
  if (typeof rawContent === 'string') {
    return rawContent.trim()
  }
  if (Array.isArray(rawContent)) {
    return rawContent.map((part) => part?.text ?? '').join('').trim()
  }
  throw new Error('AI 返回内容为空')
}

export function extractJsonFromAiText<T>(raw: string): T | null {
  const cleaned = raw.trim()
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : cleaned
  const firstBrace = candidate.indexOf('{')
  const lastBrace = candidate.lastIndexOf('}')
  if (firstBrace < 0 || lastBrace <= firstBrace) return null
  try {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T
  } catch {
    return null
  }
}

export function truncateText(value: string | null | undefined, maxChars: number) {
  const normalized = (value ?? '').replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxChars) return normalized
  return `${normalized.slice(0, maxChars)}…`
}

export function stripHtmlToText(html: string | null | undefined) {
  if (!html) return ''
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export async function extractAttachmentTextForAi(attachment: {
  filename: string
  contentType: string
  content: Uint8Array<ArrayBuffer> | null
  contentPath: string | null
}): Promise<{ text: string; truncated: boolean; note?: string }> {
  const buf = await readStoredAttachmentContent(attachment)
  if (!buf || !buf.length) {
    throw new Error('该附件内容未保存在本地，无法进行 AI 分析')
  }

  const ext = (attachment.filename.toLowerCase().split('.').pop() || '').trim()
  const ct = (attachment.contentType || '').toLowerCase()
  const maxChars = 18_000

  const textExtensions = new Set([
    'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'yaml', 'yml',
    'log', 'ini', 'conf', 'env', 'html', 'htm', 'css', 'js', 'ts', 'vue',
    'py', 'sh', 'bash', 'bat', 'ps1', 'sql', 'java', 'go', 'rs', 'c', 'cpp', 'h',
  ])

  if (ct.startsWith('text/') || ct.includes('json') || ct.includes('xml') || ct.includes('csv') || textExtensions.has(ext)) {
    const decoded = buf.toString('utf8').replace(/\0/g, '').trim()
    if (!decoded) throw new Error('附件文本内容为空')
    return {
      text: decoded.slice(0, maxChars),
      truncated: decoded.length > maxChars,
    }
  }

  // Lightweight built-in PDF text extraction (extracts readable literal strings / UTF-8 text blocks)
  if (ct === 'application/pdf' || ext === 'pdf') {
    const latin = buf.toString('latin1')
    const chunks: string[] = []
    const literalRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g
    let match: RegExpExecArray | null
    while ((match = literalRegex.exec(latin)) && chunks.join(' ').length < maxChars * 2) {
      const piece = match[1]
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, ' ')
        .replace(/\\t/g, ' ')
        .replace(/\\\(/g, '(')
        .replace(/\\\)/g, ')')
        .replace(/\\\\/g, '\\')
        .trim()
      if (piece && /[A-Za-z0-9\u4e00-\u9fa5]/.test(piece)) {
        chunks.push(piece)
      }
    }
    const extracted = chunks.join(' ').replace(/\s+/g, ' ').trim()
    if (extracted.length >= 20) {
      return {
        text: extracted.slice(0, maxChars),
        truncated: extracted.length > maxChars,
        note: '已从 PDF 提取可读文本（扫描图片型 PDF 可能内容不完整）',
      }
    }
    throw new Error('该 PDF 为压缩字体或扫描图片格式，当前内置解析无法提取纯文本，建议转换为 TXT/Markdown 或使用 OCR 后分析')
  }

  throw new Error(`暂不支持直接解析 ${attachment.filename}（${attachment.contentType || '未知格式'}），目前支持文本/代码/CSV/JSON/Markdown 及非扫描型 PDF`)
}

import { createHmac } from 'node:crypto'
import { simpleParser } from 'mailparser'
import { validateForwardWebhookSecret } from '../server/utils/forward-webhook-secret.js'

export type ForwardOptions = {
  url: string
  targetAccountId: string
  secret: string
  sourceProvider: string
  sourceMailbox: string | null
  originalRecipient: string | null
  externalId: string | null
  timeoutMs: number
}

export type ForwardResult = {
  status: number
  text: string
}

function requireForwardSecret(value: string | undefined) {
  const config = validateForwardWebhookSecret(value)
  if (!config.ok) throw new Error(`${config.message}，请检查 --secret 或 KOI_FORWARD_WEBHOOK_SECRET`)
  return config.secret
}

export function readForwardOptions(values: Map<string, string>, env: NodeJS.ProcessEnv): ForwardOptions {
  const url = values.get('url') ?? env.KOI_FORWARD_WEBHOOK_URL ?? ''
  const targetAccountId = values.get('target-account-id') ?? env.KOI_FORWARD_TARGET_ACCOUNT_ID ?? ''
  const timeoutMs = Number(values.get('timeout-ms') ?? env.KOI_FORWARD_TIMEOUT_MS ?? 15_000)

  if (!url) throw new Error('缺少 --url 或 KOI_FORWARD_WEBHOOK_URL')
  if (!targetAccountId) throw new Error('缺少 --target-account-id 或 KOI_FORWARD_TARGET_ACCOUNT_ID')
  const secret = requireForwardSecret(values.get('secret') ?? env.KOI_FORWARD_WEBHOOK_SECRET)
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120_000) {
    throw new Error('--timeout-ms 必须在 1000 到 120000 之间')
  }

  return {
    url,
    targetAccountId,
    secret,
    sourceProvider: values.get('source-provider') ?? env.KOI_FORWARD_SOURCE_PROVIDER ?? 'service-provider-forward',
    sourceMailbox: values.get('source-mailbox') ?? env.KOI_FORWARD_SOURCE_MAILBOX ?? null,
    originalRecipient: values.get('original-recipient') ?? env.KOI_FORWARD_ORIGINAL_RECIPIENT ?? null,
    externalId: values.get('external-id') ?? env.KOI_FORWARD_EXTERNAL_ID ?? null,
    timeoutMs,
  }
}

export async function rawEmailToForwardWebhookBody(raw: Buffer, options: ForwardOptions) {
  if (!raw.length) {
    throw new Error('未读取到原始邮件内容，请通过 stdin 或 SMTP DATA 传入 RFC822 邮件。')
  }

  const parsed = await simpleParser(raw)
  const from = parsed.from?.value?.[0]
  if (!from?.address) {
    throw new Error('原始邮件缺少发件人地址。')
  }

  const recipient = options.originalRecipient ?? firstAddress(parsed.to) ?? firstAddress(parsed.deliveredTo) ?? null
  return JSON.stringify({
    targetAccountId: options.targetAccountId,
    externalId: options.externalId ?? parsed.messageId ?? getHeaderValue(parsed.headers, 'x-original-message-id') ?? null,
    sourceProvider: options.sourceProvider,
    sourceMailbox: options.sourceMailbox,
    originalRecipient: recipient,
    messageId: parsed.messageId,
    inReplyTo: parsed.inReplyTo,
    references: parsed.references,
    fromName: from.name || null,
    fromAddress: from.address,
    to: addressList(parsed.to) || recipient,
    cc: addressList(parsed.cc),
    subject: parsed.subject || '(无主题)',
    date: parsed.date?.toISOString(),
    bodyText: parsed.text?.trim() || null,
    bodyHtml: typeof parsed.html === 'string' && parsed.html.trim() ? parsed.html : null,
    labels: [options.sourceProvider],
  })
}

export async function submitForwardWebhookBody(body: string, options: ForwardOptions): Promise<ForwardResult> {
  const timestamp = String(Date.now())
  const signature = createHmac('sha256', requireForwardSecret(options.secret))
    .update(`${timestamp}.${body}`)
    .digest('hex')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs)

  try {
    const response = await fetch(options.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-koi-forward-timestamp': timestamp,
        'x-koi-forward-signature': `sha256=${signature}`,
      },
      body,
      signal: controller.signal,
    })
    const text = await response.text()
    if (!response.ok) {
      throw new Error(`Koi 转发 webhook 返回 HTTP ${response.status}: ${text}`)
    }
    return { status: response.status, text }
  } finally {
    clearTimeout(timeout)
  }
}

export async function forwardRawEmail(raw: Buffer, options: ForwardOptions) {
  const body = await rawEmailToForwardWebhookBody(raw, options)
  return await submitForwardWebhookBody(body, options)
}

export function readOptionMap(args: string[]) {
  const values = new Map<string, string>()
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (!arg.startsWith('--')) {
      throw new Error(`未知参数：${arg}`)
    }
    const key = arg.slice(2)
    const next = args[index + 1]
    if (!next || next.startsWith('--')) {
      throw new Error(`参数 ${arg} 缺少值`)
    }
    values.set(key, next)
    index += 1
  }
  return values
}

function firstAddress(value: unknown): string | null {
  if (!value || typeof value !== 'object' || !('value' in value) || !Array.isArray(value.value)) return null
  const first = value.value.find((item: unknown) => item && typeof item === 'object' && 'address' in item && typeof item.address === 'string')
  return first?.address ?? null
}

function addressList(value: unknown): string | null {
  if (!value || typeof value !== 'object' || !('value' in value) || !Array.isArray(value.value)) return null
  const addresses = value.value
    .map((item: unknown) => item && typeof item === 'object' && 'address' in item && typeof item.address === 'string' ? item.address : null)
    .filter(Boolean)
  return addresses.length ? [...new Set(addresses)].join(', ') : null
}

function getHeaderValue(headers: Map<string, unknown>, key: string) {
  const value = headers.get(key)
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.find((item) => typeof item === 'string') ?? null
  return null
}

const placeholderSecrets = new Set([
  'replace-with-a-long-random-forward-webhook-secret',
  'replace-with-a-long-random-secret',
  'koi-mail-development-secret',
])

export function validateForwardWebhookSecret(value: string | undefined) {
  const secret = value?.trim()
  if (!secret) {
    return { ok: false, code: 'FORWARD_WEBHOOK_NOT_CONFIGURED', message: '转发 webhook 未配置签名密钥' } as const
  }
  if (secret.length < 24 || placeholderSecrets.has(secret.toLowerCase())) {
    return { ok: false, code: 'FORWARD_WEBHOOK_SECRET_WEAK', message: '转发 webhook 签名密钥至少需要 24 个字符，且不能使用示例值' } as const
  }
  return { ok: true, secret } as const
}

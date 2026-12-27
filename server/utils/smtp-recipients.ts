type SmtpResult = {
  accepted?: unknown[]
  rejected?: unknown[]
  rejectedErrors?: Array<{ recipient?: unknown, responseCode?: number, response?: string, message?: string }>
  envelope?: { to?: string[] }
}

function mailbox(value: unknown) {
  if (value && typeof value === 'object' && 'address' in value) value = value.address
  if (typeof value !== 'string') return ''
  return (value.match(/<([^<>]+)>$/)?.[1] ?? value).trim()
}

function addresses(values: unknown[]) {
  const unique = new Map<string, string>()
  for (const value of values) {
    const address = mailbox(value)
    if (address) unique.set(address.toLowerCase(), address)
  }
  return unique
}

// Nodemailer resolves mixed RCPT responses and rejects the promise if every RCPT failed.
export function smtpRecipients(source: unknown, submitted?: string[]) {
  const info = (source ?? {}) as SmtpResult
  const rejectedErrors = (info.rejectedErrors ?? []).map(error => ({
    recipient: mailbox(error.recipient),
    responseCode: error.responseCode,
    message: (error.response || error.message || '').slice(0, 500),
  }))
  const rejected = addresses([...(info.rejected ?? []), ...rejectedErrors.map(error => error.recipient)])
  // A thrown SMTP error has no confirmed DATA acceptance, even if RCPT succeeded.
  const envelope = submitted ? addresses(info.envelope?.to ?? submitted) : new Map<string, string>()
  const accepted = submitted && info.accepted ? addresses(info.accepted) : new Map(envelope)
  if (!info.accepted) {
    for (const key of rejected.keys()) accepted.delete(key)
  } else if (submitted && (!accepted.size || rejectedErrors.some(error => !error.recipient))) {
    for (const [key, address] of envelope) {
      if (!accepted.has(key)) rejected.set(key, address)
    }
  }
  // A duplicate mailbox can have both replies. Never retry an accepted address.
  for (const key of accepted.keys()) rejected.delete(key)
  return { accepted: [...accepted.values()], rejected: [...rejected.values()], rejectedErrors }
}

export function partialDeliveryWarning(rejected: string[]) {
  return `部分发送失败，SMTP 拒绝了 ${rejected.join('、')}。请在发送记录中仅重试被拒绝的收件人。`
}

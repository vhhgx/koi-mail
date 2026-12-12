export function extractVerificationCode(subject: string, text: string): string | null {
  const combined = `${subject}\n${text}`
  if (!/(验证码|动态码|校验码|安全码|登录码|确认码|一次性密码|verification\s*code|security\s*code|login\s*code|one[- ]time|passcode|\botp\b)/i.test(combined)) {
    return null
  }
  const nearKeyword = combined.match(/(?:验证码|动态码|校验码|安全码|登录码|确认码|verification\s*code|security\s*code|login\s*code|passcode|otp)[^\w\u4e00-\u9fa5]{0,12}(?:is|为|是|:|：)?\s*([0-9]{4,8}|[A-Z0-9]{6})\b/i)
  if (nearKeyword?.[1]) {
    const candidate = nearKeyword[1].trim()
    if (!/^(19|20)\d{2}$/.test(candidate)) return candidate
  }
  const standaloneDigits = combined.match(/(?<![\d-])\b(\d{4,8})\b(?![\d-])/g) || []
  for (const digits of standaloneDigits) {
    if (/^(19|20)\d{2}$/.test(digits)) continue
    return digits
  }
  return null
}

export function isInvoiceAttachment(filename: string, subject: string) {
  return /(发票|账单|收据|报销|水单|对账|invoice|receipt|billing|statement|tax)/i.test(`${filename} ${subject}`)
}

export function detectEmailSecurityAndTrackers(email: {
  fromAddress: string
  fromName?: string | null
  subject?: string | null
  bodyHtml?: string | null
  bodyText?: string | null
  unsubscribeUrl?: string | null
  unsubscribeMailto?: string | null
}) {
  const html = email.bodyHtml || ''
  const trackerRegex = /<img[^>]*(?:width\s*=\s*["']?1["']?[^>]*height\s*=\s*["']?1["']?|height\s*=\s*["']?1["']?[^>]*width\s*=\s*["']?1["']?|open\.(?:substack|mailchimp|hubspot|sendgrid|klaviyo|mailgun)|pixel|track(?:er|ing)?\.(?:gif|png)|\/t\/o\/)/gi
  const trackerMatches = html.match(trackerRegex) || []

  let unsubscribeUrl = email.unsubscribeUrl || null
  let unsubscribeMailto = email.unsubscribeMailto || null
  if (!unsubscribeUrl && html) {
    const unsubMatch = html.match(/<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>[^<]*(?:unsubscribe|退订|取消订阅|管理订阅)[^<]*<\/a>/i)
    if (unsubMatch?.[1]) unsubscribeUrl = unsubMatch[1]
  }

  const securityWarnings: Array<{ level: 'warning' | 'danger'; title: string; detail: string }> = []
  const fromLower = (email.fromAddress || '').toLowerCase()
  const fromNameLower = (email.fromName || '').toLowerCase()
  const domain = fromLower.split('@')[1] || ''
  const brandSpoofChecks = [
    { brand: 'paypal', official: ['paypal.com'] },
    { brand: 'apple', official: ['apple.com', 'icloud.com'] },
    { brand: 'microsoft', official: ['microsoft.com', 'outlook.com', 'office365.com'] },
    { brand: 'google', official: ['google.com', 'gmail.com', 'accounts.google.com'] },
    { brand: 'github', official: ['github.com'] },
    { brand: 'alipay', official: ['alipay.com', 'antgroup.com'] },
  ]
  for (const check of brandSpoofChecks) {
    if (fromNameLower.includes(check.brand) && domain && !check.official.some((d) => domain === d || domain.endsWith(`.${d}`))) {
      securityWarnings.push({
        level: 'danger',
        title: '疑似伪造发件人域名',
        detail: `发件人显示名称包含「${check.brand}」，但实际发件域名为「${domain}」，请谨慎点击链接或输入密码。`,
      })
      break
    }
  }
  if (/(urgent|suspend|verify immediately|账号异常|立即冻结|安全警告)/i.test(email.subject || '') && /(http:\/\/\d+\.\d+\.\d+\.\d+|bit\.ly|tinyurl)/i.test(`${html} ${email.bodyText || ''}`)) {
    securityWarnings.push({
      level: 'warning',
      title: '包含可疑紧迫措辞与短链/IP 链接',
      detail: '邮件同时包含紧急催促措辞与短链接/裸 IP 地址，请核实发件人身份。',
    })
  }

  return {
    trackerCount: trackerMatches.length,
    unsubscribeUrl,
    unsubscribeMailto,
    securityWarnings,
  }
}

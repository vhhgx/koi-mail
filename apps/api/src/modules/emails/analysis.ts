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

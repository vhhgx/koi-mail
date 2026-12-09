import { formatBackendMessage } from '~/composables/useMailFormatters'
import type { AccountSummary } from '~/types/mail'

export type DiagnosticGuide = {
  title: string
  summary: string
  whatToCheck: string
  steps: string[]
  rawMessage: string
}

export function hasAccountIssue(account: Pick<AccountSummary, 'status' | 'lastError'> | null | undefined): boolean {
  if (!account) return false
  return Boolean(account.lastError || account.status === 'error')
}

export function getAccountErrorSummary(account: Pick<AccountSummary, 'status' | 'lastError'> | null | undefined): string {
  if (!account) return ''
  const raw = account.lastError?.trim()
  if (!raw) {
    return account.status === 'error' ? '账号处于异常状态，建议点击测试连接排查' : ''
  }
  return buildDiagnosticGuide(raw).summary
}

export function buildDiagnosticGuide(rawMessage: string): DiagnosticGuide {
  const formatted = formatBackendMessage(rawMessage)
  const lower = rawMessage.toLowerCase()

  if (
    /auth|invalid credentials|authentication failed|login failed|535|command failed|wrong password|authorize|unsafe login|select.*unsafe/i.test(lower)
  ) {
    return {
      title: '账号认证失败（密码 / 授权码问题）',
      summary: '登录认证被拒，请检查授权码或 IMAP/SMTP 服务开关',
      whatToCheck: '邮箱密码/16 位客户端授权码是否正确、是否已过期，以及邮箱网页端是否开启了 IMAP/SMTP 服务。',
      steps: [
        '登录对应邮箱网页端，确认「设置 → 账户/客户端设置」已开启 IMAP/SMTP 服务。',
        'QQ / 163 / 126 / Gmail / 企业邮请填写专用「授权码」或「应用专用密码」，不要填网页登录密码。',
        '核对「IMAP 用户名」和「SMTP 用户名」是否为完整邮箱地址，然后在下方「连接与基本配置」重新填入密码并保存。',
        '保存后点击「测试 IMAP」和「测试 SMTP」验证是否恢复正常。',
      ],
      rawMessage: formatted,
    }
  }

  if (
    /oauth|invalid_grant|refresh token|revoked|reconnect required/i.test(lower)
  ) {
    return {
      title: 'OAuth 授权已失效',
      summary: 'OAuth 令牌已过期或被撤销，需要重新授权或改用应用专用密码',
      whatToCheck: 'OAuth Refresh Token 是否被撤销、回调地址是否变更，或改用应用专用密码连接。',
      steps: [
        '如继续使用 OAuth，请在诊断页点击「重新连接 OAuth」完成重新授权。',
        '如不再使用 OAuth，可删除该账号后改用应用专用密码重新添加。',
      ],
      rawMessage: formatted,
    }
  }

  if (
    /etimedout|timeout|econnrefused|enotfound|ehostunreach|econnreset|socket|network|getaddrinfo|connection closed|unexpected close/i.test(lower)
  ) {
    return {
      title: '无法连接到邮件服务器（网络 / 主机 / 端口问题）',
      summary: '连接服务器超时或被拒绝，请检查主机名、端口与网络环境',
      whatToCheck: 'IMAP/SMTP 服务器主机地址、端口号是否填写正确，以及当前机器网络能否访问该邮件服务器。',
      steps: [
        '核对「连接与基本配置」中的 IMAP 主机与端口（常见 993 + TLS）以及 SMTP 主机与端口（常见 465 + TLS 或 587 关闭直连 TLS）。',
        '如果是海外邮箱（如 Gmail / Outlook），确认当前运行后端服务的网络环境能够直连或已配置好代理。',
        '如果是企业邮箱，核对是否需要使用专属机房/海外节点域名（例如 hwimap / imaphz）。',
        '修改保存后点击「测试 IMAP」和「测试 SMTP」确认连通性。',
      ],
      rawMessage: formatted,
    }
  }

  if (
    /tls|ssl|wrong version number|certificate|self signed|handshake/i.test(lower)
  ) {
    return {
      title: 'TLS / SSL 加密握手失败',
      summary: '端口与 TLS 加密开关不匹配，请核对加密设置',
      whatToCheck: '端口与 TLS 开关组合是否正确（993/465 应开启 TLS；143/587/25 应关闭直连 TLS）。',
      steps: [
        '确认 IMAP 端口 993 开启 TLS，若使用 143 端口请关闭 TLS。',
        '确认 SMTP 端口 465 或 994 开启 TLS，若使用 587 或 25 端口请关闭 TLS（走 STARTTLS）。',
        '调整后保存，再点击「测试 IMAP / SMTP」验证。',
      ],
      rawMessage: formatted,
    }
  }

  if (
    /incomplete|required|missing|mail_secret|未配置|不能为空/i.test(lower)
  ) {
    return {
      title: '账号连接配置不完整',
      summary: '缺少必要的服务器参数或密钥配置',
      whatToCheck: 'IMAP/SMTP 主机、端口、用户名、密码以及服务端 MAIL_SECRET 配置是否完整。',
      steps: [
        '在「连接与基本配置」中补齐 IMAP 主机、端口、SMTP 主机、端口与密码/授权码。',
        '如果提示凭据密钥问题，请检查服务端 .env 中的 MAIL_SECRET 配置。',
      ],
      rawMessage: formatted,
    }
  }

  return {
    title: '邮箱同步或连接出现异常',
    summary: formatted.length > 56 ? `${formatted.slice(0, 56)}…` : formatted,
    whatToCheck: '最近一次同步或连接返回了错误，请结合下方原始错误排查服务器配置与账号状态。',
    steps: [
      '先点击「测试 IMAP」和「测试 SMTP」，确认是收信还是发信环节报错。',
      '若测试通过，点击「立即同步」清除旧的错误状态。',
      '若测试仍报错，请核对主机地址、端口、TLS 开关与密码/授权码是否正确。',
    ],
    rawMessage: formatted,
  }
}

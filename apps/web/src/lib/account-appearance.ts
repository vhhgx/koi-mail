export type AccountAppearanceLike = {
  id: string
  email: string
  provider?: string | null
  displayName?: string | null
  alias?: string | null
  color?: string | null
  host?: string | null
}

export type AccountColorPreset = {
  value: string
  label: string
}

export const ACCOUNT_COLOR_PRESETS: AccountColorPreset[] = [
  { value: '#2563eb', label: '钴蓝' },
  { value: '#059669', label: '翠绿' },
  { value: '#d97706', label: '琥珀' },
  { value: '#e11d48', label: '玫红' },
  { value: '#6366f1', label: '靛紫' },
  { value: '#0891b2', label: '青蓝' },
  { value: '#ea580c', label: '橘橙' },
  { value: '#9333ea', label: '紫罗兰' },
  { value: '#0d9488', label: '松石' },
  { value: '#64748b', label: '岩灰' },
]

export type ProviderBadgeInfo = {
  key: string
  label: string
  shortLabel: string
  badgeClass: string
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

function hashValue(value: string) {
  return [...value].reduce((sum, char) => sum + char.charCodeAt(0), 0)
}

export function resolveAccountColor(account: Pick<AccountAppearanceLike, 'id' | 'color'>): string {
  const custom = account.color?.trim()
  if (custom && HEX_COLOR_RE.test(custom)) {
    return custom.toLowerCase()
  }
  const index = hashValue(account.id || 'default') % ACCOUNT_COLOR_PRESETS.length
  return ACCOUNT_COLOR_PRESETS[index].value
}

/**
 * 首页邮件列表与侧栏优先展示「邮箱备注名 (alias)」；
 * 若未设置备注名，首页列表退回到邮箱前缀，侧栏退回到完整邮箱地址。
 */
export function getAccountSidebarLabel(account: Pick<AccountAppearanceLike, 'email' | 'alias'>): string {
  const alias = account.alias?.trim()
  if (alias) return alias
  return account.email
}

export function getAccountCardLabel(account: Pick<AccountAppearanceLike, 'email' | 'alias'>): string {
  const alias = account.alias?.trim()
  if (alias) return alias
  return account.email.split('@')[0] || account.email
}

export function detectAccountProvider(account: Pick<AccountAppearanceLike, 'email' | 'provider' | 'host'>): ProviderBadgeInfo {
  const email = (account.email || '').toLowerCase()
  const domain = email.split('@')[1] || ''
  const host = (account.host || '').toLowerCase()
  const provider = (account.provider || '').toLowerCase()

  if (provider === 'gmail' || domain === 'gmail.com' || domain === 'googlemail.com' || host.includes('gmail.com')) {
    return {
      key: 'gmail',
      label: 'Gmail',
      shortLabel: 'Gmail',
      badgeClass: 'bg-red-500/12 text-red-700 dark:bg-red-400/15 dark:text-red-300',
    }
  }

  if (
    provider === 'outlook'
    || domain === 'outlook.com'
    || domain === 'hotmail.com'
    || domain === 'live.com'
    || domain === 'msn.com'
    || host.includes('office365.com')
    || host.includes('outlook.')
  ) {
    return {
      key: 'outlook',
      label: 'Outlook',
      shortLabel: 'Outlook',
      badgeClass: 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300',
    }
  }

  if (host.includes('exmail.qq.com')) {
    return {
      key: 'exmail-qq',
      label: '腾讯企业邮',
      shortLabel: '企邮',
      badgeClass: 'bg-blue-500/12 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300',
    }
  }

  if (domain === 'foxmail.com') {
    return {
      key: 'foxmail',
      label: 'Foxmail',
      shortLabel: 'Fox',
      badgeClass: 'bg-amber-500/14 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
    }
  }

  if (domain === 'qq.com' || host.includes('imap.qq.com') || host.includes('smtp.qq.com')) {
    return {
      key: 'qq',
      label: 'QQ 邮箱',
      shortLabel: 'QQ',
      badgeClass: 'bg-amber-500/14 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
    }
  }

  if (host.includes('qiye.163.com')) {
    return {
      key: 'qiye-163',
      label: '网易企业邮',
      shortLabel: '网易企',
      badgeClass: 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
    }
  }

  if (domain === '163.com' || host.includes('163.com')) {
    return {
      key: '163',
      label: '网易 163',
      shortLabel: '163',
      badgeClass: 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
    }
  }

  if (domain === '126.com' || host.includes('126.com')) {
    return {
      key: '126',
      label: '网易 126',
      shortLabel: '126',
      badgeClass: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
    }
  }

  if (domain === 'yeah.net' || host.includes('yeah.net')) {
    return {
      key: 'yeah',
      label: '网易 yeah',
      shortLabel: 'Yeah',
      badgeClass: 'bg-teal-500/12 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300',
    }
  }

  if (host.includes('aliyun.com') || host.includes('mxhichina.com') || domain === 'aliyun.com') {
    return {
      key: 'aliyun',
      label: '阿里邮箱',
      shortLabel: '阿里',
      badgeClass: 'bg-orange-500/12 text-orange-700 dark:bg-orange-400/15 dark:text-orange-300',
    }
  }

  if (host.includes('huaweicloud.com')) {
    return {
      key: 'huaweicloud',
      label: '华为云邮箱',
      shortLabel: '华为',
      badgeClass: 'bg-red-500/12 text-red-700 dark:bg-red-400/15 dark:text-red-300',
    }
  }

  if (domain === 'icloud.com' || domain === 'me.com' || host.includes('mail.me.com')) {
    return {
      key: 'icloud',
      label: 'iCloud',
      shortLabel: 'iCloud',
      badgeClass: 'bg-cyan-500/12 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-300',
    }
  }

  if (domain === 'sina.com' || domain === 'sina.cn' || host.includes('sina.')) {
    return {
      key: 'sina',
      label: '新浪邮箱',
      shortLabel: '新浪',
      badgeClass: 'bg-amber-500/14 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
    }
  }

  if (domain === 'sohu.com' || host.includes('sohu.')) {
    return {
      key: 'sohu',
      label: '搜狐邮箱',
      shortLabel: '搜狐',
      badgeClass: 'bg-yellow-500/14 text-yellow-800 dark:bg-yellow-400/15 dark:text-yellow-300',
    }
  }

  if (host.includes('zoho.')) {
    return {
      key: 'zoho',
      label: 'Zoho',
      shortLabel: 'Zoho',
      badgeClass: 'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300',
    }
  }

  return {
    key: 'custom',
    label: '自定义 IMAP',
    shortLabel: 'IMAP',
    badgeClass: 'bg-black/[0.06] text-muted-foreground dark:bg-white/[0.08]',
  }
}

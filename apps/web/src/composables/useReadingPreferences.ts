import { computed, ref } from 'vue'

export type FontSizeLevel = '85' | '92' | '100' | '110' | '120' | '135' | '150'

export type FontSizeOption = {
  id: FontSizeLevel
  label: string
  uiScale: number
  bodyPx: number
  hint: string
}

export const FONT_SIZE_OPTIONS: FontSizeOption[] = [
  { id: '85', label: '极小', uiScale: 1.0, bodyPx: 15, hint: '超紧凑排布（85%）' },
  { id: '92', label: '偏小', uiScale: 1.1, bodyPx: 17, hint: '轻度紧凑（92%）' },
  { id: '100', label: '标准', uiScale: 1.2, bodyPx: 18, hint: '默认清晰标准字号' },
  { id: '110', label: '110%', uiScale: 1.32, bodyPx: 20, hint: '全局轻度放大' },
  { id: '120', label: '120%', uiScale: 1.44, bodyPx: 22, hint: '适合高分屏手机' },
  { id: '135', label: '135%', uiScale: 1.62, bodyPx: 24, hint: '全局特大显示' },
  { id: '150', label: '150%', uiScale: 1.8, bodyPx: 27, hint: '全局超大显示' },
]

export const FONT_PRESET_OPTIONS: Array<{ value: string; label: string; desc: string }> = [
  { value: '', label: '邮件系统自带', desc: 'D-DIN 数字英文 + 阿里巴巴普惠体 3.0' },
  { value: 'system-ui', label: '设备系统自带', desc: '跟随手机或电脑操作系统原生字体' },
]

const FONT_CACHE_KEY = 'lumina.preferred-font'
const FONT_SIZE_CACHE_KEY = 'lumina.font-size-level'
const MOBILE_SWIPE_CACHE_KEY = 'lumina.mobile-swipe-nav'

function readFont(): string {
  if (typeof window === 'undefined') return ''
  try {
    return (localStorage.getItem(FONT_CACHE_KEY) || '').trim()
  } catch {
    return ''
  }
}

function readFontSize(): FontSizeLevel {
  if (typeof window === 'undefined') return '100'
  try {
    const raw = localStorage.getItem(FONT_SIZE_CACHE_KEY)
    if (FONT_SIZE_OPTIONS.some((opt) => opt.id === raw)) {
      return raw as FontSizeLevel
    }
  } catch {}
  return '100'
}

function readMobileSwipe(): boolean {
  if (typeof window === 'undefined') return true
  try {
    const raw = localStorage.getItem(MOBILE_SWIPE_CACHE_KEY)
    if (raw === '0') return false
    if (raw === '1') return true
  } catch {}
  return true
}

const preferredFont = ref<string>(readFont())
const fontSizeLevel = ref<FontSizeLevel>(readFontSize())
const mobileSwipeNav = ref<boolean>(readMobileSwipe())

export function applyReadingPreferencesToDom() {
  if (typeof document === 'undefined') return
  const root = document.documentElement

  const font = preferredFont.value.trim()
  if (!font) {
    root.style.removeProperty('--font-user')
  } else if (font === 'system-ui' || font === 'sans-serif' || font === 'serif' || font === 'monospace') {
    root.style.setProperty('--font-user', font)
  } else {
    root.style.setProperty('--font-user', JSON.stringify(font))
  }

  const sizeOption = FONT_SIZE_OPTIONS.find((item) => item.id === fontSizeLevel.value) ?? FONT_SIZE_OPTIONS[2]
  root.style.setProperty('--lumina-font-scale', String(sizeOption.uiScale))
  root.style.setProperty('--lumina-body-font-size', `${sizeOption.bodyPx}px`)
}

export function applyCachedReadingPreferences() {
  preferredFont.value = readFont()
  fontSizeLevel.value = readFontSize()
  mobileSwipeNav.value = readMobileSwipe()
  applyReadingPreferencesToDom()
}

export function useReadingPreferences() {
  const activeFontSizeOption = computed(() => (
    FONT_SIZE_OPTIONS.find((item) => item.id === fontSizeLevel.value) ?? FONT_SIZE_OPTIONS[2]
  ))

  const resolvedBodyFontFamily = computed(() => {
    const font = preferredFont.value.trim()
    const fallback = `'D-DIN', 'Alibaba PuHuiTi 3.0', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', system-ui, sans-serif`
    if (!font) return fallback
    if (font === 'system-ui' || font === 'sans-serif' || font === 'serif' || font === 'monospace') {
      return `${font}, ${fallback}`
    }
    return `${JSON.stringify(font)}, ${fallback}`
  })

  function setPreferredFont(value: string) {
    preferredFont.value = value.trim()
    try {
      if (preferredFont.value) localStorage.setItem(FONT_CACHE_KEY, preferredFont.value)
      else localStorage.removeItem(FONT_CACHE_KEY)
    } catch {}
    applyReadingPreferencesToDom()
  }

  function setFontSizeLevel(level: FontSizeLevel) {
    fontSizeLevel.value = level
    try {
      localStorage.setItem(FONT_SIZE_CACHE_KEY, level)
    } catch {}
    applyReadingPreferencesToDom()
  }

  function setMobileSwipeNav(enabled: boolean) {
    mobileSwipeNav.value = enabled
    try {
      localStorage.setItem(MOBILE_SWIPE_CACHE_KEY, enabled ? '1' : '0')
    } catch {}
  }

  return {
    preferredFont,
    fontSizeLevel,
    mobileSwipeNav,
    activeFontSizeOption,
    resolvedBodyFontFamily,
    setPreferredFont,
    setFontSizeLevel,
    setMobileSwipeNav,
  }
}

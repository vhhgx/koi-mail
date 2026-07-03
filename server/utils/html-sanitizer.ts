const blockedElementPattern = /<(script|style|iframe|object|embed|form|input|button|textarea|select|option|meta|base|link|svg|math|video|audio|source|track)\b[^>]*>[\s\S]*?<\/\1>/gi
const selfClosingBlockedElementPattern = /<(script|style|iframe|object|embed|form|input|button|textarea|select|option|meta|base|link|svg|math|video|audio|source|track)\b[^>]*\/?>/gi
const eventAttributePattern = /\s+on[a-z]+\s*=\s*(".*?"|'.*?'|[^\s>]+)/gi
const riskyAttributePattern = /\s+(srcset|poster|background|formaction)\s*=\s*(".*?"|'.*?'|[^\s>]+)/gi
const hrefAttributePattern = /\s+href\s*=\s*(".*?"|'.*?'|[^\s>]+)/gi
const srcAttributePattern = /\s+src\s*=\s*(".*?"|'.*?'|[^\s>]+)/gi
const styleAttributePattern = /\s+style\s*=\s*(".*?"|'.*?'|[^\s>]+)/gi
const imgTagPattern = /<img\b[^>]*\/?>/gi
const attributePattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g

type SanitizeEmailHtmlOptions = {
  transformImageSrc?: (src: string) => string | null
}

export function sanitizeEmailHtml(value: string | null | undefined, options: SanitizeEmailHtmlOptions = {}) {
  if (!value) {
    return ''
  }

  return value
    .replace(blockedElementPattern, '')
    .replace(selfClosingBlockedElementPattern, '')
    .replace(eventAttributePattern, '')
    .replace(imgTagPattern, (tag) => sanitizeImageTag(tag, options))
    .replace(riskyAttributePattern, '')
    .replace(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi, (match, tagName: string, attrs: string) => {
      if (tagName.toLowerCase() === 'img') {
        return match
      }

      const normalizedTagName = tagName.toLowerCase()
      const safeAttrs = attrs
        .replace(srcAttributePattern, '')
        .replace(styleAttributePattern, (_styleMatch, rawValue: string) => {
          const style = sanitizeInlineStyle(unquote(rawValue), normalizedTagName)
          return style ? ` style="${escapeAttribute(style)}"` : ''
        })

      return `<${tagName}${safeAttrs}>`
    })
    .replace(hrefAttributePattern, (_match, rawValue: string) => {
      const href = unquote(rawValue).trim()
      if (!isSafeHref(href)) {
        return ''
      }

      return ` href="${escapeAttribute(href)}" target="_blank" rel="noopener noreferrer nofollow"`
    })
}

function sanitizeInlineStyle(style: string, tagName: string) {
  if (!style) return ''

  const safeDeclarations: string[] = []
  for (const declaration of style.split(';')) {
    const [rawProperty, ...rawValueParts] = declaration.split(':')
    const property = rawProperty?.trim().toLowerCase()
    const value = rawValueParts.join(':').trim()
    if (!property || !value) continue

    if ((property === 'color' || property === 'background-color') && isSafeCssColor(value)) {
      safeDeclarations.push(`${property}: ${value}`)
      continue
    }

    if (property === 'font-size' && isSafeFontSize(value)) {
      safeDeclarations.push(`${property}: ${value}`)
      continue
    }

    if (property === 'text-align' && ['p', 'h1', 'h2'].includes(tagName) && ['left', 'center', 'right', 'justify'].includes(value.toLowerCase())) {
      safeDeclarations.push(`${property}: ${value.toLowerCase()}`)
    }
  }

  return safeDeclarations.join('; ')
}

function isSafeCssColor(value: string) {
  const normalized = value.trim().toLowerCase()
  if (normalized.includes('url') || normalized.includes('expression') || normalized.includes('\\')) return false
  return /^#[0-9a-f]{3,8}$/i.test(normalized)
    || /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(normalized)
    || /^hsla?\(\s*\d{1,3}\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(normalized)
}

function isSafeFontSize(value: string) {
  return /^(?:1[0-9]|2[0-4])(?:px|pt)$/i.test(value.trim())
}

function sanitizeImageTag(tag: string, options: SanitizeEmailHtmlOptions) {
  const src = getAttribute(tag, 'src')?.trim() ?? ''
  const alt = getAttribute(tag, 'alt')?.trim() ?? ''
  const width = normalizeDimension(getAttribute(tag, 'width'))
  const height = normalizeDimension(getAttribute(tag, 'height'))
  const transformedSrc = src ? options.transformImageSrc?.(src) ?? defaultImageSrc(src) : null
  const attrs = [
    transformedSrc ? `src="${escapeAttribute(transformedSrc)}"` : 'data-lumina-blocked-image="true"',
    alt ? `alt="${escapeAttribute(alt)}"` : 'alt=""',
    width ? `width="${width}"` : '',
    height ? `height="${height}"` : '',
    'loading="lazy"',
    'referrerpolicy="no-referrer"',
  ].filter(Boolean).join(' ')

  return `<img ${attrs}>`
}

function defaultImageSrc(src: string) {
  if (src.startsWith('data:image/') || src.startsWith('blob:') || src.startsWith('/api/images/')) {
    return src
  }

  return null
}

function unquote(value: string) {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1)
  }

  return value
}

function isSafeHref(value: string) {
  if (!value) {
    return false
  }

  if (value.startsWith('#') || value.startsWith('/')) {
    return true
  }

  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' || url.protocol === 'mailto:'
  } catch {
    return false
  }
}

function escapeAttribute(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function getAttribute(tag: string, name: string) {
  attributePattern.lastIndex = 0
  for (const match of tag.matchAll(attributePattern)) {
    if (match[1]?.toLowerCase() === name.toLowerCase()) {
      return match[3] ?? match[4] ?? match[5] ?? ''
    }
  }

  return null
}

function normalizeDimension(value: string | null) {
  if (!value) {
    return ''
  }

  const trimmed = value.trim()
  return /^\d{1,4}$/.test(trimmed) ? trimmed : ''
}

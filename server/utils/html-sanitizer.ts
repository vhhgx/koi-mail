import sanitizeHtml from 'sanitize-html'

type SanitizeEmailHtmlOptions = {
  transformImageSrc?: (src: string) => string | null
}

const ALLOWED_TAGS = [
  'a', 'abbr', 'b', 'bdi', 'bdo', 'blockquote', 'br', 'caption', 'cite', 'code',
  'col', 'colgroup', 'dd', 'del', 'details', 'dfn', 'div', 'dl', 'dt', 'em',
  'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img',
  'ins', 'kbd', 'li', 'mark', 'ol', 'p', 'pre', 'q', 'rp', 'rt', 'ruby', 's',
  'samp', 'small', 'span', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody',
  'td', 'tfoot', 'th', 'thead', 'time', 'tr', 'u', 'ul', 'wbr',
]

const ALLOWED_ATTRIBUTES: sanitizeHtml.IOptions['allowedAttributes'] = {
  a: ['href', 'title', 'target', 'rel', 'style'],
  img: ['src', 'alt', 'title', 'width', 'height', 'style', 'data-lumina-blocked-image'],
  td: ['colspan', 'rowspan', 'align', 'valign', 'width', 'style'],
  th: ['colspan', 'rowspan', 'align', 'valign', 'width', 'style'],
  table: ['align', 'width', 'cellpadding', 'cellspacing', 'border', 'style'],
  col: ['span', 'width', 'style'],
  colgroup: ['span', 'width', 'style'],
  '*': ['style', 'align', 'dir', 'lang', 'title'],
}

export function sanitizeEmailHtml(value: string | null | undefined, options: SanitizeEmailHtmlOptions = {}) {
  if (!value) {
    return ''
  }

  return sanitizeHtml(value, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
    allowedSchemes: ['http', 'https', 'mailto', 'tel', 'cid'],
    allowedSchemesByTag: {
      img: ['http', 'https', 'cid', 'data'],
      a: ['http', 'https', 'mailto', 'tel'],
    },
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    enforceHtmlBoundary: true,
    transformTags: {
      a: (tagName, attribs) => {
        const href = (attribs.href ?? '').trim()
        const safeAttribs: Record<string, string> = {}
        if (attribs.title) safeAttribs.title = attribs.title
        if (attribs.style) {
          const safeStyle = sanitizeInlineStyle(attribs.style, 'a')
          if (safeStyle) safeAttribs.style = safeStyle
        }
        if (isSafeHref(href)) {
          safeAttribs.href = href
          safeAttribs.target = '_blank'
          safeAttribs.rel = 'noopener noreferrer nofollow'
        }
        return { tagName, attribs: safeAttribs }
      },
      img: (tagName, attribs) => {
        const rawSrc = (attribs.src ?? '').trim()
        const transformed = options.transformImageSrc ? options.transformImageSrc(rawSrc) : rawSrc
        const safeAttribs: Record<string, string> = {}
        if (attribs.alt) safeAttribs.alt = attribs.alt
        if (attribs.title) safeAttribs.title = attribs.title
        if (attribs.width && /^\d{1,4}(px|%)?$/.test(attribs.width.trim())) safeAttribs.width = attribs.width.trim()
        if (attribs.height && /^\d{1,4}(px|%)?$/.test(attribs.height.trim())) safeAttribs.height = attribs.height.trim()
        if (attribs.style) {
          const safeStyle = sanitizeInlineStyle(attribs.style, 'img')
          if (safeStyle) safeAttribs.style = safeStyle
        }
        if (transformed && isSafeImageSrc(transformed)) {
          safeAttribs.src = transformed
        } else {
          safeAttribs['data-lumina-blocked-image'] = 'true'
        }
        return { tagName, attribs: safeAttribs }
      },
      '*': (tagName, attribs) => {
        const next = { ...attribs }
        if (next.style) {
          const safeStyle = sanitizeInlineStyle(next.style, tagName)
          if (safeStyle) next.style = safeStyle
          else delete next.style
        }
        return { tagName, attribs: next }
      },
    },
  })
}

function isSafeHref(href: string) {
  if (!href) return false
  if (href.startsWith('//')) return false
  if (href.startsWith('#')) return true
  try {
    const parsed = new URL(href)
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol)
  } catch {
    return false
  }
}

function isSafeImageSrc(src: string) {
  if (!src) return false
  if (src.startsWith('/api/')) return true
  if (src.startsWith('cid:')) return true
  if (/^data:image\/(png|jpeg|jpg|gif|webp|avif);base64,[a-z0-9+/=]+$/i.test(src)) return true
  try {
    const parsed = new URL(src)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

const SAFE_CSS_PROPERTIES = new Set([
  'color', 'background-color', 'font-size', 'font-weight', 'font-style',
  'text-decoration', 'text-align', 'line-height', 'margin', 'margin-top',
  'margin-right', 'margin-bottom', 'margin-left', 'padding', 'padding-top',
  'padding-right', 'padding-bottom', 'padding-left', 'border', 'border-top',
  'border-right', 'border-bottom', 'border-left', 'border-color', 'border-radius',
  'width', 'max-width', 'height', 'max-height', 'vertical-align', 'white-space',
  'display', 'list-style-type', 'border-collapse',
])

function sanitizeInlineStyle(style: string, _tagName: string) {
  if (!style) return ''
  const safeDeclarations: string[] = []
  for (const declaration of style.split(';')) {
    const colonIdx = declaration.indexOf(':')
    if (colonIdx <= 0) continue
    const property = declaration.slice(0, colonIdx).trim().toLowerCase()
    const value = declaration.slice(colonIdx + 1).trim()
    if (!property || !value || !SAFE_CSS_PROPERTIES.has(property)) continue
    if (/url\s*\(|expression\s*\(|javascript:|@import|behavior:/i.test(value)) continue
    if (property === 'display' && !/^(block|inline|inline-block|table|table-cell|table-row|none)$/i.test(value)) continue
    safeDeclarations.push(`${property}: ${value}`)
  }
  return safeDeclarations.join('; ')
}

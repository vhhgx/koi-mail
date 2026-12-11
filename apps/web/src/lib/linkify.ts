/**
 * 把正文里的裸 URL 补成可点击链接。
 *
 * 安全约束（顺序不可调换）：
 * 1. 必须在 DOMPurify 净化**之后**、且只操作已解析的 DOM 文本节点。
 *    绝不能用正则替换 HTML 字符串再写回 innerHTML —— 那等于把未净化的
 *    字符串重新注入 DOM，正文里的 `"><img onerror=...>` 会破出属性上下文。
 * 2. 候选串必须经 new URL() 解析并白名单协议，不能只靠正则判断。
 * 3. 拒绝反斜杠（浏览器会把 \ 归一化成 /，导致 https://good.com\@evil.com 实际跳 evil.com）
 *    与内嵌凭据（https://user:pass@evil.com）。
 */

export type LinkRange = { start: number, end: number, text: string, url: string }

// 简单字符类，无嵌套量词，不存在灾难性回溯。
// 必须排除 CJK 与全角标点：中文邮件里 URL 后常直接跟中文而无空格，
// 否则 "https://a.test/x，后续" 会把「，后续」一起吞进链接。
const URL_PATTERN = /https?:\/\/[^\s<>"'`\\\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]+/gi

//  prose 里紧跟 URL 的标点不属于链接
const TRAILING_PUNCTUATION = /[.,;:!?'"`»》】）\]。，；：！？、]+$/
const CLOSERS: Record<string, string> = { ')': '(', ']': '[', '}': '{' }

function trimCandidate(raw: string) {
  let value = raw.replace(TRAILING_PUNCTUATION, '')
  // 括号类只有在没有配对开启符时才剥离，避免截断 wiki 类合法 URL
  for (const closer of [')', ']', '}']) {
    while (value.endsWith(closer)) {
      const opens = value.split(CLOSERS[closer]!).length - 1
      const closes = value.split(closer).length - 1
      if (closes <= opens) break
      value = value.slice(0, -1)
    }
  }
  return value.replace(TRAILING_PUNCTUATION, '')
}

export function toSafeHttpUrl(candidate: string): string | null {
  if (!candidate || candidate.includes('\\')) return null
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (parsed.username || parsed.password) return null
  if (!parsed.hostname) return null
  return candidate
}

/** 纯函数：找出一段文本里可安全链接化的区间。上限用于约束大正文的开销。 */
export function findLinkRanges(text: string, maxLinks = 200): LinkRange[] {
  if (!text || maxLinks <= 0) return []
  const ranges: LinkRange[] = []
  URL_PATTERN.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = URL_PATTERN.exec(text)) !== null) {
    const raw = match[0]
    const trimmed = trimCandidate(raw)
    const url = toSafeHttpUrl(trimmed)
    if (url) {
      ranges.push({ start: match.index, end: match.index + trimmed.length, text: trimmed, url })
      if (ranges.length >= maxLinks) break
    }
    // 被拒绝的候选也要推进，避免死循环
    if (match.index === URL_PATTERN.lastIndex) URL_PATTERN.lastIndex += 1
  }
  return ranges
}

const SKIP_ANCESTORS = 'a, code, pre, script, style, textarea'

/**
 * 在已净化的 DOM 上就地补链接。只创建元素与文本节点，不写 innerHTML。
 * 返回新建的链接数。
 */
export function linkifyElement(root: HTMLElement, maxLinks = 200): number {
  const doc = root.ownerDocument
  if (!doc) return 0

  // 先收集再改写：边遍历边替换会让 TreeWalker 失效。
  const targets: Text[] = []
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let current = walker.nextNode()
  while (current) {
    const textNode = current as Text
    const value = textNode.nodeValue ?? ''
    const parent = textNode.parentElement
    if (value && /https?:\/\//i.test(value) && parent && !parent.closest(SKIP_ANCESTORS)) {
      targets.push(textNode)
    }
    current = walker.nextNode()
  }

  let created = 0
  for (const textNode of targets) {
    if (created >= maxLinks) break
    const value = textNode.nodeValue ?? ''
    const ranges = findLinkRanges(value, maxLinks - created)
    if (!ranges.length) continue

    const fragment = doc.createDocumentFragment()
    let cursor = 0
    for (const range of ranges) {
      if (range.start > cursor) {
        fragment.appendChild(doc.createTextNode(value.slice(cursor, range.start)))
      }
      const anchor = doc.createElement('a')
      // 用属性赋值而非拼接字符串；textContent 保证匹配到的文字永远是纯文本。
      anchor.href = range.url
      anchor.textContent = range.text
      anchor.target = '_blank'
      anchor.rel = 'noopener noreferrer nofollow'
      fragment.appendChild(anchor)
      cursor = range.end
      created += 1
    }
    if (cursor < value.length) {
      fragment.appendChild(doc.createTextNode(value.slice(cursor)))
    }
    textNode.parentNode?.replaceChild(fragment, textNode)
  }
  return created
}
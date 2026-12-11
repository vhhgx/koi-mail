import { describe, expect, it } from 'vitest'
import { findLinkRanges, toSafeHttpUrl } from '../apps/web/src/lib/linkify.js'

describe('toSafeHttpUrl', () => {
  it('accepts http and https', () => {
    expect(toSafeHttpUrl('https://example.com/a')).toBe('https://example.com/a')
    expect(toSafeHttpUrl('http://example.com')).toBe('http://example.com')
  })

  it('rejects script-bearing schemes', () => {
    for (const url of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>', 'vbscript:msgbox', 'file:///etc/passwd']) {
      expect(toSafeHttpUrl(url), url).toBeNull()
    }
  })

  it('rejects backslashes (browser normalizes them to /)', () => {
    expect(toSafeHttpUrl('https://good.com\\@evil.com')).toBeNull()
    expect(toSafeHttpUrl('https://good.com\\evil.com')).toBeNull()
  })

  it('rejects embedded credentials', () => {
    expect(toSafeHttpUrl('https://user:pass@evil.com')).toBeNull()
    expect(toSafeHttpUrl('https://user@evil.com')).toBeNull()
  })

  it('rejects malformed input', () => {
    expect(toSafeHttpUrl('https://')).toBeNull()
    expect(toSafeHttpUrl('not a url')).toBeNull()
    expect(toSafeHttpUrl('')).toBeNull()
  })
})

describe('findLinkRanges', () => {
  it('finds a bare https URL in plain text', () => {
    const text = '详见 https://github.com/settings/tokens 谢谢'
    const ranges = findLinkRanges(text)
    expect(ranges).toHaveLength(1)
    expect(ranges[0]!.text).toBe('https://github.com/settings/tokens')
    expect(text.slice(ranges[0]!.start, ranges[0]!.end)).toBe('https://github.com/settings/tokens')
  })

  it('finds multiple URLs and keeps offsets correct', () => {
    const text = 'a https://one.test/x b https://two.test/y c'
    const ranges = findLinkRanges(text)
    expect(ranges.map((r) => r.text)).toEqual(['https://one.test/x', 'https://two.test/y'])
    for (const r of ranges) expect(text.slice(r.start, r.end)).toBe(r.text)
  })

  it('does not match bare www or domain-only text', () => {
    expect(findLinkRanges('visit www.example.com or example.com')).toEqual([])
    expect(findLinkRanges('version 1.2.3 and file a.com')).toEqual([])
  })

  it('strips trailing ascii and CJK punctuation', () => {
    expect(findLinkRanges('see https://a.test/x.')[0]!.text).toBe('https://a.test/x')
    expect(findLinkRanges('见 https://a.test/x。')[0]!.text).toBe('https://a.test/x')
    expect(findLinkRanges('见 https://a.test/x，后续')[0]!.text).toBe('https://a.test/x')
    expect(findLinkRanges('https://a.test/x;')[0]!.text).toBe('https://a.test/x')
  })

  it('keeps balanced parentheses inside a URL', () => {
    expect(findLinkRanges('https://en.wikipedia.org/wiki/A_(b)')[0]!.text).toBe('https://en.wikipedia.org/wiki/A_(b)')
  })

  it('strips an unbalanced closing parenthesis', () => {
    expect(findLinkRanges('(see https://a.test/x)')[0]!.text).toBe('https://a.test/x')
  })

  it('stops before quote/angle brackets so markup cannot leak into the href', () => {
    const text = 'https://a.test"><img src=x onerror=alert(1)>'
    const ranges = findLinkRanges(text)
    expect(ranges).toHaveLength(1)
    expect(ranges[0]!.text).toBe('https://a.test')
    expect(ranges[0]!.url).toBe('https://a.test')
  })

  it('stops at a backslash instead of linking to the spoofed host', () => {
    const ranges = findLinkRanges('https://good.com\\@evil.com')
    expect(ranges).toHaveLength(1)
    expect(ranges[0]!.text).toBe('https://good.com')
  })

  it('never linkifies a non-http scheme even if it looks like a URL', () => {
    expect(findLinkRanges('javascript:alert(1)')).toEqual([])
    // data: 前缀本身不会被链接化；其中内嵌的 http URL 仍是普通 http 链接，不构成脚本执行
    const ranges = findLinkRanges('data:text/html,https://evil.test')
    expect(ranges).toHaveLength(1)
    expect(ranges[0]!.url).toBe('https://evil.test')
    expect(ranges[0]!.url.startsWith('https://')).toBe(true)
  })

  it('does not swallow following CJK text when there is no space', () => {
    expect(findLinkRanges('见 https://a.test/x，后续')[0]!.text).toBe('https://a.test/x')
    expect(findLinkRanges('访问https://a.test/x。谢谢')[0]!.text).toBe('https://a.test/x')
    expect(findLinkRanges('https://a.test/x【说明】')[0]!.text).toBe('https://a.test/x')
  })

  it('preserves query strings and fragments', () => {
    const url = 'https://a.test/p?x=1&y=2#frag'
    expect(findLinkRanges(url)[0]!.text).toBe(url)
  })

  it('honours the maxLinks cap', () => {
    const text = Array.from({ length: 50 }, (_, i) => `https://a.test/${i}`).join(' ')
    expect(findLinkRanges(text, 5)).toHaveLength(5)
    expect(findLinkRanges(text, 0)).toEqual([])
  })

  it('returns empty for empty or URL-free text', () => {
    expect(findLinkRanges('')).toEqual([])
    expect(findLinkRanges('普通正文，没有链接')).toEqual([])
  })

  it('handles a long body without catastrophic backtracking', () => {
    const text = `${'x'.repeat(20000)} https://a.test/end ${'y'.repeat(20000)}`
    const started = Date.now()
    const ranges = findLinkRanges(text)
    expect(ranges).toHaveLength(1)
    expect(Date.now() - started).toBeLessThan(1000)
  })
})
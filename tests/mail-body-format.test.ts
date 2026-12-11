import { describe, expect, it } from 'vitest'
import { textToHtmlBlocks, withBodyFallback } from '../server/utils/real-mail.js'

describe('textToHtmlBlocks', () => {
  it('splits blank-line separated blocks into paragraphs', () => {
    expect(textToHtmlBlocks('第一段\n\n第二段')).toBe('<p>第一段</p><p>第二段</p>')
  })

  it('converts single newlines to <br> inside a paragraph', () => {
    expect(textToHtmlBlocks('第一行\n第二行')).toBe('<p>第一行<br>第二行</p>')
  })

  it('handles the quick-reply payload that previously lost all line breaks', () => {
    const text = '你好，\n\n收到，明天上午给你答复。\n\n谢谢'
    expect(textToHtmlBlocks(text)).toBe('<p>你好，</p><p>收到，明天上午给你答复。</p><p>谢谢</p>')
  })

  it('normalizes CRLF and lone CR', () => {
    expect(textToHtmlBlocks('a\r\n\r\nb')).toBe('<p>a</p><p>b</p>')
    expect(textToHtmlBlocks('a\r\nb')).toBe('<p>a<br>b</p>')
    expect(textToHtmlBlocks('a\rb')).toBe('<p>a<br>b</p>')
  })

  it('treats three or more newlines as one paragraph break', () => {
    expect(textToHtmlBlocks('a\n\n\n\nb')).toBe('<p>a</p><p>b</p>')
  })

  it('escapes html so body text cannot inject markup', () => {
    const out = textToHtmlBlocks('<script>alert(1)</script> & "quoted"')
    expect(out).not.toContain('<script')
    expect(out).toContain('&lt;script&gt;')
    expect(out).toContain('&amp;')
    expect(out).toContain('&quot;')
  })

  it('returns empty string for empty or whitespace-only input', () => {
    expect(textToHtmlBlocks('')).toBe('')
    expect(textToHtmlBlocks('   \n\n  ')).toBe('')
  })

  it('trims leading/trailing blank lines instead of emitting empty paragraphs', () => {
    expect(textToHtmlBlocks('\n\n正文\n\n')).toBe('<p>正文</p>')
  })
})

describe('withBodyFallback', () => {
  it('generates line-break-preserving HTML when only bodyText is supplied', () => {
    const out = withBodyFallback({ bodyText: '你好，\n\n明天答复。\n谢谢' })
    expect(out.bodyHtml).toBe('<p>你好，</p><p>明天答复。<br>谢谢</p>')
    expect(out.bodyText).toBe('你好，\n\n明天答复。\n谢谢')
  })

  it('never collapses a multi-line text body into a single <p> without <br>', () => {
    const out = withBodyFallback({ bodyText: 'a\nb\nc' })
    expect(out.bodyHtml).toContain('<br>')
    expect(out.bodyHtml).not.toBe('<p>a\nb\nc</p>')
  })

  it('leaves an existing bodyHtml untouched', () => {
    const html = '<p>已有 <strong>HTML</strong></p>'
    const out = withBodyFallback({ bodyText: 'plain', bodyHtml: html })
    expect(out.bodyHtml).toBe(html)
  })

  it('derives bodyText from html when only html is supplied', () => {
    const out = withBodyFallback({ bodyHtml: '<p>你好</p><p>世界</p>' })
    expect(out.bodyText).toBe('你好世界')
    expect(out.bodyHtml).toBe('<p>你好</p><p>世界</p>')
  })

  it('produces no html for empty input', () => {
    const out = withBodyFallback({})
    expect(out.bodyHtml).toBeUndefined()
    expect(out.bodyText).toBeUndefined()
  })

  it('preserves unrelated fields', () => {
    const out = withBodyFallback({ bodyText: 'x', to: 'a@b.test', subject: 's' } as { bodyText: string, to: string, subject: string })
    expect(out.to).toBe('a@b.test')
    expect(out.subject).toBe('s')
  })
})
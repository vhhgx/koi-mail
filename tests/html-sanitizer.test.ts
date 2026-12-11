import { describe, expect, it } from 'vitest'
import { sanitizeEmailHtml } from '../server/utils/html-sanitizer.js'

describe('sanitizeEmailHtml', () => {
  it('strips script and event handlers', () => {
    const out = sanitizeEmailHtml('<p onclick="alert(1)">hi</p><script>alert(1)</script>')
    expect(out).not.toContain('onclick')
    expect(out).not.toContain('<script')
    expect(out).toContain('<p>hi</p>')
  })

  it('drops iframe, object, embed, form and style tags', () => {
    const out = sanitizeEmailHtml('<iframe src="https://evil.test"></iframe><object data="x"></object><embed src="x"><form action="/x"><input></form><style>body{}</style>')
    for (const tag of ['<iframe', '<object', '<embed', '<form', '<style']) {
      expect(out, tag).not.toContain(tag)
    }
  })

  it('blocks javascript: hrefs including control-character obfuscation', () => {
    for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\tscript:alert(1)', 'java\nscript:alert(1)']) {
      const out = sanitizeEmailHtml(`<a href="${href}">x</a>`)
      expect(out.toLowerCase(), href).not.toContain('javascript:')
    }
  })

  it('blocks protocol-relative and data: hrefs', () => {
    expect(sanitizeEmailHtml('<a href="//evil.test">x</a>')).not.toContain('href="//')
    expect(sanitizeEmailHtml('<a href="data:text/html,<script>">x</a>')).not.toContain('href="data:')
  })

  it('forces noopener noreferrer on surviving links', () => {
    const out = sanitizeEmailHtml('<a href="https://example.com" target="_self">x</a>')
    expect(out).toContain('rel="noopener noreferrer nofollow"')
    expect(out).toContain('target="_blank"')
  })

  it('keeps mailto and tel links', () => {
    expect(sanitizeEmailHtml('<a href="mailto:a@b.test">x</a>')).toContain('mailto:a@b.test')
    expect(sanitizeEmailHtml('<a href="tel:+123">x</a>')).toContain('tel:+123')
  })

  it('blocks non-image data URIs and svg in img src', () => {
    expect(sanitizeEmailHtml('<img src="data:text/html;base64,PHNjcmlwdD4=">')).not.toContain('src="data:text/html')
    expect(sanitizeEmailHtml('<img src="data:image/svg+xml;base64,PHN2Zz4=">')).not.toContain('src="data:image/svg')
  })

  it('keeps base64 raster images', () => {
    const src = 'data:image/png;base64,iVBORw0KGgo='
    expect(sanitizeEmailHtml(`<img src="${src}">`)).toContain(src)
  })

  it('marks blocked remote images instead of keeping the src', () => {
    const out = sanitizeEmailHtml('<img src="https://tracker.test/pixel.gif">', {
      transformImageSrc: () => null,
    })
    expect(out).toContain('data-lumina-blocked-image="true"')
    expect(out).not.toContain('tracker.test')
  })

  it('removes css url(), expression() and javascript: from inline styles', () => {
    const out = sanitizeEmailHtml('<div style="background-color: red; background-image: url(https://evil.test/x); width: expression(alert(1)); color: javascript:alert(1)">x</div>')
    expect(out.replace(/\s+/g, '')).toContain('background-color:red')
    expect(out.toLowerCase()).not.toContain('url(')
    expect(out.toLowerCase()).not.toContain('expression(')
    expect(out.toLowerCase()).not.toContain('javascript:')
  })

  it('drops css properties outside the whitelist', () => {
    const out = sanitizeEmailHtml('<div style="position: fixed; top: 0; z-index: 9999; color: blue">x</div>')
    expect(out.replace(/\s+/g, '')).toContain('color:blue')
    expect(out).not.toContain('position')
    expect(out).not.toContain('z-index')
  })

  it('restricts display to a safe subset', () => {
    expect(sanitizeEmailHtml('<div style="display: none">x</div>').replace(/\s+/g, '')).toContain('display:none')
    expect(sanitizeEmailHtml('<div style="display: contents">x</div>')).not.toContain('display:contents')
  })

  it('returns empty string for nullish input', () => {
    expect(sanitizeEmailHtml(null)).toBe('')
    expect(sanitizeEmailHtml(undefined)).toBe('')
    expect(sanitizeEmailHtml('')).toBe('')
  })
})
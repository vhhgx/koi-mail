<script setup lang="ts">
import DOMPurify from 'dompurify'
import { linkifyElement } from '~/lib/linkify'
import { useReadingPreferences } from '~/composables/useReadingPreferences'

const props = defineProps<{
  html: string
}>()

const isDark = useDark()
const { resolvedBodyFontFamily } = useReadingPreferences()
const host = ref<HTMLElement | null>(null)
let shadowRoot: ShadowRoot | null = null

function safeFontFamily(value: string) {
  // 字体名来自用户设置并直接拼进 <style>，必须剔除可闭合标签或改写 CSS 的字符。
  return value.replace(/[^a-zA-Z0-9\s,'"\-_.\u4e00-\u9fa5]/g, '')
}

function getEmailBodyStyles(dark: boolean, fontFamily: string) {
  const fg = dark ? '#e8e8ec' : '#18181b'
  const bg = dark ? '#19191d' : '#ffffff'
  const link = dark ? '#60a5fa' : '#2563eb'
  const quote = dark ? '#a1a1aa' : '#52525b'
  const quoteBorder = dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(24, 22, 18, 0.14)'
  const font = safeFontFamily(fontFamily)

  return `
    :host {
      display: block;
      min-width: 0;
      color: ${fg};
      background: ${bg};
      font: 15px/1.8 ${font};
      letter-spacing: -0.005em;
      overflow-wrap: anywhere;
      word-break: normal;
      -webkit-text-size-adjust: 100%;
    }
    *, *::before, *::after { box-sizing: border-box; }
    .email-document { min-height: 220px; max-width: 100%; overflow-x: auto; }
    p { margin: 0 0 1rem; }
    a { color: ${link}; text-decoration: underline; text-underline-offset: 2px; overflow-wrap: anywhere; }
    img { max-width: 100%; height: auto; vertical-align: middle; border: 0; }
    img[data-lumina-blocked-image="true"] { display: none; }
    table { max-width: 100%; border-collapse: collapse; }
    table, tbody, thead, tfoot, tr { box-sizing: border-box; }
    td, th { vertical-align: top; }
    blockquote { margin: 0.85rem 0; padding: 0.15rem 0 0.15rem 0.9rem; border-left: 2px solid ${quoteBorder}; color: ${quote}; font-size: 13.5px; line-height: 1.65; }
    blockquote p { margin: 0 0 0.65rem; }
    blockquote p:last-child { margin-bottom: 0; }
    .lumina-quote-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin: 0.5rem 0;
      padding: 3px 10px;
      border-radius: 999px;
      border: 1px solid ${quoteBorder};
      background: ${dark ? 'rgba(255,255,255,0.06)' : 'rgba(24,22,18,0.045)'};
      color: ${quote};
      font: 500 12px/1.4 -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "PingFang SC", sans-serif;
      cursor: pointer;
    }
    .lumina-quote-toggle:hover {
      color: ${fg};
      background: ${dark ? 'rgba(255,255,255,0.1)' : 'rgba(24,22,18,0.08)'};
    }
    .lumina-quote-collapsed { display: none !important; }
    pre, code { white-space: pre-wrap; overflow-wrap: anywhere; }
    pre { max-width: 100%; overflow-x: auto; }
    [width] { max-width: 100%; }
    @media (max-width: 640px) {
      :host { font-size: 15px; line-height: 1.72; }
      td, th { max-width: 84vw; }
    }
  `
}

function enhanceQuotedBlocks(container: HTMLElement) {
  // 1. Clean legacy redundant leading "> " prefixes inside blockquotes
  const quotes = Array.from(container.querySelectorAll('blockquote'))
  for (const quote of quotes) {
    const walker = document.createTreeWalker(quote, NodeFilter.SHOW_TEXT)
    let node: Node | null
    while ((node = walker.nextNode())) {
      const value = node.nodeValue || ''
      if (/^\s*>\s?/.test(value)) {
        node.nodeValue = value.replace(/^(\s*)>\s?/gm, '$1')
      }
    }
  }

  // 2. Make top-level long quoted replies collapsible like Gmail/Apple Mail
  const topLevelQuotes = Array.from(container.querySelectorAll('blockquote, .gmail_quote')).filter((el) => {
    let parent = el.parentElement
    while (parent && parent !== container) {
      if (parent.matches('blockquote, .gmail_quote')) return false
      parent = parent.parentElement
    }
    return true
  })

  for (const quote of topLevelQuotes) {
    const textLen = (quote.textContent || '').trim().length
    if (textLen < 120) continue

    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'lumina-quote-toggle'
    button.textContent = '··· 显示引用内容'
    quote.classList.add('lumina-quote-collapsed')

    button.addEventListener('click', () => {
      const collapsed = quote.classList.toggle('lumina-quote-collapsed')
      button.textContent = collapsed ? '··· 显示引用内容' : '收起引用内容'
    })

    quote.parentNode?.insertBefore(button, quote)
  }
}

function enhanceImages(container: HTMLElement) {
  const images = Array.from(container.querySelectorAll('img'))
  for (const img of images) {
    if (img.getAttribute('data-lumina-blocked-image') === 'true') {
      continue
    }
    const attrWidth = Number.parseInt(img.getAttribute('width') || '', 10)
    const attrHeight = Number.parseInt(img.getAttribute('height') || '', 10)
    // Preserve explicit HTML width/height attributes so Retina 2x/3x icons & table layouts don't blow up
    if (Number.isFinite(attrWidth) && attrWidth > 0 && !img.style.width) {
      img.style.width = `${attrWidth}px`
    }
    if (Number.isFinite(attrHeight) && attrHeight > 0 && !img.style.height) {
      img.style.height = `${attrHeight}px`
    }
    // If an image is wider than the container, scale height proportionally when width is constrained
    if (Number.isFinite(attrWidth) && attrWidth > 320 && Number.isFinite(attrHeight) && attrHeight > 0) {
      img.style.aspectRatio = `${attrWidth} / ${attrHeight}`
      img.style.height = 'auto'
    }
    // Hide 1x1 tracking pixels or broken remote images gracefully
    if (attrWidth === 1 && attrHeight === 1) {
      img.style.display = 'none'
    }
    img.addEventListener('error', () => {
      img.style.display = 'none'
    }, { once: true })
  }
}

function renderEmailBody() {
  if (!host.value) return
  shadowRoot ||= host.value.attachShadow({ mode: 'open' })
  const cleanHtml = DOMPurify.sanitize(props.html || '', {
    ADD_ATTR: ['target', 'rel', 'data-lumina-blocked-image'],
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
  })
  shadowRoot.innerHTML = `<style>${getEmailBodyStyles(isDark.value, resolvedBodyFontFamily.value)}</style><div class="email-document">${cleanHtml}</div>`
  const docEl = shadowRoot.querySelector('.email-document')
  if (docEl instanceof HTMLElement) {
    // 顺序固定：先净化 → 再在已解析的 DOM 上补链接 → 最后增强图片/引用。
    linkifyElement(docEl)
    enhanceImages(docEl)
    enhanceQuotedBlocks(docEl)
  }
}

onMounted(renderEmailBody)
watch([() => props.html, isDark, resolvedBodyFontFamily], renderEmailBody)
</script>

<template>
  <div
    ref="host"
    class="email-body min-h-[220px] min-w-0 max-w-full overflow-hidden"
  />
</template>

<style>
.email-body {
  contain: inline-size;
}
</style>

<script setup lang="ts">
import DOMPurify from 'dompurify'

const props = defineProps<{
  html: string
}>()

const isDark = useDark()
const host = ref<HTMLElement | null>(null)
let shadowRoot: ShadowRoot | null = null

function getEmailBodyStyles(dark: boolean) {
  const fg = dark ? '#e8e8ec' : '#18181b'
  const bg = dark ? '#19191d' : '#ffffff'
  const link = dark ? '#60a5fa' : '#2563eb'
  const quote = dark ? '#a1a1aa' : '#52525b'
  const quoteBorder = dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(24, 22, 18, 0.14)'

  return `
    :host {
      display: block;
      min-width: 0;
      color: ${fg};
      background: ${bg};
      font: 15px/1.82 -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "PingFang SC", "Segoe UI", sans-serif;
      letter-spacing: -0.005em;
      overflow-wrap: anywhere;
      word-break: normal;
      -webkit-text-size-adjust: 100%;
    }
    *, *::before, *::after { box-sizing: border-box; }
    .email-document { min-height: 220px; max-width: 100%; overflow-x: auto; }
    p { margin: 0 0 1rem; }
    a { color: ${link}; text-decoration: underline; text-underline-offset: 2px; overflow-wrap: anywhere; }
    img { max-width: 100% !important; height: auto !important; object-fit: contain; border-radius: 6px; }
    img[data-lumina-blocked-image="true"] { visibility: hidden; }
    table { max-width: 100%; border-collapse: collapse; }
    table, tbody, thead, tfoot, tr { box-sizing: border-box; }
    td, th { max-width: min(680px, 92vw); vertical-align: top; overflow-wrap: anywhere; }
    blockquote { margin: 1.1rem 0; padding-left: 1rem; border-left: 2px solid ${quoteBorder}; color: ${quote}; }
    pre, code { white-space: pre-wrap; overflow-wrap: anywhere; }
    pre { max-width: 100%; overflow-x: auto; }
    [width] { max-width: 100%; }
    @media (max-width: 640px) {
      :host { font-size: 14px; line-height: 1.7; }
      td, th { max-width: 84vw; }
    }
  `
}

function renderEmailBody() {
  if (!host.value) return
  shadowRoot ||= host.value.attachShadow({ mode: 'open' })
  const cleanHtml = DOMPurify.sanitize(props.html || '', {
    ADD_ATTR: ['target', 'rel', 'data-lumina-blocked-image'],
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
  })
  shadowRoot.innerHTML = `<style>${getEmailBodyStyles(isDark.value)}</style><div class="email-document">${cleanHtml}</div>`
}

onMounted(renderEmailBody)
watch([() => props.html, isDark], renderEmailBody)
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

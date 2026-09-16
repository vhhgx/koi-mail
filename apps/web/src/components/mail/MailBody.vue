<script setup lang="ts">
const props = defineProps<{
  html: string
}>()

const host = ref<HTMLElement | null>(null)
let shadowRoot: ShadowRoot | null = null

const emailBodyStyles = `
  :host {
    display: block;
    min-width: 0;
    color: #18181b;
    background: #fff;
    font: 15px/1.75 Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    overflow-wrap: anywhere;
    word-break: normal;
    -webkit-text-size-adjust: 100%;
  }
  *, *::before, *::after { box-sizing: border-box; }
  .email-document { min-height: 340px; max-width: 100%; overflow-x: auto; }
  p { margin: 0 0 1rem; }
  a { color: #4f46e5; text-decoration: underline; text-underline-offset: 2px; overflow-wrap: anywhere; }
  img { max-width: 100% !important; height: auto !important; object-fit: contain; }
  img[data-lumina-blocked-image="true"] { visibility: hidden; }
  table { max-width: 100%; border-collapse: collapse; }
  table, tbody, thead, tfoot, tr { box-sizing: border-box; }
  td, th { max-width: min(680px, 92vw); vertical-align: top; overflow-wrap: anywhere; }
  blockquote { margin: 1rem 0; padding-left: 1rem; border-left: 3px solid rgba(99, 102, 241, .35); color: #4b5563; }
  pre, code { white-space: pre-wrap; overflow-wrap: anywhere; }
  pre { max-width: 100%; overflow-x: auto; }
  [width] { max-width: 100%; }
  @media (max-width: 640px) {
    :host { font-size: 14px; line-height: 1.65; }
    td, th { max-width: 84vw; }
  }
`

function renderEmailBody() {
  if (!host.value) return
  shadowRoot ||= host.value.attachShadow({ mode: 'open' })
  shadowRoot.innerHTML = `<style>${emailBodyStyles}</style><div class="email-document">${props.html}</div>`
}

onMounted(renderEmailBody)
watch(() => props.html, renderEmailBody)
</script>

<template>
  <div
    ref="host"
    class="email-body min-h-[340px] min-w-0 max-w-full overflow-hidden rounded-xl bg-white"
  />
</template>

<style>
.email-body {
  contain: inline-size;
}
</style>

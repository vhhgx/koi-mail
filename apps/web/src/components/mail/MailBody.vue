<script setup lang="ts">
defineProps<{
  html: string
}>()
</script>

<template>
  <div
    class="email-body min-h-[340px] max-w-full overflow-x-auto rounded-xl bg-white text-[15px] leading-7 text-zinc-900"
    v-html="html"
  />
</template>

<style>
.email-body {
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  overflow-wrap: anywhere;
  word-break: normal;
  -webkit-text-size-adjust: 100%;
}

.email-body p {
  margin: 0 0 1rem;
}

.email-body a {
  color: #4f46e5;
  text-decoration: underline;
  text-underline-offset: 2px;
  overflow-wrap: anywhere;
}

.email-body img {
  max-width: 100%;
  height: auto;
  object-fit: contain;
}

.email-body table {
  width: auto;
  max-width: none;
  border-collapse: collapse;
}

.email-body table,
.email-body tbody,
.email-body thead,
.email-body tfoot,
.email-body tr {
  box-sizing: border-box;
}

.email-body td,
.email-body th {
  vertical-align: top;
  max-width: min(680px, 92vw);
  overflow-wrap: anywhere;
}

.email-body blockquote {
  margin: 1rem 0;
  padding-left: 1rem;
  border-left: 3px solid rgba(99, 102, 241, 0.35);
  color: #4b5563;
}

.email-body pre,
.email-body code {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.email-body pre {
  max-width: 100%;
  overflow-x: auto;
}

.email-body [width] {
  max-width: 100%;
}

@media (max-width: 640px) {
  .email-body {
    font-size: 14px;
    line-height: 1.65;
  }

  .email-body table {
    min-width: max-content;
  }

  .email-body td,
  .email-body th {
    max-width: 84vw;
  }
}
</style>

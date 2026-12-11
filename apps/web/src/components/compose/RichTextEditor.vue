<script setup lang="ts">
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code2,
  Eraser,
  FileText,
  Heading1,
  Heading2,
  Highlighter,
  Italic,
  Link,
  List,
  ListOrdered,
  Minus,
  Palette,
  PencilLine,
  Quote,
  Redo2,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
} from 'lucide-vue-next'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import DOMPurify from 'dompurify'
import StarterKit from '@tiptap/starter-kit'
import LinkExtension from '@tiptap/extension-link'
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import { BackgroundColor, Color, FontSize, TextStyle } from '@tiptap/extension-text-style'

const fontSizeOptions = [
  { label: '默认', value: '' },
  { label: '12', value: '12px' },
  { label: '14', value: '14px' },
  { label: '16', value: '16px' },
  { label: '18', value: '18px' },
  { label: '20', value: '20px' },
  { label: '24', value: '24px' },
]
const textColorOptions = ['#111827', '#2563eb', '#047857', '#b45309', '#b91c1c', '#7c3aed']
const backgroundColorOptions = ['#fef3c7', '#dbeafe', '#dcfce7', '#fee2e2', '#ede9fe', '#f3f4f6']

const bodyHtml = defineModel<string>('bodyHtml', { required: true })
const bodyText = defineModel<string>('bodyText', { required: true })

const props = withDefaults(defineProps<{
  minHeightClass?: string
}>(), {
  minHeightClass: 'min-h-[420px]',
})

const isLinkDialogOpen = ref(false)
const linkUrl = ref('')
const linkError = ref('')
const previewMode = ref<'edit' | 'html' | 'text'>('edit')
const previewHtml = computed(() => DOMPurify.sanitize(bodyHtml.value || textToHtml(bodyText.value), {
  ADD_ATTR: ['target', 'rel', 'data-lumina-blocked-image'],
  FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
}))
const previewText = computed(() => bodyText.value || htmlToPlainText(bodyHtml.value))

const editor = useEditor({
  content: bodyHtml.value || textToHtml(bodyText.value),
  extensions: [
    StarterKit.configure({
      heading: {
        levels: [1, 2],
      },
      codeBlock: false,
      link: false,
      underline: false,
    }),
    Underline,
    TextAlign.configure({
      types: ['heading', 'paragraph'],
      alignments: ['left', 'center', 'right', 'justify'],
    }),
    TextStyle,
    Color,
    BackgroundColor,
    FontSize,
    LinkExtension.configure({
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      protocols: ['http', 'https', 'mailto'],
      HTMLAttributes: {
        target: '_blank',
        rel: 'noopener noreferrer nofollow',
      },
    }),
  ],
  editorProps: {
    attributes: {
      class: 'prose prose-sm max-w-none px-3 py-2 outline-none dark:prose-invert',
    },
    transformPastedHTML(html) {
      return sanitizePastedHtml(html)
    },
    transformPastedText(text) {
      return text.replace(/\r\n?/g, '\n')
    },
    handleKeyDown(_view, event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        openLinkDialog()
        return true
      }
      return false
    },
  },
  onUpdate: ({ editor }) => {
    bodyHtml.value = normalizeEmptyHtml(editor.getHTML())
    bodyText.value = editor.getText({ blockSeparator: '\n' }).trim()
  },
})

watch(
  () => bodyHtml.value,
  (value) => {
    if (!editor.value || editor.value.getHTML() === value) return
    editor.value.commands.setContent(value || textToHtml(bodyText.value), { emitUpdate: false })
  },
)

function openLinkDialog() {
  if (!editor.value) return
  const previous = editor.value.getAttributes('link').href as string | undefined
  linkUrl.value = previous ?? ''
  linkError.value = ''
  isLinkDialogOpen.value = true
}

function closeLinkDialog() {
  isLinkDialogOpen.value = false
  linkError.value = ''
}

function applyLink() {
  if (!editor.value) return
  const href = linkUrl.value.trim()
  if (!href) {
    editor.value.chain().focus().extendMarkRange('link').unsetLink().run()
    closeLinkDialog()
    return
  }
  if (!isSafeHref(href)) {
    linkError.value = '链接只支持 http、https、mailto 或站内相对路径。'
    return
  }
  editor.value.chain().focus().extendMarkRange('link').setLink({ href }).run()
  closeLinkDialog()
}

function removeLink() {
  editor.value?.chain().focus().extendMarkRange('link').unsetLink().run()
  closeLinkDialog()
}

function clearFormatting() {
  editor.value?.chain().focus().unsetAllMarks().unsetTextAlign().clearNodes().run()
}

function insertPlainText(value: string) {
  insertHtml(textToHtml(value))
}

function insertHtml(value: string) {
  const instance = editor.value
  if (!instance || !value.trim()) return
  previewMode.value = 'edit'

  const content = sanitizePastedHtml(value)
  if (!content.trim()) return

  instance.chain().focus().insertContent(content).run()
}

function isActive(name: string, attrs?: Record<string, unknown>) {
  return editor.value?.isActive(name, attrs) ?? false
}

function isTextAlignActive(value: 'left' | 'center' | 'right' | 'justify') {
  return editor.value?.isActive({ textAlign: value }) ?? false
}

function setTextAlign(value: 'left' | 'center' | 'right' | 'justify') {
  editor.value?.chain().focus().setTextAlign(value).run()
}

function setFontSize(value: string) {
  const chain = editor.value?.chain().focus()
  if (!chain) return
  if (value) {
    chain.setFontSize(value).run()
  } else {
    chain.unsetFontSize().run()
  }
}

function setTextColor(value: string) {
  editor.value?.chain().focus().setColor(value).run()
}

function clearTextColor() {
  editor.value?.chain().focus().unsetColor().run()
}

function setTextBackground(value: string) {
  editor.value?.chain().focus().setBackgroundColor(value).run()
}

function clearTextBackground() {
  editor.value?.chain().focus().unsetBackgroundColor().run()
}

function canRun(command: 'undo' | 'redo' | 'toggleBold' | 'toggleItalic' | 'toggleUnderline' | 'toggleStrike' | 'toggleBulletList' | 'toggleOrderedList' | 'toggleBlockquote' | 'toggleHeading1' | 'toggleHeading2' | 'setHorizontalRule' | 'unsetLink' | 'clearFormatting') {
  const instance = editor.value
  if (!instance) return false
  if (command === 'undo') return instance.can().undo()
  if (command === 'redo') return instance.can().redo()
  if (command === 'toggleBold') return instance.can().chain().focus().toggleBold().run()
  if (command === 'toggleItalic') return instance.can().chain().focus().toggleItalic().run()
  if (command === 'toggleUnderline') return instance.can().chain().focus().toggleUnderline().run()
  if (command === 'toggleStrike') return instance.can().chain().focus().toggleStrike().run()
  if (command === 'toggleBulletList') return instance.can().chain().focus().toggleBulletList().run()
  if (command === 'toggleOrderedList') return instance.can().chain().focus().toggleOrderedList().run()
  if (command === 'toggleBlockquote') return instance.can().chain().focus().toggleBlockquote().run()
  if (command === 'toggleHeading1') return instance.can().chain().focus().toggleHeading({ level: 1 }).run()
  if (command === 'toggleHeading2') return instance.can().chain().focus().toggleHeading({ level: 2 }).run()
  if (command === 'setHorizontalRule') return instance.can().chain().focus().setHorizontalRule().run()
  if (command === 'unsetLink') return instance.isActive('link')
  return instance.can().chain().focus().unsetAllMarks().clearNodes().run()
}

function textToHtml(value: string) {
  const escaped = escapeHtml(value)
  if (!escaped.trim()) return ''
  return escaped.split(/\n{2,}/).map((block) => `<p>${block.replace(/\n/g, '<br>')}</p>`).join('')
}

function normalizeEmptyHtml(value: string) {
  return value === '<p></p>' || value === '<p><br></p>' ? '' : value
}

function htmlToPlainText(value: string) {
  if (!value || typeof window === 'undefined') return ''
  const document = new DOMParser().parseFromString(value, 'text/html')
  return document.body.textContent?.trim() ?? ''
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

const blockedPasteTags = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
  'meta',
  'base',
  'link',
  'img',
  'svg',
  'math',
  'video',
  'audio',
  'source',
  'track',
])
const allowedPasteTags = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'ul',
  'ol',
  'li',
  'blockquote',
  'h1',
  'h2',
  'hr',
  'a',
  'span',
])

function sanitizePastedHtml(html: string) {
  if (!html || typeof window === 'undefined') return ''

  const document = new DOMParser().parseFromString(html, 'text/html')
  cleanPasteChildren(document.body)
  return document.body.innerHTML
}

function cleanPasteChildren(parent: Element) {
  for (const child of Array.from(parent.childNodes)) {
    cleanPasteNode(child)
  }
}

function cleanPasteNode(node: ChildNode) {
  if (node.nodeType !== Node.ELEMENT_NODE) return

  const element = node as HTMLElement
  const tagName = element.tagName.toLowerCase()
  if (blockedPasteTags.has(tagName)) {
    element.remove()
    return
  }

  cleanPasteChildren(element)
  if (!allowedPasteTags.has(tagName)) {
    element.replaceWith(...Array.from(element.childNodes))
    return
  }

  const href = element.getAttribute('href')?.trim() ?? ''
  const style = element.getAttribute('style')?.trim() ?? ''
  for (const attribute of Array.from(element.attributes)) {
    element.removeAttribute(attribute.name)
  }

  const safeStyle = getSafeInlineStyle(tagName, style)
  if (safeStyle) {
    element.setAttribute('style', safeStyle)
  }

  if (tagName !== 'a') return

  if (!isSafeHref(href)) {
    element.replaceWith(...Array.from(element.childNodes))
    return
  }

  element.setAttribute('href', href)
  element.setAttribute('target', '_blank')
  element.setAttribute('rel', 'noopener noreferrer nofollow')
}

function getSafeInlineStyle(tagName: string, style: string) {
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

function isSafeHref(value: string) {
  if (!value) return false
  if (value.startsWith('#') || value.startsWith('/')) return true

  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' || url.protocol === 'mailto:'
  } catch {
    return false
  }
}

defineExpose({
  insertHtml,
  insertPlainText,
})
</script>

<template>
  <div class="relative flex flex-col overflow-hidden rounded-xl border border-input bg-white/70 dark:bg-white/5">
    <div class="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border/70 bg-background/70 p-2 sm:flex-wrap">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isActive('bold') ? 'bg-muted text-foreground' : ''"
        :disabled="!canRun('toggleBold')"
        aria-label="加粗"
        title="加粗 Ctrl+B"
        @click="editor?.chain().focus().toggleBold().run()"
      >
        <Bold class="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isActive('italic') ? 'bg-muted text-foreground' : ''"
        :disabled="!canRun('toggleItalic')"
        aria-label="斜体"
        title="斜体 Ctrl+I"
        @click="editor?.chain().focus().toggleItalic().run()"
      >
        <Italic class="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isActive('underline') ? 'bg-muted text-foreground' : ''"
        :disabled="!canRun('toggleUnderline')"
        aria-label="下划线"
        title="下划线 Ctrl+U"
        @click="editor?.chain().focus().toggleUnderline().run()"
      >
        <UnderlineIcon class="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isActive('strike') ? 'bg-muted text-foreground' : ''"
        :disabled="!canRun('toggleStrike')"
        aria-label="删除线"
        title="删除线"
        @click="editor?.chain().focus().toggleStrike().run()"
      >
        <Strikethrough class="h-4 w-4" />
      </Button>

      <div class="mx-1 h-5 w-px bg-border" />

      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isActive('heading', { level: 1 }) ? 'bg-muted text-foreground' : ''"
        :disabled="!canRun('toggleHeading1')"
        aria-label="一级标题"
        title="一级标题"
        @click="editor?.chain().focus().toggleHeading({ level: 1 }).run()"
      >
        <Heading1 class="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isActive('heading', { level: 2 }) ? 'bg-muted text-foreground' : ''"
        :disabled="!canRun('toggleHeading2')"
        aria-label="二级标题"
        title="二级标题"
        @click="editor?.chain().focus().toggleHeading({ level: 2 }).run()"
      >
        <Heading2 class="h-4 w-4" />
      </Button>

      <div class="mx-1 h-5 w-px bg-border" />

      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isTextAlignActive('left') ? 'bg-muted text-foreground' : ''"
        aria-label="左对齐"
        title="左对齐"
        @click="setTextAlign('left')"
      >
        <AlignLeft class="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isTextAlignActive('center') ? 'bg-muted text-foreground' : ''"
        aria-label="居中对齐"
        title="居中对齐"
        @click="setTextAlign('center')"
      >
        <AlignCenter class="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isTextAlignActive('right') ? 'bg-muted text-foreground' : ''"
        aria-label="右对齐"
        title="右对齐"
        @click="setTextAlign('right')"
      >
        <AlignRight class="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isTextAlignActive('justify') ? 'bg-muted text-foreground' : ''"
        aria-label="两端对齐"
        title="两端对齐"
        @click="setTextAlign('justify')"
      >
        <AlignJustify class="h-4 w-4" />
      </Button>

      <div class="mx-1 h-5 w-px bg-border" />

      <select
        class="h-8 w-[72px] shrink-0 rounded-lg border border-border bg-background px-2 text-xs outline-none focus:ring-2 focus:ring-ring"
        aria-label="字号"
        title="字号"
        @change="setFontSize(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="option in fontSizeOptions" :key="option.value || 'default'" :value="option.value">{{ option.label }}</option>
      </select>

      <div class="flex shrink-0 items-center gap-1 rounded-lg border border-border bg-background/70 px-1 py-0.5">
        <Palette class="h-3.5 w-3.5 text-muted-foreground" />
        <button
          v-for="color in textColorOptions"
          :key="color"
          type="button"
          class="h-5 w-5 rounded-md border border-border/70"
          :style="{ backgroundColor: color }"
          :aria-label="`文字颜色 ${color}`"
          :title="`文字颜色 ${color}`"
          @click="setTextColor(color)"
        />
        <button
          type="button"
          class="h-5 w-5 rounded-md border border-dashed border-border bg-background text-[10px] leading-none text-muted-foreground"
          aria-label="清除文字颜色"
          title="清除文字颜色"
          @click="clearTextColor"
        >
          ×
        </button>
      </div>

      <div class="flex shrink-0 items-center gap-1 rounded-lg border border-border bg-background/70 px-1 py-0.5">
        <Highlighter class="h-3.5 w-3.5 text-muted-foreground" />
        <button
          v-for="color in backgroundColorOptions"
          :key="color"
          type="button"
          class="h-5 w-5 rounded-md border border-border/70"
          :style="{ backgroundColor: color }"
          :aria-label="`背景色 ${color}`"
          :title="`背景色 ${color}`"
          @click="setTextBackground(color)"
        />
        <button
          type="button"
          class="h-5 w-5 rounded-md border border-dashed border-border bg-background text-[10px] leading-none text-muted-foreground"
          aria-label="清除背景色"
          title="清除背景色"
          @click="clearTextBackground"
        >
          ×
        </button>
      </div>

      <div class="mx-1 h-5 w-px bg-border" />

      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isActive('bulletList') ? 'bg-muted text-foreground' : ''"
        :disabled="!canRun('toggleBulletList')"
        aria-label="无序列表"
        title="无序列表"
        @click="editor?.chain().focus().toggleBulletList().run()"
      >
        <List class="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isActive('orderedList') ? 'bg-muted text-foreground' : ''"
        :disabled="!canRun('toggleOrderedList')"
        aria-label="有序列表"
        title="有序列表"
        @click="editor?.chain().focus().toggleOrderedList().run()"
      >
        <ListOrdered class="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isActive('blockquote') ? 'bg-muted text-foreground' : ''"
        :disabled="!canRun('toggleBlockquote')"
        aria-label="引用"
        title="引用"
        @click="editor?.chain().focus().toggleBlockquote().run()"
      >
        <Quote class="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :disabled="!canRun('setHorizontalRule')"
        aria-label="分隔线"
        title="分隔线"
        @click="editor?.chain().focus().setHorizontalRule().run()"
      >
        <Minus class="h-4 w-4" />
      </Button>

      <div class="mx-1 h-5 w-px bg-border" />

      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :class="isActive('link') ? 'bg-muted text-foreground' : ''"
        aria-label="编辑链接"
        title="编辑链接 Ctrl+K"
        @click="openLinkDialog"
      >
        <Link class="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0 rounded-lg"
        :disabled="!canRun('unsetLink')"
        aria-label="移除链接"
        title="移除链接"
        @click="removeLink"
      >
        <Unlink class="h-4 w-4" />
      </Button>

      <div class="mx-1 h-5 w-px bg-border" />

      <Button type="button" variant="ghost" size="icon" class="h-8 w-8 shrink-0 rounded-lg" :disabled="!canRun('undo')" aria-label="撤销" title="撤销 Ctrl+Z" @click="editor?.chain().focus().undo().run()">
        <Undo2 class="h-4 w-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon" class="h-8 w-8 shrink-0 rounded-lg" :disabled="!canRun('redo')" aria-label="重做" title="重做 Ctrl+Y / Ctrl+Shift+Z" @click="editor?.chain().focus().redo().run()">
        <Redo2 class="h-4 w-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon" class="h-8 w-8 shrink-0 rounded-lg" :disabled="!canRun('clearFormatting')" aria-label="清除格式" title="清除格式" @click="clearFormatting">
        <Eraser class="h-4 w-4" />
      </Button>

      <div class="mx-1 h-5 w-px bg-border" />

      <div class="ml-auto flex shrink-0 items-center gap-1 rounded-lg border border-border bg-background/70 p-0.5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="h-7 w-7 rounded-md"
          :class="previewMode === 'edit' ? 'bg-muted text-foreground' : 'text-muted-foreground'"
          aria-label="编辑正文"
          title="编辑正文"
          @click="previewMode = 'edit'"
        >
          <PencilLine class="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="h-7 w-7 rounded-md"
          :class="previewMode === 'html' ? 'bg-muted text-foreground' : 'text-muted-foreground'"
          aria-label="HTML 预览"
          title="HTML 预览"
          @click="previewMode = 'html'"
        >
          <Code2 class="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="h-7 w-7 rounded-md"
          :class="previewMode === 'text' ? 'bg-muted text-foreground' : 'text-muted-foreground'"
          aria-label="纯文本预览"
          title="纯文本预览"
          @click="previewMode = 'text'"
        >
          <FileText class="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>

    <div
      v-if="isLinkDialogOpen"
      class="absolute inset-x-3 top-14 z-20 rounded-lg border border-border bg-background p-3 shadow-lg"
      role="dialog"
      aria-modal="false"
      aria-label="编辑链接"
      @keydown.esc.prevent="closeLinkDialog"
    >
      <div class="flex flex-col gap-2 sm:flex-row">
        <Input
          v-model="linkUrl"
          class="h-9 min-w-0 flex-1"
          placeholder="https://example.com"
          aria-label="链接地址"
          @keydown.enter.prevent="applyLink"
        />
        <div class="flex shrink-0 gap-2">
          <Button type="button" variant="outline" class="h-9 rounded-lg px-3 text-sm" @click="removeLink">移除</Button>
          <Button type="button" variant="outline" class="h-9 rounded-lg px-3 text-sm" @click="closeLinkDialog">取消</Button>
          <Button type="button" class="h-9 rounded-lg px-3 text-sm" @click="applyLink">应用</Button>
        </div>
      </div>
      <div v-if="linkError" class="mt-2 text-xs text-red-600 dark:text-red-300">{{ linkError }}</div>
    </div>

    <div
      v-show="previewMode === 'edit'"
      :class="[props.minHeightClass, 'flex min-h-0 flex-1 cursor-text flex-col overflow-y-auto']"
      @click="editor?.commands.focus()"
    >
      <EditorContent v-if="editor" :editor="editor" class="flex flex-1 flex-col [&_.ProseMirror]:flex-1 [&_.ProseMirror]:min-h-full" />
    </div>
    <div
      v-if="previewMode === 'html'"
      :class="[
        props.minHeightClass,
        'prose prose-sm max-w-none overflow-auto px-3 py-2 dark:prose-invert',
      ]"
      aria-label="HTML 预览"
      v-html="previewHtml"
    />
    <pre
      v-show="previewMode === 'text'"
      :class="[
        props.minHeightClass,
        'whitespace-pre-wrap overflow-auto px-3 py-2 text-sm leading-6 text-foreground',
      ]"
      aria-label="纯文本预览"
    >{{ previewText || '暂无纯文本内容' }}</pre>
  </div>
</template>

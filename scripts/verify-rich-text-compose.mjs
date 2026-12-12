import { readApiSource } from './api-source.mjs'
import { readFileSync } from 'node:fs'

const schema = readFileSync('prisma/schema.prisma', 'utf8')
const api = readApiSource()
const serializers = readFileSync('server/utils/templates.ts', 'utf8')
const types = readFileSync('apps/web/src/types/mail.ts', 'utf8')
const compose = readFileSync('apps/web/src/composables/useCompose.ts', 'utf8')
  + readFileSync('apps/web/src/composables/compose-utils.ts', 'utf8')
const form = readFileSync('apps/web/src/components/compose/ComposeForm.vue', 'utf8')
const editor = readFileSync('apps/web/src/components/compose/RichTextEditor.vue', 'utf8')
const templatesPage = readFileSync('apps/web/src/pages/templates.vue', 'utf8')
  + readFileSync('apps/web/src/components/settings/TemplatesPanel.vue', 'utf8')
  + readFileSync('apps/web/src/components/settings/SettingsPanel.vue', 'utf8')

assertIncludes(schema, 'contentHtml String?', 'signature html schema field')
assertIncludes(schema, 'bodyHtml  String?', 'template html schema field')

assertIncludes(api, 'contentHtml: payload.contentHtml', 'signature create stores html')
assertIncludes(api, 'bodyHtml: payload.bodyHtml', 'template create stores html')
assertIncludes(serializers, 'contentHtml: signature.contentHtml', 'signature serializer returns html')
assertIncludes(serializers, 'bodyHtml: template.bodyHtml', 'template serializer returns html')
assertIncludes(api, "contentHtml: normalizeOptionalRichHtml(body.contentHtml, '签名 HTML', 20_000)", 'signature html validation')
assertIncludes(api, "bodyHtml: normalizeOptionalRichHtml(body.bodyHtml, '模板 HTML', 50_000)", 'template html validation')
assertIncludes(api, 'function normalizeOptionalRichHtml', 'rich html sanitizer helper')
assertIncludes(api, 'sanitizeEmailHtml(value).trim()', 'server-side html sanitizing')

assertIncludes(types, 'contentHtml?: string | null', 'signature html type')
assertIncludes(types, 'bodyHtml?: string | null', 'template html type')

assertIncludes(editor, 'function insertHtml(value: string)', 'editor exposes html insertion')
assertIncludes(editor, 'const content = sanitizePastedHtml(value)', 'inserted html is sanitized client-side')
assertIncludes(editor, 'defineExpose({', 'editor exposes insert helpers')
assertIncludes(editor, 'insertHtml,', 'insert html is exposed')
assertIncludes(editor, "const previewMode = ref<'edit' | 'html' | 'text'>('edit')", 'editor preview mode state')
assertIncludes(editor, 'const previewHtml = computed(() => DOMPurify.sanitize(bodyHtml.value || textToHtml(bodyText.value)', 'html preview source is sanitized')
assertIncludes(editor, "FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form']", 'html preview forbids active tags')
assertIncludes(editor, 'const previewText = computed(() => bodyText.value || htmlToPlainText(bodyHtml.value))', 'plain text preview source')
assertIncludes(editor, 'function htmlToPlainText(value: string)', 'html to text preview helper')
assertIncludes(editor, "previewMode.value = 'edit'", 'insert returns to edit mode')
assertIncludes(editor, "aria-label=\"HTML 预览\"", 'html preview control')
assertIncludes(editor, "aria-label=\"纯文本预览\"", 'plain text preview control')
assertIncludes(editor, "v-if=\"previewMode === 'html'\"", 'html preview panel is not mounted while hidden')
assertIncludes(editor, "v-show=\"previewMode === 'text'\"", 'plain text preview panel')
assertIncludes(editor, 'v-html="previewHtml"', 'rendered html preview')

assertIncludes(form, 'const rendered = renderTemplate(template)', 'compose renders template before insertion')
assertIncludes(form, 'rendered.bodyHtml.trim()', 'compose inserts rendered template html first')
assertIncludes(form, 'richTextEditor.value?.insertHtml(rendered.bodyHtml)', 'template html insertion')
assertIncludes(form, 'signature.contentHtml?.trim()', 'compose inserts signature html first')
assertIncludes(form, 'richTextEditor.value?.insertHtml(signature.contentHtml)', 'signature html insertion')
assertIncludes(compose, 'compose.value.bodyHtml = signature.contentHtml || textToHtml(signature.contentText)', 'default signature preserves html')
assertIncludes(compose, "!signature.contentText.trim() && !signature.contentHtml?.trim()", 'signature empty check accepts html')
assertIncludes(compose, "!template.bodyText.trim() && !template.bodyHtml?.trim()", 'template empty check accepts html')

assertIncludes(templatesPage, "import RichTextEditor from '~/components/compose/RichTextEditor.vue'", 'templates page uses rich text editor')
assertIncludes(templatesPage, 'contentHtml: signatureForm.contentHtml', 'signature form posts html')
assertIncludes(templatesPage, 'bodyHtml: templateForm.bodyHtml', 'template form posts html')
assertIncludes(templatesPage, 'v-model:body-html="props.signatureForm.contentHtml"', 'signature rich editor binding')
assertIncludes(templatesPage, 'v-model:body-html="props.templateForm.bodyHtml"', 'template rich editor binding')
assertIncludes(templatesPage, 'v-html="sanitizePreviewHtml(signature.contentHtml)"', 'signature html preview is sanitized')
assertIncludes(templatesPage, 'v-html="sanitizePreviewHtml(template.bodyHtml)"', 'template html preview is sanitized')

console.log('rich text compose verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}

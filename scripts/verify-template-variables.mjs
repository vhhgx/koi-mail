import { readFileSync } from 'node:fs'

const form = readFileSync('apps/web/src/components/compose/ComposeForm.vue', 'utf8')
const pkg = readFileSync('package.json', 'utf8')

assertIncludes(pkg, '"verify:template-variables": "node scripts/verify-template-variables.mjs"', 'template variables verify script')

assertIncludes(form, 'const defaultSignature = computed(() => {', 'default signature computed for template variables')
assertIncludes(form, 'function insertSelectedTemplate(template: MailTemplateItem)', 'template insert function')
assertIncludes(form, 'const rendered = renderTemplate(template)', 'template is rendered before insertion')
assertIncludes(form, 'if (!compose.value.subject && rendered.subject)', 'rendered subject only fills empty subject')
assertIncludes(form, 'richTextEditor.value?.insertHtml(rendered.bodyHtml)', 'rendered html body insertion')
assertIncludes(form, 'richTextEditor.value?.insertPlainText(rendered.bodyText)', 'rendered text body insertion')

assertIncludes(form, 'function renderTemplate(template: MailTemplateItem)', 'render template helper')
assertIncludes(form, "subject: renderTemplateVariables(template.subject ?? '', 'text')", 'subject variable rendering')
assertIncludes(form, "bodyText: renderTemplateVariables(template.bodyText ?? '', 'text')", 'text variable rendering')
assertIncludes(form, "bodyHtml: renderTemplateVariables(template.bodyHtml ?? '', 'html')", 'html variable rendering')
assertIncludes(form, 'function renderTemplateVariables(value: string, mode:', 'variable replacement helper')
assertIncludes(form, '/\\{\\{\\s*([^{}]+?)\\s*\\}\\}/g', 'double brace variable syntax')
assertIncludes(form, 'Object.prototype.hasOwnProperty.call(variables, key)', 'unknown variables are preserved')

assertIncludes(form, 'function getTemplateVariables(mode:', 'template variable map')
assertIncludes(form, 'customername: value(customerName)', 'customerName variable')
assertIncludes(form, '客户名: value(customerName)', 'customer name Chinese variable')
assertIncludes(form, 'date: value(date)', 'date variable')
assertIncludes(form, '日期: value(date)', 'date Chinese variable')
assertIncludes(form, 'accountemail: value(accountEmail)', 'accountEmail variable')
assertIncludes(form, '账号邮箱: value(accountEmail)', 'account email Chinese variable')
assertIncludes(form, 'accountname: value(accountName)', 'accountName variable')
assertIncludes(form, '账号名: value(accountName)', 'account name Chinese variable')
assertIncludes(form, 'signature: signatureValue', 'signature variable')
assertIncludes(form, '签名: signatureValue', 'signature Chinese variable')
assertIncludes(form, "mode === 'html' ? escapeHtml(html) : text", 'html variable values are escaped')
assertIncludes(form, "const signatureValue = mode === 'html' ? signatureHtml : signatureText", 'signature keeps rich html')
assertIncludes(form, 'function getRecipientDisplayName(value: string)', 'customer name derived from first recipient')
assertIncludes(form, 'function textToHtml(value: string)', 'plain signature text converted to html')
assertIncludes(form, 'function escapeHtml(value: string)', 'html escape helper')

console.log('template variables verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}

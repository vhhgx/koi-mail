import {
  asRecord,
  normalizeLooseBoolean,
  normalizeNullableId,
  normalizeOptionalPlainText,
  normalizeOptionalRichHtml,
  normalizeRequiredPlainText,
} from '../../shared/request.js'

export function normalizeSignaturePayload(input: unknown) {
  const body = asRecord(input)
  return {
    name: normalizeRequiredPlainText(body.name, '签名名称', 80),
    accountId: normalizeNullableId(body.accountId, '邮箱账号', 80),
    contentText: normalizeRequiredPlainText(body.contentText, '签名内容', 5000),
    contentHtml: normalizeOptionalRichHtml(body.contentHtml, '签名 HTML', 20_000),
    isDefault: normalizeLooseBoolean(body.isDefault),
  }
}

export function normalizeSignaturePatchPayload(input: unknown) {
  const body = asRecord(input)
  const result: {
    name?: string
    accountId?: string | null
    contentText?: string
    contentHtml?: string | null
    isDefault?: boolean
  } = {}

  if (typeof body.name !== 'undefined') result.name = normalizeRequiredPlainText(body.name, '签名名称', 80)
  if (typeof body.accountId !== 'undefined') result.accountId = normalizeNullableId(body.accountId, '邮箱账号', 80)
  if (typeof body.contentText !== 'undefined') result.contentText = normalizeRequiredPlainText(body.contentText, '签名内容', 5000)
  if (typeof body.contentHtml !== 'undefined') result.contentHtml = normalizeOptionalRichHtml(body.contentHtml, '签名 HTML', 20_000)
  if (typeof body.isDefault !== 'undefined') result.isDefault = normalizeLooseBoolean(body.isDefault)

  return result
}

export function normalizeTemplatePayload(input: unknown) {
  const body = asRecord(input)
  return {
    name: normalizeRequiredPlainText(body.name, '模板名称', 80),
    category: normalizeOptionalPlainText(body.category, '模板分类', 60),
    subject: normalizeOptionalPlainText(body.subject, '模板主题', 200),
    bodyText: normalizeRequiredPlainText(body.bodyText, '模板正文', 10000),
    bodyHtml: normalizeOptionalRichHtml(body.bodyHtml, '模板 HTML', 50_000),
  }
}

export function normalizeTemplatePatchPayload(input: unknown) {
  const body = asRecord(input)
  const result: {
    name?: string
    category?: string | null
    subject?: string | null
    bodyText?: string
    bodyHtml?: string | null
  } = {}

  if (typeof body.name !== 'undefined') result.name = normalizeRequiredPlainText(body.name, '模板名称', 80)
  if (typeof body.category !== 'undefined') result.category = normalizeOptionalPlainText(body.category, '模板分类', 60)
  if (typeof body.subject !== 'undefined') result.subject = normalizeOptionalPlainText(body.subject, '模板主题', 200)
  if (typeof body.bodyText !== 'undefined') result.bodyText = normalizeRequiredPlainText(body.bodyText, '模板正文', 10000)
  if (typeof body.bodyHtml !== 'undefined') result.bodyHtml = normalizeOptionalRichHtml(body.bodyHtml, '模板 HTML', 50_000)

  return result
}

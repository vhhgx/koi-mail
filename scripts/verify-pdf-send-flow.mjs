import { readApiSource } from './api-source.mjs'
import { readFileSync } from 'node:fs'
import { PrismaClient } from '@prisma/client'

const api = readApiSource()
const compose = readFileSync('apps/web/src/composables/useCompose.ts', 'utf8')
  + readFileSync('apps/web/src/composables/compose-utils.ts', 'utf8')
const form = readFileSync('apps/web/src/components/compose/ComposeForm.vue', 'utf8')
const sentList = readFileSync('apps/web/src/components/compose/SentList.vue', 'utf8')
const types = readFileSync('apps/web/src/types/mail.ts', 'utf8')

assertIncludes(api, "router.post('/api/attachments'", 'attachment upload route')
assertIncludes(api, "router.get('/api/attachments/:id'", 'attachment download and preview route')
assertIncludes(api, "const wantsPreview = ctx.query.preview === '1' || ctx.query.preview === 'true'", 'safe preview query')
assertIncludes(api, 'buildInlineContentDisposition(attachment.filename)', 'inline preview disposition')
assertIncludes(api, "ctx.set('x-koi-attachment-preview'", 'preview safety header')
assertIncludes(api, "action: 'attachment.upload'", 'upload audit')
assertIncludes(api, "action: 'attachment.download'", 'download audit')
assertIncludes(api, 'assertAttachmentDownloadAllowed(attachment)', 'download scan gate')
assertIncludes(api, 'function inspectAttachmentPreviewLocal', 'pdf preview metadata helper')
assertIncludes(api, 'pdfPageCount: typeof attachment.pdfPageCount ===', 'pdf metadata mapping')

assertIncludes(api, "router.post('/api/send'", 'send route')
assertIncludes(api, 'const uploadedAttachmentIds = normalizeAttachmentIds(body.draftAttachmentIds ?? [])', 'send accepts uploaded attachment ids')
assertIncludes(api, 'const uploadedAttachments = await getOutgoingAttachmentsByIdsLocal(message.accountId, uploadedAttachmentIds)', 'send loads uploaded attachments')
assertIncludes(api, '...uploadedAttachments', 'send merges uploaded attachments')
assertIncludes(api, 'assertOutgoingAttachmentLimits(outgoingMessage.attachments)', 'send enforces attachment limits')
assertIncludes(api, '...summarizeOutgoingAttachments(outgoingMessage.attachments)', 'send audit includes attachment summary')
assertIncludes(api, 'messages: await serializeSentMessages(messages)', 'sent list returns serialized attachments')
assertIncludes(readFileSync('server/utils/attachments.ts', 'utf8'), 'export function summarizeOutgoingAttachments(attachments: OutgoingAttachment[])', 'attachment send audit helper')

assertIncludes(compose, "new XMLHttpRequest()", 'real upload progress transport')
assertIncludes(compose, "request.upload.addEventListener('progress'", 'upload progress handler')
assertIncludes(compose, "request.setRequestHeader('x-koi-action', 'true')", 'upload csrf action header')
assertIncludes(compose, "status: snapshot.progress >= 100 ? 'scanning' : 'uploading'", 'upload scanning transition')
assertIncludes(compose, 'const MAX_CONCURRENT_ATTACHMENT_UPLOADS = 2', 'upload queue concurrency limit')
assertIncludes(compose, 'await runLimitedAttachmentUploads(pending.length, uploadPendingAttachment)', 'queued attachment uploads')
assertIncludes(compose, 'draftAttachmentIds: compose.value.attachments', 'draft and send reuse uploaded attachment ids')
assertIncludes(compose, "operationNotice.value = `发送失败：${getErrorMessage(error)}`", 'failed send keeps composer loaded')
assertIncludes(compose, 'await refreshSentMessages()', 'failed send refreshes sent state')
assertIncludes(compose, 'attachments: message.attachments?.map(mapStoredAttachmentToCompose) ?? []', 'failed sent record can restore attachments')

assertIncludes(form, 'const isSendConfirmOpen = ref(false)', 'send confirmation state')
assertIncludes(form, 'const sendSummary = computed(() => {', 'send summary computation')
assertIncludes(form, 'attachmentCount: attachments.length', 'attachment count summary')
assertIncludes(form, 'pdfCount: attachments.filter(isPdfAttachment).length', 'pdf count summary')
assertIncludes(form, 'totalBytes: attachments.reduce', 'total attachment bytes summary')
assertIncludes(form, "attachment.scanStatus === 'skipped'", 'skipped scan confirmation')
assertIncludes(form, 'function isPdfAttachment', 'pdf attachment classifier')
assertIncludes(form, "attachment.contentType.toLowerCase() === 'application/pdf'", 'pdf content type classifier')
assertIncludes(form, "attachment.filename.toLowerCase().endsWith('.pdf')", 'pdf filename classifier')
assertIncludes(form, 'function sendButtonClick()', 'send button confirmation flow')
assertIncludes(form, 'isSendConfirmOpen.value = true', 'confirmation opens for attachment send')
assertIncludes(form, 'function confirmSend()', 'confirmed send action')
assertIncludes(form, '<Dialog v-model:open="isSendConfirmOpen">', 'confirmation dialog')
assertIncludes(form, '<DialogTitle>确认发送邮件</DialogTitle>', 'confirmation title')
assertIncludes(form, 'sendSummary.pdfCount', 'confirmation displays pdf count')
assertIncludes(form, 'attachmentPreviewLabel(attachment)', 'attachment preview metadata display')
assertIncludes(form, 'formatAttachmentSize(sendSummary.totalBytes)', 'confirmation displays total size')
assertIncludes(form, 'sendSummary.riskyAttachments', 'confirmation displays risky attachments')
assertIncludes(form, '@click="confirmSend"', 'confirmation send button')
assertIncludes(form, '?preview=1', 'pdf preview link in attachment list')
assertIncludes(form, 'aria-label="下载附件"', 'download link in attachment list')
assertIncludes(form, 'aria-label="重新上传附件"', 'replace upload link in attachment list')
assertIncludes(compose, 'async function replaceAttachment(index: number, file: File)', 'replace saved attachment action')

assertIncludes(types, "status?: 'queued' | 'uploading' | 'scanning' | 'saved' | 'error' | 'blocked'", 'typed attachment lifecycle')
assertIncludes(types, 'pdfPageCount?: number | null', 'typed pdf page count')
assertIncludes(sentList, '<span>重新编辑</span>', 'failed send edit entry remains available')

console.log('pdf send flow contract verification ok')

if (process.env.RUN_PDF_RUNTIME === '1') {
  await runPdfRuntimeVerification()
} else {
  console.log('runtime pdf flow skipped; set RUN_PDF_RUNTIME=1 with a running API to execute it')
}

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}

async function runPdfRuntimeVerification() {
  const prisma = new PrismaClient()
  const baseUrl = (process.env.BASE_URL || process.env.APP_BASE_URL || 'http://127.0.0.1:4000').replace(/\/$/, '')
  const loginEmail = process.env.LOGIN_EMAIL || 'admin@example.com'
  const loginPassword = process.env.LOGIN_PASSWORD || 'password123'
  const marker = `pdf-flow-${Date.now()}`
  const pdfFilename = `${marker}.pdf`
  let cookie = ''
  let accountId = ''
  let attachmentId = ''
  let draftId = ''
  let failedSentMessageId = ''

  try {
    cookie = await login(baseUrl, loginEmail, loginPassword)
    accountId = await createIsolatedFailureAccount(prisma, marker)

    const uploaded = await uploadPdf(baseUrl, cookie, accountId, pdfFilename)
    attachmentId = uploaded.id
    assertEqual(uploaded.filename, pdfFilename, 'uploaded pdf filename')
    assertEqual(uploaded.contentType, 'application/pdf', 'uploaded pdf content type')
    assertEqual(uploaded.downloadable, true, 'uploaded pdf is downloadable')
    assertEqual(uploaded.pdfPageCount, 1, 'uploaded pdf page count')
    assertEqual(uploaded.previewStatus, 'ready', 'uploaded pdf preview status')
    if (!['clean', 'skipped'].includes(uploaded.scanStatus || '')) {
      throw new Error(`unexpected uploaded scan status: ${uploaded.scanStatus || 'missing'}`)
    }

    const createdDraft = await requestJson(baseUrl, '/api/drafts', {
      method: 'POST',
      cookie,
      body: {
        accountId,
        to: 'runtime-pdf-recipient@example.com',
        subject: marker,
        bodyText: 'Runtime PDF draft fixture.',
        bodyHtml: '<p><strong>Runtime PDF</strong> draft fixture.</p>',
        draftAttachmentIds: [attachmentId],
      },
    })
    draftId = createdDraft?.draft?.id || ''
    if (!draftId) throw new Error('draft create response did not include id')
    assertDraftHasPdf(createdDraft.draft, attachmentId, pdfFilename)

    const draftList = await requestJson(baseUrl, `/api/drafts?accountId=${encodeURIComponent(accountId)}&limit=20`, { cookie })
    const listedDraft = draftList?.drafts?.find((draft) => draft.id === draftId)
    if (!listedDraft) throw new Error('created draft was not returned by draft list')
    assertDraftHasPdf(listedDraft, attachmentId, pdfFilename)

    const preview = await requestRaw(baseUrl, `/api/attachments/${attachmentId}?preview=1`, { cookie })
    if (!preview.headers.get('content-type')?.includes('application/pdf')) {
      throw new Error(`preview did not return application/pdf: ${preview.headers.get('content-type') || 'missing'}`)
    }
    if (preview.headers.get('x-koi-attachment-preview') !== 'safe-inline') {
      throw new Error('preview response did not mark safe-inline')
    }
    if (!preview.headers.get('content-disposition')?.toLowerCase().includes('inline')) {
      throw new Error('preview response did not use inline content disposition')
    }

    const download = await requestRaw(baseUrl, `/api/attachments/${attachmentId}`, { cookie })
    if (!download.headers.get('content-disposition')?.toLowerCase().includes('attachment')) {
      throw new Error('download response did not use attachment content disposition')
    }

    await expectRequestFailure(baseUrl, '/api/send', {
      method: 'POST',
      cookie,
      body: {
        accountId,
        to: 'runtime-pdf-recipient@example.com',
        subject: marker,
        bodyText: 'Runtime PDF send fixture.',
        bodyHtml: '<p>Runtime PDF send fixture.</p>',
        draftId,
        draftAttachmentIds: [attachmentId],
      },
    }, 'BRIDGE_FAILED')

    const sentPayload = await requestJson(baseUrl, `/api/sent?accountId=${encodeURIComponent(accountId)}&limit=20`, { cookie })
    const failedSent = sentPayload?.messages?.find((message) => message.subject === marker)
    if (!failedSent) throw new Error('failed send record was not found in sent list')
    failedSentMessageId = failedSent.id
    if (failedSent.status !== 'error') throw new Error(`failed send status should be error, got ${failedSent.status}`)
    assertSentHasPdf(failedSent, pdfFilename)

    const auditActions = await prisma.auditLog.findMany({
      where: {
        OR: [
          { action: 'attachment.upload', targetId: attachmentId },
          { action: 'attachment.download', targetId: attachmentId },
          { action: 'mail.send.failure', accountId },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    })
    assertAuditAction(auditActions, 'attachment.upload')
    assertAuditAction(auditActions, 'attachment.download')
    assertAuditAction(auditActions, 'mail.send.failure')

    console.log('runtime pdf flow verification ok')
  } finally {
    await cleanupRuntimeFixtures(prisma, {
      draftId,
      attachmentId,
      failedSentMessageId,
      marker,
      accountId,
    })
    await prisma.$disconnect()
    if (cookie) {
      await requestJson(baseUrl, '/api/auth/logout', { method: 'POST', cookie }).catch(() => undefined)
    }
  }
}

async function login(baseUrl, email, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`login failed: ${response.status} ${text}`)
  }
  const cookie = response.headers.get('set-cookie')?.split(';')[0]
  if (!cookie) throw new Error('login response did not include session cookie')
  return cookie
}

async function createIsolatedFailureAccount(prisma, marker) {
  const account = await prisma.account.create({
    data: {
      email: `${marker}@koi.test`,
      displayName: 'Runtime PDF Fixture',
      provider: 'custom',
      authType: 'password',
      status: 'connected',
      host: '127.0.0.1',
      port: 993,
      tls: true,
      username: `${marker}@koi.test`,
      password: 'runtime-invalid-password',
      smtpHost: '127.0.0.1',
      smtpPort: 9,
      smtpTls: false,
      smtpUsername: `${marker}@koi.test`,
    },
  })
  return account.id
}

async function uploadPdf(baseUrl, cookie, accountId, filename) {
  const pdf = new Blob([minimalPdfBytes()], { type: 'application/pdf' })
  const form = new FormData()
  form.set('accountId', accountId)
  form.set('file', pdf, filename)
  const response = await fetch(`${baseUrl}/api/attachments`, {
    method: 'POST',
    headers: {
      cookie,
      'x-koi-action': 'true',
    },
    body: form,
  })
  const payload = await parseResponseBody(response)
  if (!response.ok) {
    throw new Error(`upload pdf failed: ${response.status} ${JSON.stringify(payload)}`)
  }
  if (!payload?.attachment?.id) throw new Error('upload response did not include attachment id')
  return payload.attachment
}

async function requestJson(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: {
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(options.body ? { 'content-type': 'application/json' } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  const payload = await parseResponseBody(response)
  if (!response.ok) {
    const message = typeof payload === 'object' && payload && ('message' in payload || 'statusMessage' in payload)
      ? payload.message || payload.statusMessage
      : JSON.stringify(payload)
    throw new Error(`${response.status} ${message}`)
  }
  return payload
}

async function requestRaw(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: {
      ...(options.cookie ? { cookie: options.cookie } : {}),
    },
  })
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}: ${await response.text()}`)
  }
  await response.arrayBuffer()
  return response
}

async function expectRequestFailure(baseUrl, path, options, expectedMessage) {
  try {
    await requestJson(baseUrl, path, options)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes(expectedMessage)) return
    throw error
  }
  throw new Error(`${path} unexpectedly succeeded`)
}

async function parseResponseBody(response) {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function assertDraftHasPdf(draft, attachmentId, filename) {
  const attachment = draft?.attachments?.find((item) => item.id === attachmentId)
  if (!attachment) throw new Error('draft does not include uploaded pdf attachment')
  assertEqual(attachment.filename, filename, 'draft pdf filename')
  assertEqual(attachment.contentType, 'application/pdf', 'draft pdf content type')
  assertEqual(attachment.downloadable, true, 'draft pdf downloadable')
  assertEqual(attachment.pdfPageCount, 1, 'draft pdf page count')
  assertEqual(attachment.previewStatus, 'ready', 'draft pdf preview status')
}

function assertSentHasPdf(message, filename) {
  const attachment = message?.attachments?.find((item) => item.filename === filename)
  if (!attachment) throw new Error('failed sent record does not include pdf attachment')
  assertEqual(attachment.contentType, 'application/pdf', 'failed sent pdf content type')
  assertEqual(attachment.downloadable, true, 'failed sent pdf downloadable')
  assertEqual(attachment.pdfPageCount, 1, 'failed sent pdf page count')
}

function assertAuditAction(logs, action) {
  if (!logs.some((log) => log.action === action)) {
    throw new Error(`missing audit action ${action}`)
  }
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label} expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}

async function cleanupRuntimeFixtures(prisma, fixture) {
  await prisma.retryJob.deleteMany({
    where: {
      OR: [
        fixture.failedSentMessageId ? { targetId: fixture.failedSentMessageId } : {},
        { targetId: { in: await findSentMessageIdsByMarker(prisma, fixture.marker) } },
        { summaryJson: { contains: fixture.marker } },
      ].filter((item) => Object.keys(item).length),
    },
  }).catch(() => undefined)
  if (fixture.draftId) {
    await prisma.draftMessage.deleteMany({ where: { id: fixture.draftId } }).catch(() => undefined)
  }
  if (fixture.failedSentMessageId) {
    await prisma.sentMessage.deleteMany({ where: { id: fixture.failedSentMessageId } }).catch(() => undefined)
  }
  await prisma.sentMessage.deleteMany({ where: { subject: { contains: fixture.marker } } }).catch(() => undefined)
  await prisma.mailAttachment.deleteMany({
    where: {
      OR: [
        fixture.attachmentId ? { id: fixture.attachmentId } : {},
        { filename: { contains: fixture.marker } },
      ].filter((item) => Object.keys(item).length),
    },
  }).catch(() => undefined)
  if (fixture.accountId) {
    await prisma.account.deleteMany({ where: { id: fixture.accountId } }).catch(() => undefined)
  }
}

async function findSentMessageIdsByMarker(prisma, marker) {
  const messages = await prisma.sentMessage.findMany({
    where: { subject: { contains: marker } },
    select: { id: true },
  }).catch(() => [])
  return messages.map((message) => message.id)
}

function minimalPdfBytes() {
  return new TextEncoder().encode([
    '%PDF-1.4',
    '1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj',
    '2 0 obj <</Type /Pages /Kids [3 0 R] /Count 1>> endobj',
    '3 0 obj <</Type /Page /Parent 2 0 R /MediaBox [0 0 200 80] /Contents 4 0 R>> endobj',
    '4 0 obj <</Length 44>> stream',
    'BT /F1 12 Tf 20 40 Td (Koi PDF fixture) Tj ET',
    'endstream endobj',
    'xref',
    '0 5',
    '0000000000 65535 f ',
    'trailer <</Root 1 0 R /Size 5>>',
    'startxref',
    '0',
    '%%EOF',
  ].join('\n'))
}

import { computed, ref, watch } from 'vue'
import { formatEmailDate, getErrorMessage } from '~/composables/useMailFormatters'
import type {
  AccountsResponse,
  ContactItem,
  ContactsResponse,
  ComposeState,
  DraftMessageItem,
  DraftMessagesResponse,
  EmailDetailResponse,
  MailSignatureItem,
  MailTemplateItem,
  SignaturesResponse,
  SentMessageItem,
  SentMessagesResponse,
  TemplatesResponse,
} from '~/types/mail'

function createEmptyCompose(): ComposeState {
  return {
    draftId: '',
    to: '',
    cc: '',
    bcc: '',
    subject: '',
    bodyText: '',
    bodyHtml: '',
    attachments: [],
  }
}

const MAX_ATTACHMENT_COUNT = 10
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
const MAX_TOTAL_ATTACHMENT_BYTES = 20 * 1024 * 1024
const MAX_ATTACHMENT_FILENAME_LENGTH = 255
const HIGH_RISK_ATTACHMENT_EXTENSIONS = new Set([
  'app',
  'bat',
  'cmd',
  'com',
  'cpl',
  'dll',
  'dmg',
  'exe',
  'hta',
  'jar',
  'js',
  'jse',
  'lnk',
  'msi',
  'ps1',
  'scr',
  'sh',
  'vbs',
  'wsf',
])
const HIGH_RISK_ATTACHMENT_MIME_PREFIXES = ['application/x-msdownload', 'application/x-msdos-program', 'application/x-sh', 'application/x-bat']
const WATCH_ATTACHMENT_EXTENSIONS = new Set(['7z', 'docm', 'gz', 'iso', 'rar', 'tar', 'xlsm', 'zip'])
const WATCH_ATTACHMENT_CONTENT_TYPES = new Set([
  'application/gzip',
  'application/vnd.ms-excel.sheet.macroenabled.12',
  'application/vnd.ms-word.document.macroenabled.12',
  'application/x-7z-compressed',
  'application/x-iso9660-image',
  'application/x-rar-compressed',
  'application/x-tar',
  'application/zip',
])

export async function useCompose() {
  const route = useRoute()
  const router = useRouter()

  const composeAccountId = ref<string | null>(typeof route.query.accountId === 'string' ? route.query.accountId : null)
  const selectedAccountId = ref<string | null>(typeof route.query.accountId === 'string' ? route.query.accountId : null)
  const operationNotice = ref('')
  const isSending = ref(false)
  const isSavingDraft = ref(false)
  const deletingDraftId = ref<string | null>(null)
  const retryingSentMessageId = ref<string | null>(null)
  const initializedQueryKey = ref('')
  const appliedDefaultSignatureKey = ref('')
  const compose = ref<ComposeState>(createEmptyCompose())
  const retryableAttachmentFiles = new Map<string, File>()

  const accountsFetch = useFetch<AccountsResponse>('/api/accounts', {
    default: () => ({ accounts: [] }),
  })
  const sentMessagesFetch = useFetch<SentMessagesResponse>('/api/sent', {
    query: computed(() => ({
      accountId: selectedAccountId.value ?? undefined,
    })),
    watch: [selectedAccountId],
    default: () => ({ messages: [] }),
  })
  const draftMessagesFetch = useFetch<DraftMessagesResponse>('/api/drafts', {
    query: computed(() => ({
      accountId: selectedAccountId.value ?? undefined,
    })),
    watch: [selectedAccountId],
    default: () => ({ drafts: [] }),
  })
  const contactsFetch = useFetch<ContactsResponse>('/api/contacts', {
    query: { take: 100 },
    default: () => ({ contacts: [] }),
  })
  const signaturesFetch = useFetch<SignaturesResponse>('/api/signatures', {
    default: () => ({ signatures: [] }),
  })
  const templatesFetch = useFetch<TemplatesResponse>('/api/templates', {
    default: () => ({ templates: [] }),
  })
  const [
    { data: accountsData, refresh: refreshAccounts },
    { data: sentMessagesData, refresh: refreshSentMessages },
    { data: draftMessagesData, refresh: refreshDraftMessages },
    { data: contactsData, refresh: refreshContacts },
    { data: signaturesData, refresh: refreshSignatures },
    { data: templatesData, refresh: refreshTemplates },
  ] = await Promise.all([accountsFetch, sentMessagesFetch, draftMessagesFetch, contactsFetch, signaturesFetch, templatesFetch])

  const accounts = computed(() => accountsData.value?.accounts ?? [])
  const composeAccount = computed(() => accounts.value.find((account) => account.id === composeAccountId.value) ?? null)
  const sentMessages = computed(() => sentMessagesData.value?.messages.slice(0, 10) ?? [])
  const draftMessages = computed(() => draftMessagesData.value?.drafts.slice(0, 10) ?? [])
  const contacts = computed(() => contactsData.value?.contacts ?? [])
  const signatures = computed(() => signaturesData.value?.signatures ?? [])
  const templates = computed(() => templatesData.value?.templates ?? [])
  const defaultSignature = computed(() => {
    const accountId = composeAccountId.value
    return signatures.value.find((signature) => signature.isDefault && signature.accountId === accountId)
      ?? signatures.value.find((signature) => signature.isDefault && !signature.accountId)
      ?? null
  })

  if (import.meta.client) {
    $fetch('/api/contacts/import-history', { method: 'POST' })
      .then(() => refreshContacts())
      .catch(() => undefined)
  }

  watch(
    accounts,
    (list) => {
      if (!list.length) {
        composeAccountId.value = null
        selectedAccountId.value = null
        return
      }

      if (!composeAccountId.value || !list.some((account) => account.id === composeAccountId.value)) {
        composeAccountId.value = selectedAccountId.value ?? list[0].id
      }
      if (!selectedAccountId.value || !list.some((account) => account.id === selectedAccountId.value)) {
        selectedAccountId.value = composeAccountId.value ?? list[0].id
      }
    },
    { immediate: true },
  )

  watch(composeAccountId, (accountId) => {
    if (accountId) {
      selectedAccountId.value = accountId
    }
    applyDefaultSignature()
  })

  watch(signatures, () => applyDefaultSignature())

  async function initializeFromQuery() {
    const draftId = typeof route.query.draftId === 'string' ? route.query.draftId : ''
    const replyTo = typeof route.query.replyTo === 'string' ? route.query.replyTo : ''
    const queryKey = draftId ? `draft:${draftId}` : replyTo ? `reply:${replyTo}` : ''

    if (!queryKey || initializedQueryKey.value === queryKey) {
      return
    }

    if (draftId) {
      const drafts = draftMessagesData.value?.drafts ?? []
      const draft = drafts.find((message) => message.id === draftId)
      if (draft) {
        loadDraft(draft, false)
        initializedQueryKey.value = queryKey
      }
      return
    }

    try {
      const response = await $fetch<EmailDetailResponse>(`/api/emails/${replyTo}`)
      const email = response.email
      const subject = email.subject.toLowerCase().startsWith('re:')
        ? email.subject
        : `Re: ${email.subject}`
      const quotedBody = (email.bodyText || email.snippet || '').trim()
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n')
      const quotedHeader = `${formatEmailDate(email.date)}，${email.fromName ?? email.fromAddress} 写道：`

      composeAccountId.value = email.accountId
      selectedAccountId.value = email.accountId
      compose.value = {
        draftId: '',
        to: email.fromAddress,
        cc: '',
        bcc: '',
        subject,
        bodyText: quotedBody ? `\n\n${quotedHeader}\n${quotedBody}` : '',
        bodyHtml: quotedBody ? `<p>${escapeHtml(quotedHeader)}</p><blockquote>${escapeHtml(quotedBody).replace(/\n/g, '<br>')}</blockquote>` : '',
        attachments: [],
      }
      initializedQueryKey.value = queryKey
      appliedDefaultSignatureKey.value = ''
    } catch (error) {
      operationNotice.value = `加载回复邮件失败：${getErrorMessage(error)}`
    }
  }

  watch(draftMessagesData, () => {
    void initializeFromQuery()
  }, { immediate: true })

  function clearCompose() {
    compose.value = createEmptyCompose()
    retryableAttachmentFiles.clear()
    initializedQueryKey.value = ''
    appliedDefaultSignatureKey.value = ''
    applyDefaultSignature()
    void router.replace({ query: composeAccountId.value ? { accountId: composeAccountId.value } : {} })
  }

  function loadDraft(message: DraftMessageItem, updateRoute = true) {
    composeAccountId.value = message.accountId
    selectedAccountId.value = message.accountId
    compose.value = {
      draftId: message.id,
      to: message.to ?? '',
      cc: message.cc ?? '',
      bcc: message.bcc ?? '',
      subject: message.subject ?? '',
      bodyText: message.bodyText ?? '',
      bodyHtml: message.bodyHtml ?? '',
      attachments: message.attachments?.map((attachment) => ({
        id: attachment.id,
        filename: attachment.filename,
        contentType: attachment.contentType,
        size: attachment.size ?? 0,
        downloadable: attachment.downloadable,
        status: 'saved',
        ...classifyAttachmentRisk(attachment.filename, attachment.contentType),
      })) ?? [],
    }
    retryableAttachmentFiles.clear()
    operationNotice.value = '草稿已载入'
    appliedDefaultSignatureKey.value = ''
    if (updateRoute) {
      initializedQueryKey.value = `draft:${message.id}`
      void router.replace({ query: { draftId: message.id } })
    }
  }

  async function saveDraft() {
    const accountId = composeAccountId.value || selectedAccountId.value
    if (!accountId) return

    if (hasBlockingAttachments()) {
      operationNotice.value = '请先移除读取失败或超出限制的附件'
      return
    }

    const hasContent = compose.value.to || compose.value.cc || compose.value.bcc || compose.value.subject || compose.value.bodyText || compose.value.bodyHtml || compose.value.attachments.length
    if (!hasContent) {
      operationNotice.value = '草稿为空'
      return
    }

    isSavingDraft.value = true
    try {
      const payload = {
        accountId,
        to: compose.value.to,
        cc: compose.value.cc,
        bcc: compose.value.bcc,
        subject: compose.value.subject,
        bodyText: compose.value.bodyText,
        bodyHtml: compose.value.bodyHtml,
        draftAttachmentIds: compose.value.attachments
          .filter((attachment) => attachment.id && !attachment.contentBase64)
          .map((attachment) => attachment.id),
        attachments: compose.value.attachments
          .filter((attachment) => attachment.contentBase64)
          .map((attachment) => ({
            filename: attachment.filename,
            contentType: attachment.contentType,
            size: attachment.size,
            contentBase64: attachment.contentBase64,
          })),
      }
      const response = compose.value.draftId
        ? await $fetch<{ draft: DraftMessageItem }>(`/api/drafts/${compose.value.draftId}`, {
            method: 'PATCH',
            body: payload,
          })
        : await $fetch<{ draft: DraftMessageItem }>('/api/drafts', {
            method: 'POST',
            body: payload,
          })

      compose.value.draftId = response.draft.id
      compose.value.attachments = response.draft.attachments?.map((attachment) => ({
        id: attachment.id,
        filename: attachment.filename,
        contentType: attachment.contentType,
        size: attachment.size ?? 0,
        downloadable: attachment.downloadable,
        status: 'saved',
      })) ?? []
      operationNotice.value = '草稿已保存'
      await refreshDraftMessages()
      initializedQueryKey.value = `draft:${response.draft.id}`
      void router.replace({ query: { draftId: response.draft.id } })
    } catch (error) {
      operationNotice.value = `保存草稿失败：${getErrorMessage(error)}`
    } finally {
      isSavingDraft.value = false
    }
  }

  async function sendMessage() {
    const accountId = composeAccountId.value || selectedAccountId.value
    if (!accountId || !compose.value.to || !compose.value.subject || (!compose.value.bodyText && !compose.value.bodyHtml && !compose.value.attachments.length)) {
      return
    }
    if (hasBlockingAttachments()) {
      operationNotice.value = '请先移除读取失败或超出限制的附件'
      return
    }

    isSending.value = true
    try {
      const response = await $fetch<{ messageId?: string, remoteAppend?: { ok: boolean, folder?: string, error?: string, skipped?: boolean } }>('/api/send', {
        method: 'POST',
        body: {
          accountId,
          to: compose.value.to,
          cc: compose.value.cc || undefined,
          bcc: compose.value.bcc || undefined,
          subject: compose.value.subject,
          bodyText: compose.value.bodyText,
          bodyHtml: compose.value.bodyHtml,
          draftId: compose.value.draftId || undefined,
          draftAttachmentIds: compose.value.attachments
            .filter((attachment) => attachment.id && !attachment.contentBase64)
            .map((attachment) => attachment.id),
          attachments: compose.value.attachments
            .filter((attachment) => attachment.contentBase64)
            .map((attachment) => ({
              filename: attachment.filename,
              contentType: attachment.contentType,
              size: attachment.size,
              contentBase64: attachment.contentBase64,
            })),
        },
      })
      operationNotice.value = response.remoteAppend?.ok
        ? `邮件已发送并保存到 ${response.remoteAppend.folder ?? '已发送'}`
        : `邮件已发送；本地已保存发送记录${response.remoteAppend?.error ? `（${response.remoteAppend.error}）` : ''}`
      if (compose.value.draftId) {
        await $fetch(`/api/drafts/${compose.value.draftId}`, { method: 'DELETE' }).catch(() => undefined)
      }
      clearCompose()
      await Promise.all([refreshSentMessages(), refreshDraftMessages(), refreshAccounts()])
    } catch (error) {
      operationNotice.value = `发送失败：${getErrorMessage(error)}`
      await refreshSentMessages()
    } finally {
      isSending.value = false
    }
  }

  async function deleteDraft(message: DraftMessageItem) {
    deletingDraftId.value = message.id
    try {
      await $fetch(`/api/drafts/${message.id}`, { method: 'DELETE' })
      if (compose.value.draftId === message.id) {
        clearCompose()
      }
      operationNotice.value = '草稿已删除'
      await refreshDraftMessages()
    } catch (error) {
      operationNotice.value = `删除草稿失败：${getErrorMessage(error)}`
    } finally {
      deletingDraftId.value = null
    }
  }

  async function retrySentMessage(message: SentMessageItem) {
    retryingSentMessageId.value = message.id
    try {
      const response = await $fetch<{ messageId?: string, appendOnly?: boolean, remoteAppend?: { ok: boolean, folder?: string, error?: string } }>(`/api/sent/${message.id}/retry`, {
        method: 'POST',
      })
      operationNotice.value = response.appendOnly
        ? response.remoteAppend?.ok
          ? `已保存发送副本到 ${response.remoteAppend.folder ?? '已发送'}`
          : `发送副本仍仅保存在本地${response.remoteAppend?.error ? `（${response.remoteAppend.error}）` : ''}`
        : response.remoteAppend?.ok
          ? `邮件已重新发送并保存到 ${response.remoteAppend.folder ?? '已发送'}`
          : `邮件已重新发送；本地发送记录已更新${response.remoteAppend?.error ? `（${response.remoteAppend.error}）` : ''}`
      await refreshSentMessages()
    } catch (error) {
      operationNotice.value = `重试失败：${getErrorMessage(error)}`
      await refreshSentMessages()
    } finally {
      retryingSentMessageId.value = null
    }
  }

  async function addAttachments(files: FileList | File[]) {
    const list = Array.from(files)
    if (!list.length) return
    const accountId = composeAccountId.value || selectedAccountId.value
    if (!accountId) {
      operationNotice.value = '请先选择发件邮箱'
      return
    }

    const accepted = compose.value.attachments.filter((attachment) => attachment.status !== 'error')
    let nextCount = accepted.length
    let nextTotal = accepted.reduce((total, attachment) => total + (attachment.size || 0), 0)
    const pending: ComposeState['attachments'] = list.map((file) => {
      const error = validateAttachmentFile(file, nextCount, nextTotal)
      if (!error) {
        nextCount += 1
        nextTotal += file.size
      }
      return {
        filename: file.name || 'attachment',
        contentType: file.type || 'application/octet-stream',
        size: file.size,
        status: error ? 'error' as const : 'uploading' as const,
        error,
        canRetry: Boolean(error),
        ...classifyAttachmentRisk(file.name || 'attachment', file.type || 'application/octet-stream'),
      }
    })

    const startIndex = compose.value.attachments.length
    compose.value.attachments = [...compose.value.attachments, ...pending]
    await Promise.all(pending.map(async (attachment, index) => {
      const file = list[index]
      if (attachment.error) {
        retryableAttachmentFiles.set(getAttachmentRetryKey(attachment), file)
        return
      }
      try {
        const uploaded = await uploadAttachmentFile(accountId, file)
        compose.value.attachments[startIndex + index] = {
          ...attachment,
          id: uploaded.id,
          filename: uploaded.filename,
          contentType: uploaded.contentType,
          size: uploaded.size ?? file.size,
          downloadable: uploaded.downloadable,
          downloadUnavailableReason: uploaded.downloadUnavailableReason,
          status: 'saved',
          canRetry: false,
          error: '',
          ...classifyAttachmentRisk(uploaded.filename, uploaded.contentType),
        }
      } catch (error) {
        compose.value.attachments[startIndex + index] = {
          ...attachment,
          status: 'error',
          error: getErrorMessage(error),
          canRetry: true,
        }
        retryableAttachmentFiles.set(getAttachmentRetryKey(compose.value.attachments[startIndex + index]), file)
      }
    }))

    const completedAttachments = compose.value.attachments.slice(startIndex, startIndex + pending.length)
    const addedCount = completedAttachments.filter((attachment) => attachment.status === 'saved').length
    const failedCount = completedAttachments.filter((attachment) => attachment.status === 'error').length
    if (addedCount && failedCount) {
      operationNotice.value = `已添加 ${addedCount} 个附件，${failedCount} 个附件未通过校验`
    } else if (addedCount) {
      operationNotice.value = `已添加 ${addedCount} 个附件`
    } else {
      operationNotice.value = '附件未通过校验'
    }
  }

  function removeAttachment(index: number) {
    const [removed] = compose.value.attachments.splice(index, 1)
    if (removed) {
      retryableAttachmentFiles.delete(getAttachmentRetryKey(removed))
    }
  }

  async function retryAttachment(index: number) {
    const accountId = composeAccountId.value || selectedAccountId.value
    if (!accountId) {
      operationNotice.value = '请先选择发件邮箱'
      return
    }

    const attachment = compose.value.attachments[index]
    if (!attachment || attachment.status !== 'error') {
      return
    }

    const retryKey = getAttachmentRetryKey(attachment)
    const file = retryableAttachmentFiles.get(retryKey)
    if (!file) {
      operationNotice.value = '无法重试该附件，请重新选择文件'
      return
    }

    const accepted = compose.value.attachments.filter((item, itemIndex) => itemIndex !== index && item.status !== 'error')
    const currentCount = accepted.length
    const currentTotal = accepted.reduce((total, item) => total + (item.size || 0), 0)
    const validationError = validateAttachmentFile(file, currentCount, currentTotal)
    if (validationError) {
      compose.value.attachments[index] = {
        ...attachment,
        error: validationError,
        canRetry: true,
      }
      operationNotice.value = validationError
      return
    }

    compose.value.attachments[index] = {
      ...attachment,
      status: 'uploading',
      error: '',
      canRetry: false,
    }

    try {
      const uploaded = await uploadAttachmentFile(accountId, file)
      compose.value.attachments[index] = {
        id: uploaded.id,
        filename: uploaded.filename,
        contentType: uploaded.contentType,
        size: uploaded.size ?? file.size,
        downloadable: uploaded.downloadable,
        downloadUnavailableReason: uploaded.downloadUnavailableReason,
        status: 'saved',
        canRetry: false,
        ...classifyAttachmentRisk(uploaded.filename, uploaded.contentType),
      }
      retryableAttachmentFiles.delete(retryKey)
      operationNotice.value = `附件 ${uploaded.filename} 已重新上传`
    } catch (error) {
      compose.value.attachments[index] = {
        ...attachment,
        status: 'error',
        error: getErrorMessage(error),
        canRetry: true,
      }
      retryableAttachmentFiles.set(retryKey, file)
      operationNotice.value = `附件重试失败：${getErrorMessage(error)}`
    }
  }

  function addRecipient(field: 'to' | 'cc' | 'bcc', contact: ContactItem) {
    const current = compose.value[field]
    const addresses = current
      .split(/[,;]/)
      .map((item) => item.trim())
      .filter(Boolean)
    if (addresses.some((address) => address.toLowerCase().includes(contact.email.toLowerCase()))) {
      return
    }

    const label = contact.displayName ? `${contact.displayName} <${contact.email}>` : contact.email
    compose.value[field] = [...addresses, label].join(', ')
  }

  function applyDefaultSignature() {
    const signature = defaultSignature.value
    if (!signature || compose.value.draftId || compose.value.bodyText.trim()) {
      return
    }

    const key = `${composeAccountId.value ?? 'global'}:${signature.id}`
    if (appliedDefaultSignatureKey.value === key) return

    compose.value.bodyText = signature.contentText
    compose.value.bodyHtml = textToHtml(signature.contentText)
    appliedDefaultSignatureKey.value = key
  }

  function insertSignature(signature: MailSignatureItem) {
    if (!signature.contentText.trim()) {
      operationNotice.value = '签名内容为空'
      return
    }
    operationNotice.value = '签名已插入'
  }

  function insertTemplate(template: MailTemplateItem) {
    if (!compose.value.subject && template.subject) {
      compose.value.subject = template.subject
    }
    if (!template.bodyText.trim()) {
      operationNotice.value = template.subject ? '模板主题已填入' : '模板内容为空'
      return
    }
    operationNotice.value = '模板已插入'
  }

  function hasBlockingAttachments() {
    return compose.value.attachments.some((attachment) => attachment.status === 'reading' || attachment.status === 'uploading' || attachment.status === 'error')
  }

  return {
    accounts,
    composeAccount,
    composeAccountId,
    selectedAccountId,
    operationNotice,
    isSending,
    isSavingDraft,
    deletingDraftId,
    retryingSentMessageId,
    compose,
    sentMessages,
    draftMessages,
    contacts,
    signatures,
    templates,
    clearCompose,
    loadDraft,
    saveDraft,
    sendMessage,
    deleteDraft,
    retrySentMessage,
    addAttachments,
    removeAttachment,
    retryAttachment,
    addRecipient,
    insertSignature,
    insertTemplate,
    refreshSignatures,
    refreshTemplates,
  }
}

function validateAttachmentFile(file: File, currentCount: number, currentTotal: number) {
  const filename = file.name || 'attachment'
  if (currentCount + 1 > MAX_ATTACHMENT_COUNT) {
    return `附件数量不能超过 ${MAX_ATTACHMENT_COUNT} 个`
  }
  if (filename.length > MAX_ATTACHMENT_FILENAME_LENGTH) {
    return `文件名不能超过 ${MAX_ATTACHMENT_FILENAME_LENGTH} 个字符`
  }
  if (file.size <= 0) {
    return '附件为空'
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return `单个附件不能超过 ${formatBytes(MAX_ATTACHMENT_BYTES)}`
  }
  if (currentTotal + file.size > MAX_TOTAL_ATTACHMENT_BYTES) {
    return `附件总大小不能超过 ${formatBytes(MAX_TOTAL_ATTACHMENT_BYTES)}`
  }
  return ''
}

function classifyAttachmentRisk(filename: string, contentType: string) {
  const extension = getFileExtension(filename)
  const normalizedContentType = contentType.toLowerCase()

  if (
    HIGH_RISK_ATTACHMENT_EXTENSIONS.has(extension)
    || HIGH_RISK_ATTACHMENT_MIME_PREFIXES.some((prefix) => normalizedContentType.startsWith(prefix))
  ) {
    return {
      riskLevel: 'danger' as const,
      riskReason: '高风险附件类型，发送前请确认来源和收件人',
    }
  }

  if (WATCH_ATTACHMENT_EXTENSIONS.has(extension) || WATCH_ATTACHMENT_CONTENT_TYPES.has(normalizedContentType)) {
    return {
      riskLevel: 'warning' as const,
      riskReason: '压缩包或宏文档可能包含可执行内容',
    }
  }

  return {}
}

function getFileExtension(filename: string) {
  const lastSegment = filename.toLowerCase().split(/[\\/]/).pop() ?? ''
  const dotIndex = lastSegment.lastIndexOf('.')
  return dotIndex >= 0 ? lastSegment.slice(dotIndex + 1) : ''
}

function getAttachmentRetryKey(attachment: Pick<ComposeState['attachments'][number], 'filename' | 'size' | 'contentType'>) {
  return `${attachment.filename}:${attachment.size}:${attachment.contentType}`
}

function textToHtml(value: string) {
  const escaped = escapeHtml(value)
  if (!escaped.trim()) return ''
  return escaped.split(/\n{2,}/).map((block) => `<p>${block.replace(/\n/g, '<br>')}</p>`).join('')
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function formatBytes(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${Math.round(bytes / 1024 / 1024)}MB`
    : `${Math.round(bytes / 1024)}KB`
}

async function uploadAttachmentFile(accountId: string, file: File) {
  const form = new FormData()
  form.set('accountId', accountId)
  form.set('file', file, file.name || 'attachment')
  const response = await $fetch<{
    attachment: {
      id?: string
      filename: string
      contentType: string
      size: number | null
      downloadable?: boolean
      downloadUnavailableReason?: string | null
    }
  }>('/api/attachments', {
    method: 'POST',
    body: form,
  })
  if (!response.attachment.id) {
    throw new Error('附件上传失败')
  }
  return response.attachment
}

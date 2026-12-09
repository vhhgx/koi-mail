import { createApiError } from './route-errors.js'

const ALLOWED_EMAIL_VIEWS = new Set(['new', 'all', 'history', 'starred', 'sent', 'archive'])
const DEFAULT_EMAIL_LIST_LIMIT = 50
const MAX_EMAIL_LIST_LIMIT = 200
const MAX_EMAIL_LIST_OFFSET = 100_000
const MAX_SEARCH_LENGTH = 120
const ALLOWED_TICKET_STATUSES = new Set(['open', 'in_progress', 'waiting', 'closed'])
const ALLOWED_SORTS = new Set(['date_desc', 'sla_asc', 'sla_desc'])

export type EmailListView = 'new' | 'all' | 'history' | 'starred' | 'sent' | 'archive'

export type NormalizedEmailListQuery = {
  view: EmailListView
  accountId?: string
  folder?: string
  search?: string
  from?: string
  to?: string
  subject?: string
  dateFrom?: Date
  dateTo?: Date
  hasAttachment?: boolean
  agentTicketStatus?: 'open' | 'in_progress' | 'waiting' | 'closed'
  agentTicketAssignee?: string
  assignedOnly?: boolean
  sort: 'date_desc' | 'sla_asc' | 'sla_desc'
  take: number
  offset: number
}

type EmailListQuery = {
  view?: unknown
  accountId?: unknown
  folder?: unknown
  q?: unknown
  from?: unknown
  to?: unknown
  subject?: unknown
  dateFrom?: unknown
  dateTo?: unknown
  hasAttachment?: unknown
  agentTicketStatus?: unknown
  agentTicketAssignee?: unknown
  assignedOnly?: unknown
  sort?: unknown
  limit?: unknown
  offset?: unknown
}

export function normalizeEmailListQuery(query: EmailListQuery): NormalizedEmailListQuery {
  const view = normalizeView(query.view)
  const accountId = normalizeOptionalId(query.accountId, 'accountId')
  const folder = normalizeOptionalFolder(query.folder)
  const search = normalizeSearch(query.q)
  const from = normalizeSearch(query.from)
  const to = normalizeSearch(query.to)
  const subject = normalizeSearch(query.subject)
  const dateFrom = normalizeDate(query.dateFrom, 'dateFrom')
  const dateTo = normalizeDate(query.dateTo, 'dateTo')
  const hasAttachment = normalizeBoolean(query.hasAttachment, 'hasAttachment')
  const agentTicketStatus = normalizeTicketStatus(query.agentTicketStatus)
  const agentTicketAssignee = normalizeSearch(query.agentTicketAssignee)
  const assignedOnly = normalizeBoolean(query.assignedOnly, 'assignedOnly')
  const sort = normalizeSort(query.sort)
  const take = normalizeLimit(query.limit)
  const offset = normalizeOffset(query.offset)

  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw createApiError(400, 'EMAIL_DATE_RANGE_INVALID', '开始日期不能晚于结束日期')
  }

  return {
    view,
    accountId,
    folder,
    search,
    from,
    to,
    subject,
    dateFrom,
    dateTo,
    hasAttachment,
    agentTicketStatus,
    agentTicketAssignee,
    assignedOnly,
    sort,
    take,
    offset,
  }
}

function normalizeView(value: unknown): EmailListView {
  if (typeof value === 'undefined') return 'history'
  const view = singleString(value, 'view')

  if (!ALLOWED_EMAIL_VIEWS.has(view)) {
    throw createApiError(400, 'EMAIL_VIEW_INVALID', '邮件视图必须是 new、all、history、starred、sent 或 archive')
  }

  return view as EmailListView
}

function normalizeOptionalId(value: unknown, field: string) {
  if (typeof value === 'undefined' || value === null || value === '') return undefined

  const id = singleString(value, field).trim()
  if (!id) return undefined

  if (id.length > 80 || /[\u0000-\u001f]/.test(id)) {
    throw createApiError(400, 'FIELD_INVALID', `${field} 格式不正确`, { field })
  }

  return id
}

function normalizeOptionalFolder(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return undefined

  const folder = singleString(value, 'folder').trim()
  if (!folder) return undefined

  if (folder.length > 255 || /[\u0000-\u001f]/.test(folder)) {
    throw createApiError(400, 'EMAIL_FOLDER_INVALID', '邮件文件夹格式不正确')
  }

  return folder
}

function normalizeSearch(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return undefined

  const search = singleString(value, 'q').trim()
  if (!search) return undefined

  if (search.length > MAX_SEARCH_LENGTH || /[\u0000-\u001f]/.test(search)) {
    throw createApiError(400, 'EMAIL_SEARCH_INVALID', `搜索关键词不能超过 ${MAX_SEARCH_LENGTH} 个字符`, { maxLength: MAX_SEARCH_LENGTH })
  }

  return search
}

function normalizeLimit(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return DEFAULT_EMAIL_LIST_LIMIT

  const rawLimit = singleString(value, 'limit')
  if (!/^\d+$/.test(rawLimit)) {
    throw createApiError(400, 'LIMIT_INVALID', '列表数量必须是正整数')
  }

  const limit = Number(rawLimit)
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_EMAIL_LIST_LIMIT) {
    throw createApiError(400, 'LIMIT_INVALID', `列表数量必须在 1 到 ${MAX_EMAIL_LIST_LIMIT} 之间`, { min: 1, max: MAX_EMAIL_LIST_LIMIT })
  }

  return limit
}

function normalizeOffset(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return 0

  const rawOffset = singleString(value, 'offset')
  if (!/^\d+$/.test(rawOffset)) {
    throw createApiError(400, 'OFFSET_INVALID', '偏移量必须是非负整数')
  }

  const offset = Number(rawOffset)
  if (!Number.isInteger(offset) || offset < 0 || offset > MAX_EMAIL_LIST_OFFSET) {
    throw createApiError(400, 'OFFSET_INVALID', `偏移量必须在 0 到 ${MAX_EMAIL_LIST_OFFSET} 之间`, { min: 0, max: MAX_EMAIL_LIST_OFFSET })
  }

  return offset
}

function normalizeDate(value: unknown, field: string) {
  if (typeof value === 'undefined' || value === null || value === '') return undefined

  const raw = singleString(value, field).trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw createApiError(400, 'DATE_INVALID', `${field} 必须是 YYYY-MM-DD 格式`, { field })
  }

  const date = new Date(`${raw}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) {
    throw createApiError(400, 'DATE_INVALID', `${field} 日期不正确`, { field })
  }

  if (field === 'dateTo') {
    date.setUTCHours(23, 59, 59, 999)
  }

  return date
}

function normalizeBoolean(value: unknown, field: string) {
  if (typeof value === 'undefined' || value === null || value === '') return undefined

  const raw = singleString(value, field)
  if (raw === 'true') return true
  if (raw === 'false') return false

  throw createApiError(400, 'BOOLEAN_INVALID', `${field} 必须是 true 或 false`, { field })
}

function normalizeTicketStatus(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '' || value === 'all') return undefined

  const status = singleString(value, 'agentTicketStatus')
  if (!ALLOWED_TICKET_STATUSES.has(status)) {
    throw createApiError(400, 'AGENT_TICKET_STATUS_INVALID', '处理状态必须是 open、in_progress、waiting 或 closed')
  }

  return status as 'open' | 'in_progress' | 'waiting' | 'closed'
}

function normalizeSort(value: unknown) {
  if (typeof value === 'undefined' || value === null || value === '') return 'date_desc'

  const sort = singleString(value, 'sort')
  if (!ALLOWED_SORTS.has(sort)) {
    throw createApiError(400, 'EMAIL_SORT_INVALID', '排序方式不正确')
  }

  return sort as 'date_desc' | 'sla_asc' | 'sla_desc'
}

function singleString(value: unknown, field: string) {
  if (Array.isArray(value)) {
    throw createApiError(400, 'FIELD_INVALID', `${field} 只能提供一次`, { field })
  }

  if (typeof value !== 'string') {
    throw createApiError(400, 'FIELD_INVALID', `${field} 必须是字符串`, { field })
  }

  return value
}

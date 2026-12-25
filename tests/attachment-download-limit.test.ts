import type Router from '@koa/router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAttachmentsDownload } from '../apps/api/src/modules/attachments/download.js'
import { registerAgentsDownload } from '../apps/api/src/modules/agents/download.js'
import { mcpDownloadAttachment } from '../apps/api/src/modules/mcp/tools/attachments.js'
import { mapAttachmentRecord } from '../apps/api/src/modules/attachments/serializer.js'
import { mapEmailRecord } from '../apps/api/src/modules/emails/serializer.js'
import { loadAttachmentMetadata, mapAgentAttachmentList } from '../apps/api/src/modules/attachments/content.js'

const mocks = vi.hoisted(() => ({
  settings: { maxAttachmentDownloadBytes: 0, largeAttachmentConfirmBytes: 1024 * 1024 },
  cached: { maxAttachmentDownloadBytes: 0 },
  attachment: vi.fn(),
  attachments: vi.fn(),
  email: vi.fn(),
  read: vi.fn(),
  audit: vi.fn(),
}))

vi.mock('../server/utils/prisma.js', () => ({
  prisma: {
    mailAttachment: { findUnique: mocks.attachment, findMany: mocks.attachments },
    email: { findUnique: mocks.email },
  },
}))
vi.mock('../server/utils/attachments.js', () => ({ readAttachmentContentById: mocks.read }))
vi.mock('../server/utils/system-settings.js', () => ({ getCachedSystemSettings: () => mocks.cached }))
vi.mock('../apps/api/src/shared/settings.js', () => ({ getSystemSettingsLocal: async () => mocks.settings }))
vi.mock('../apps/api/src/shared/audit.js', () => ({ writeAuditLog: mocks.audit }))
vi.mock('../apps/api/src/shared/permissions.js', () => ({ requireAccountPermission: async () => ({ id: 'user' }) }))
vi.mock('../apps/api/src/modules/agents/permissions.js', () => ({
  requireAgentAccountPermission: async () => ({ id: 'agent' }),
  assertAgentAccountPermissionLocal: vi.fn(),
}))
vi.mock('../apps/api/src/modules/agents/audit.js', () => ({ auditAgentSuccessLocal: vi.fn() }))
vi.mock('../apps/api/src/modules/agents/attachment-confirmation.js', () => ({
  assertConfirmedAgentAttachmentDownloadLocal: vi.fn(),
  createAgentAttachmentDownloadOperationLocal: vi.fn(),
}))
vi.mock('../apps/api/src/modules/mcp/confirmation.js', () => ({ buildMcpConfirmationRequiredResponse: vi.fn() }))

const limit = 5 * 1024 * 1024
const edge = {
  id: 'edge', filename: 'edge.pdf', size: limit, accountId: 'account', emailId: 'email',
  contentType: 'application/pdf', scanStatus: 'clean', scanVerdict: null, scanDetail: null,
}
const large = { ...edge, id: 'large', filename: 'large.pdf', size: limit + 1 }

function context(id: string, query = {}) {
  return { params: { id }, query, set: vi.fn(), body: undefined as unknown }
}

const handlers = new Map<string, (ctx: ReturnType<typeof context>) => Promise<void>>()
const router = { get: (path: string, handler: (ctx: ReturnType<typeof context>) => Promise<void>) => handlers.set(path, handler) }
registerAttachmentsDownload(router as unknown as Router)
registerAgentsDownload(router as unknown as Router)
const download = handlers.get('/api/attachments/:id')!
const downloadAll = handlers.get('/api/emails/:id/attachments/download-all')!
const agentDownload = handlers.get('/api/agent/attachments/:id/download')!

describe('configured attachment download limit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.settings.maxAttachmentDownloadBytes = limit
    mocks.cached.maxAttachmentDownloadBytes = 100 * 1024 * 1024
    mocks.attachment.mockResolvedValue(large)
    mocks.read.mockResolvedValue(Buffer.from('contents'))
  })

  it.each([
    ['web', () => download(context(large.id))],
    ['preview', () => download(context(large.id, { preview: '1' }))],
    ['agent', () => agentDownload(context(large.id))],
    ['MCP', () => mcpDownloadAttachment({} as never, {} as never, { id: large.id })],
  ] as const)('rejects oversized %s requests before loading any bytes', async (_, request) => {
    await expect(request()).rejects.toMatchObject({
      status: 413,
      data: { code: 'ATTACHMENT_DOWNLOAD_TOO_LARGE', details: { maxBytes: limit } },
    })
    expect(mocks.attachment).toHaveBeenCalledTimes(1)
    expect(mocks.attachment.mock.calls[0]![0].select.content).toBeUndefined()
    expect(mocks.read).not.toHaveBeenCalled()
  })

  it('allows inline preview at exactly the limit and respects a subsequent change', async () => {
    mocks.attachment.mockResolvedValue(edge)
    const ctx = context(edge.id, { preview: 'true' })
    await download(ctx)
    expect(ctx.set).toHaveBeenCalledWith('x-koi-attachment-preview', 'safe-inline')
    expect(ctx.body).toEqual(Buffer.from('contents'))
    mocks.settings.maxAttachmentDownloadBytes--
    await expect(download(context(edge.id))).rejects.toMatchObject({ status: 413 })
    expect(mocks.read).toHaveBeenCalledTimes(1)
  })

  it('packages only eligible entries and records the configured limit for skipped files', async () => {
    mocks.email.mockResolvedValue({ id: 'email', attachments: [edge, large] })
    await downloadAll(context('email'))
    expect(mocks.email.mock.calls[0]![0].select.attachments.select.content).toBeUndefined()
    expect(mocks.read.mock.calls).toEqual([[edge.id]])
    expect(mocks.audit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      action: 'attachment.download_all.partial',
      metadata: expect.objectContaining({
        packaged: [expect.objectContaining({ id: edge.id })],
        skipped: [expect.objectContaining({ id: large.id, reason: expect.stringContaining('5MB') })],
      }),
    }))
  })

  it('reports the same flags for inline and file storage without fetching BLOBs', async () => {
    mocks.attachments.mockResolvedValue([{ id: edge.id }])
    const records = [
      { ...edge, contentPath: null },
      { ...large, contentPath: null },
      { ...large, id: 'file', contentPath: 'large.pdf' },
      { ...edge, id: 'missing', contentPath: null },
      { ...edge, id: 'blocked', contentPath: 'edge.pdf', scanStatus: 'infected' },
    ]
    const metadata = await loadAttachmentMetadata(records)
    const web = mapEmailRecord({ labelsJson: null, attachments: metadata.records }, metadata).attachments
    const agent = await mapAgentAttachmentList(records)
    const flags = [true, false, false, false, false]
    expect(web).toEqual(flags.map(downloadable => expect.objectContaining({ downloadable })))
    expect(agent.map(item => item.downloadable)).toEqual(flags)
    expect(web[1]).toMatchObject({ downloadUnavailableReason: expect.stringContaining('5MB') })
    expect(mocks.attachments).toHaveBeenCalledWith({
      where: { id: { in: ['edge', 'missing'] }, content: { not: null } },
      select: { id: true },
    })
  })

  it('refreshes the synchronous serializer limit after an admin update', () => {
    const attachment = { ...large, contentPath: 'large.pdf' }
    expect(mapAttachmentRecord(attachment).downloadable).toBe(true)
    mocks.cached.maxAttachmentDownloadBytes = limit
    expect(mapAttachmentRecord(attachment).downloadable).toBe(false)
  })
})

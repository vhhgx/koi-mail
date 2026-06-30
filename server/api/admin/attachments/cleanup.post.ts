import { auditSuccess } from '../../../utils/audit'
import { runAttachmentRetentionCleanup } from '../../../utils/attachment-retention'
import { requireAdmin } from '../../../utils/auth'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await readBody(event).catch(() => ({}))
  const dryRun = body?.dryRun !== false
  const result = await runAttachmentRetentionCleanup({ dryRun })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: dryRun ? 'admin.attachments.cleanup.preview' : 'admin.attachments.cleanup',
    targetType: 'mailAttachment',
    metadata: result,
  })

  return { result }
})

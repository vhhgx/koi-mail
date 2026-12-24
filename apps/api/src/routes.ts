import { registerConnect } from './modules/connect/routes.js'
import Router from '@koa/router'
import { registerAccountsDiagnostics } from './modules/accounts/diagnostics.js'
import { registerAccountsHealth } from './modules/accounts/health.js'
import { registerAccountsManage } from './modules/accounts/manage.js'
import { registerAccountsRoutes } from './modules/accounts/routes.js'
import { registerAdminAudit } from './modules/admin/audit.js'
import { registerAdminGroups } from './modules/admin/groups.js'
import { registerAdminSessions } from './modules/admin/sessions.js'
import { registerAdminSettings } from './modules/admin/settings.js'
import { registerAdminUsers } from './modules/admin/users.js'
import { registerAgentsAdminOperations } from './modules/agents/admin-operations.js'
import { registerAgentsCompose } from './modules/agents/compose.js'
import { registerAgentsCredentials } from './modules/agents/credentials.js'
import { registerAgentsDevice } from './modules/agents/device.js'
import { registerAgentsDownload } from './modules/agents/download.js'
import { registerAgentsForwarding } from './modules/agents/forwarding.js'
import { registerAgentsMailboxes } from './modules/agents/mailboxes.js'
import { registerAgentsManagement } from './modules/agents/management.js'
import { registerAgentsMessages } from './modules/agents/messages.js'
import { registerAgentsOperations } from './modules/agents/operations.js'
import { registerAiAttachment } from './modules/ai/attachment.js'
import { registerAiCompose } from './modules/ai/compose.js'
import { registerAiConfig } from './modules/ai/config.js'
import { registerAiDigest } from './modules/ai/digest.js'
import { registerAiEmail } from './modules/ai/email.js'
import { registerAiExtract } from './modules/ai/extract.js'
import { registerAiModels } from './modules/ai/models.js'
import { registerAiWrite } from './modules/ai/write.js'
import { registerAttachmentsAdmin } from './modules/attachments/admin.js'
import { registerAttachmentsDownload } from './modules/attachments/download.js'
import { registerAttachmentsInvoices } from './modules/attachments/invoices.js'
import { registerAttachmentsList } from './modules/attachments/list.js'
import { registerAttachmentsUpload } from './modules/attachments/upload.js'
import { registerAuthRoutes } from './modules/auth/routes.js'
import { registerComposeDrafts } from './modules/compose/drafts.js'
import { registerComposeFollowUps } from './modules/compose/follow-ups.js'
import { registerComposeRetries } from './modules/compose/retries.js'
import { registerComposeSend } from './modules/compose/send.js'
import { registerComposeSent } from './modules/compose/sent.js'
import { registerContactsAdmin } from './modules/contacts/admin.js'
import { registerContactsHub } from './modules/contacts/hub.js'
import { registerContactsPolicy } from './modules/contacts/policy.js'
import { registerContactsRoutes } from './modules/contacts/routes.js'
import { registerDataTransferRoutes } from './modules/data-transfer/routes.js'
import { registerEmailsBatch } from './modules/emails/batch.js'
import { registerEmailsDetail } from './modules/emails/detail.js'
import { registerEmailsImages } from './modules/emails/images.js'
import { registerEmailsLabels } from './modules/emails/labels.js'
import { registerEmailsList } from './modules/emails/list.js'
import { registerEmailsSnooze } from './modules/emails/snooze.js'
import { registerEmailsTickets } from './modules/emails/tickets.js'
import { registerEmailsUpdate } from './modules/emails/update.js'
import { registerHealthRoutes } from './modules/health/routes.js'
import { registerMcpRoutes } from './modules/mcp/routes.js'
import { registerNotificationsRoutes } from './modules/notifications/routes.js'
import { registerOauthRoutes } from './modules/oauth/routes.js'
import { registerRulesRollup } from './modules/rules/rollup.js'
import { registerRulesRoutes } from './modules/rules/routes.js'
import { registerSyncEvents } from './modules/sync/events.js'
import { registerSyncRoutes } from './modules/sync/routes.js'
import { registerTasksRoutes } from './modules/tasks/routes.js'
import { registerTasksToday } from './modules/tasks/today.js'
import { registerTemplatesRoutes } from './modules/templates/routes.js'

export function createRouter() {
  const router = new Router()

  registerHealthRoutes(router)
  registerAuthRoutes(router)
  registerAgentsDevice(router)
  registerOauthRoutes(router)
  registerAccountsRoutes(router)
  registerSyncEvents(router)
  registerAccountsManage(router)
  registerAccountsDiagnostics(router)
  registerAdminUsers(router)
  registerAdminGroups(router)
  registerAgentsManagement(router)
  registerAgentsAdminOperations(router)
  registerAdminAudit(router)
  registerAdminSessions(router)
  registerAdminSettings(router)
  registerComposeRetries(router)
  registerAttachmentsAdmin(router)
  registerAccountsHealth(router)
  registerContactsAdmin(router)
  registerAgentsOperations(router)
  registerAgentsMailboxes(router)
  registerAgentsMessages(router)
  registerAgentsCompose(router)
  registerAgentsDownload(router)
  registerAgentsCredentials(router)
  registerMcpRoutes(router)
  registerAgentsForwarding(router)
  registerSyncRoutes(router)
  registerComposeSend(router)
  registerComposeSent(router)
  registerComposeDrafts(router)
  registerContactsRoutes(router)
  registerTemplatesRoutes(router)
  registerRulesRoutes(router)
  registerNotificationsRoutes(router)
  registerEmailsImages(router)
  registerAttachmentsUpload(router)
  registerRulesRollup(router)
  registerEmailsSnooze(router)
  registerComposeFollowUps(router)
  registerContactsPolicy(router)
  registerConnect(router)
  registerTasksRoutes(router)
  registerAttachmentsInvoices(router)
  registerTasksToday(router)
  registerContactsHub(router)
  registerAttachmentsList(router)
  registerEmailsLabels(router)
  registerAttachmentsDownload(router)
  registerEmailsList(router)
  registerAiConfig(router)
  registerAiCompose(router)
  registerAiExtract(router)
  registerAiModels(router)
  registerAiWrite(router)
  registerAiEmail(router)
  registerAiDigest(router)
  registerAiAttachment(router)
  registerDataTransferRoutes(router)
  registerEmailsDetail(router)
  registerEmailsBatch(router)
  registerEmailsTickets(router)
  registerEmailsUpdate(router)

  return router
}

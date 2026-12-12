import type Router from '@koa/router'
import { asOptionalRecord } from '../../shared/request.js'
import { createHttpError, getUnknownErrorMessage } from '../../shared/errors.js'
import { exportUserData, importUserData, normalizeRequestedModules } from '../../../../../server/utils/data-transfer.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { requireUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerDataTransferRoutes(router: Router) {
  router.post('/api/data/export', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asOptionalRecord(ctx.request.body)
    const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
    const modules = normalizeRequestedModules(body.modules, user.role === 'admin')
    const includeCredentials = body.includeCredentials === true
    const passphrase = typeof body.passphrase === 'string' ? body.passphrase : ''

    try {
      const backup = await exportUserData({
        user: { id: user.id, email: user.email, role: user.role },
        authorizedAccountIds: authorizedAccountIds ?? [],
        modules,
        includeCredentials,
        passphrase,
      })

      await writeAuditLog(ctx, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'data.export',
        metadata: {
          modules: backup.modules,
          scope: backup.scope,
          hasEncryptedCredentials: backup.hasEncryptedCredentials,
        },
      })

      ctx.body = { backup }
    } catch (error) {
      throw createHttpError(400, getUnknownErrorMessage(error), 'DATA_EXPORT_FAILED')
    }
  })

  router.post('/api/data/import', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asOptionalRecord(ctx.request.body)
    const dryRun = body.dryRun !== false
    const conflictMode = body.conflictMode === 'overwrite' ? 'overwrite' : 'skip'
    const passphrase = typeof body.passphrase === 'string' ? body.passphrase : ''
    const selectedModules = Array.isArray(body.modules)
      ? normalizeRequestedModules(body.modules, user.role === 'admin')
      : undefined

    try {
      const summary = await importUserData({
        user: { id: user.id, email: user.email, role: user.role },
        payload: body.backup,
        dryRun,
        conflictMode,
        passphrase,
        selectedModules,
      })

      if (!dryRun) {
        await writeAuditLog(ctx, {
          actorType: 'user',
          actorId: user.id,
          actorEmail: user.email,
          action: 'data.import',
          metadata: {
            conflictMode,
            modules: summary.modules,
            decryptedCredentialsCount: summary.decryptedCredentialsCount,
            warningsCount: summary.warnings.length,
          },
        })
      }

      ctx.body = { summary }
    } catch (error) {
      throw createHttpError(400, getUnknownErrorMessage(error), 'DATA_IMPORT_FAILED')
    }
  })
}

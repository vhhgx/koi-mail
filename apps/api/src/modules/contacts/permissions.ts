import { createHttpError } from '../../shared/errors.js'
import { type AuthUser } from '../../shared/session.js'

export function assertContactPermission(contact: { scope: string, ownerUserId: string | null }, user: AuthUser) {
  if (contact.scope === 'shared' && user.role !== 'admin') {
    throw createHttpError(403, '需要管理员权限', 'ADMIN_REQUIRED')
  }
  if (contact.scope !== 'shared' && contact.ownerUserId !== user.id) {
    throw createHttpError(403, '没有该联系人的操作权限', 'CONTACT_PERMISSION_REQUIRED')
  }
}

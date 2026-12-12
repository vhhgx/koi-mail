import type { AuthUser } from '../../shared/session.js'

// Only an administrator may read pre-migration instance defaults.
export function aiScope(user: Pick<AuthUser, 'id' | 'role'>) {
  return { userId: user.id, fallbackLegacy: user.role === 'admin' }
}

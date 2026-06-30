import { ensureSeedData } from '../utils/mail'
import { assertMailSecretConsistency } from '../utils/mail-secret-check'
import { refreshSystemSettingsCache } from '../utils/system-settings'

export default defineNitroPlugin(async () => {
  await ensureSeedData()
  await refreshSystemSettingsCache()
  await assertMailSecretConsistency()
})

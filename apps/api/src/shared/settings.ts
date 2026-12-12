import { startMailScheduler } from '../../../../server/utils/mail-scheduler.js'
import {
  getSystemSettings,
  getSystemSettingsDefaults,
  updateSystemSettings,
} from '../../../../server/utils/system-settings.js'
import { asRecord } from './request.js'
import { createHttpError } from './errors.js'

export { getSystemSettingsDefaults as getSystemSettingsDefaultsLocal }

// Preserve the HTTP error contract while sharing validation and cached settings with workers.
async function withSettingsErrors<T>(task: () => Promise<T>) {
  try {
    return await task()
  } catch (error) {
    if (error instanceof Error && 'data' in error) {
      const code = (error.data as { code?: string })?.code
      if (code === 'SYSTEM_SETTING_NUMBER_INVALID' || code === 'SYSTEM_SETTING_RANGE_INVALID') {
        throw createHttpError(400, error.message, 'SYSTEM_SETTING_INVALID')
      }
    }
    throw error
  }
}

export function getSystemSettingsLocal() {
  return withSettingsErrors(getSystemSettings)
}

export async function updateSystemSettingsLocal(input: unknown) {
  const body = asRecord(input)
  const fallback = await getSystemSettingsLocal()
  const settings = await withSettingsErrors(() => updateSystemSettings(body, fallback))
  startMailScheduler()
  return settings
}

import type { SystemSettings } from '../../../../../server/utils/system-settings.js'

export const MAX_DOWNLOAD_ALL_TOTAL_BYTES = 200 * 1024 * 1024

export type AttachmentDownloadSettings = Pick<SystemSettings, 'maxAttachmentDownloadBytes'>

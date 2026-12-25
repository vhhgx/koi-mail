import { deserializeStringArray } from '../../shared/request.js'
import { mapAttachmentRecord } from '../attachments/serializer.js'
import type { AttachmentDownloadSettings } from '../attachments/limits.js'

export function mapEmailRecord<T extends {
  labelsJson: string | null
  attachmentsJson?: string | null
  remoteImagesJson?: string | null
  cidImagesJson?: string | null
}>(email: T, settings?: AttachmentDownloadSettings) {
  const attachmentRecords = 'attachments' in email && Array.isArray(email.attachments)
    ? email.attachments.map((attachment: Record<string, unknown>) => mapAttachmentRecord(attachment, settings))
    : null

  return {
    ...email,
    labels: deserializeStringArray(email.labelsJson),
    attachments: attachmentRecords ?? deserializeStringArray(email.attachmentsJson),
    remoteImages: deserializeStringArray(email.remoteImagesJson),
    cidImages: deserializeStringArray(email.cidImagesJson).map((image) => {
      if (image && typeof image === 'object' && 'dataUrl' in image) {
        const { dataUrl: _dataUrl, ...rest } = image as Record<string, unknown>
        return rest
      }
      return image
    }),
  }
}

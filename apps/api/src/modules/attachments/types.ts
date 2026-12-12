export type AttachmentPreviewMetadata = {
  pdfPageCount: number | null
  previewStatus: 'ready' | 'error' | 'unavailable' | null
  previewError: string | null
}

export type UploadedFile = {
  originalname: string
  mimetype: string
  buffer: Buffer
}

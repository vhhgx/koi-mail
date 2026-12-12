export type AgentIdentity = {
  createdByUserId: string | null
  id: string
  name: string
  status: string
  credentialId: string
  requireWriteConfirmation: boolean
  allowWriteWithoutConfirmation: boolean
}

export type AgentPermissionName = 'canRead' | 'canWrite' | 'canSend' | 'canDelete' | 'canDownloadAttachments'

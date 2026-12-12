export function buildAdminAccess() {
  return {
    role: 'admin' as const,
    isShared: false,
    canRead: true,
    canWrite: true,
    canSend: true,
    canDelete: true,
    canDownloadAttachments: true,
    sources: [{
      type: 'admin' as const,
      label: '管理员默认权限',
      canRead: true,
      canWrite: true,
      canSend: true,
    }],
  }
}

export function buildSharedAccess() {
  return {
    role: 'shared' as const,
    isShared: true,
    canRead: true,
    canWrite: true,
    canSend: true,
    canDelete: true,
    canDownloadAttachments: true,
    sources: [],
  }
}

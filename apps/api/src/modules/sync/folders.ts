export function inferFolderRole(folder: string) {
  const normalized = folder.toLowerCase()
  if (normalized === 'inbox' || normalized.endsWith('/inbox') || normalized.endsWith('\\inbox')) return 'inbox'
  if (['sent', 'sent mail', 'sent messages', 'sent items', '已发送', '已发送邮件', '已寄出'].some((name) => normalized === name || normalized.endsWith(`/${name}`) || normalized.endsWith(`\\${name}`))) return 'sent'
  if (['archive', 'archives'].some((name) => normalized === name || normalized.endsWith(`/${name}`) || normalized.endsWith(`\\${name}`))) return 'archive'
  if (normalized === 'all mail' || normalized.endsWith('/all mail') || normalized.endsWith('\\all mail')) return 'all'
  if (normalized === 'drafts' || normalized.endsWith('/drafts')) return 'drafts'
  if (['trash', 'deleted items', 'deleted messages'].some((name) => normalized === name || normalized.endsWith(`/${name}`) || normalized.endsWith(`\\${name}`))) return 'trash'
  if (['spam', 'junk', 'junk email'].some((name) => normalized === name || normalized.endsWith(`/${name}`) || normalized.endsWith(`\\${name}`))) return 'junk'
  return 'folder'
}

export function toFolderItem({ folder }: { folder: string }) {
  const role = inferFolderRole(folder)
  return {
    path: folder,
    name: folder,
    delimiter: '/',
    flags: [],
    specialUse: role === 'inbox' ? '\\Inbox' : null,
    role,
    source: 'local',
  }
}

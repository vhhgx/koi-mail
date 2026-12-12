export function labelsForMailboxFolder(folder: string) {
  const normalized = folder.trim().toLowerCase()
  if (normalized === 'inbox') return ['INBOX']
  if (normalized === 'sent') return ['SENT']
  if (normalized === 'drafts') return ['DRAFT']
  if (normalized === 'trash' || normalized === 'deleted') return ['TRASH']
  if (normalized === 'archive') return ['ARCHIVE']
  if (normalized === 'spam' || normalized === 'junk') return ['SPAM']
  return [folder]
}

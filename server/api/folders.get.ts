import { prisma } from '../utils/prisma'
import { getAuthorizedAccountIds, requireAccountPermission, requireUser } from '../utils/auth'

type FolderRecord = {
  folder: string
}

function inferFolderRole(folder: string) {
  const normalized = folder.toLowerCase()
  if (normalized === 'inbox' || normalized.endsWith('/inbox') || normalized.endsWith('\\inbox')) return 'inbox'
  if (['sent', 'sent mail', 'sent messages', 'sent items'].some((name) => normalized === name || normalized.endsWith(`/${name}`) || normalized.endsWith(`\\${name}`))) return 'sent'
  if (['archive', 'archives'].some((name) => normalized === name || normalized.endsWith(`/${name}`) || normalized.endsWith(`\\${name}`))) return 'archive'
  if (normalized === 'all mail' || normalized.endsWith('/all mail') || normalized.endsWith('\\all mail')) return 'all'
  if (normalized === 'drafts' || normalized.endsWith('/drafts') || normalized.endsWith('\\drafts')) return 'drafts'
  if (['trash', 'deleted items', 'deleted messages'].some((name) => normalized === name || normalized.endsWith(`/${name}`) || normalized.endsWith(`\\${name}`))) return 'trash'
  if (['spam', 'junk', 'junk email'].some((name) => normalized === name || normalized.endsWith(`/${name}`) || normalized.endsWith(`\\${name}`))) return 'junk'
  return 'folder'
}

function toFolderItem({ folder }: FolderRecord) {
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

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const query = getQuery(event)
  const accountId = typeof query.accountId === 'string' && query.accountId.trim() ? query.accountId.trim() : undefined

  if (accountId) {
    await requireAccountPermission(event, accountId, 'canRead')
  }

  const authorizedAccountIds = accountId
    ? null
    : await getAuthorizedAccountIds(user, 'canRead')

  if (authorizedAccountIds && !authorizedAccountIds.length) {
    return { folders: [] }
  }

  const folders = await prisma.email.findMany({
    where: {
      ...(accountId
        ? { accountId }
        : authorizedAccountIds
          ? { accountId: { in: authorizedAccountIds } }
          : {}),
      isDeleted: false,
    },
    distinct: ['folder'],
    orderBy: { folder: 'asc' },
    select: { folder: true },
  })

  return {
    folders: folders.map(toFolderItem),
  }
})

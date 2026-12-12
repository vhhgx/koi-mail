import { prisma } from '../../../../../server/utils/prisma.js'

const SYSTEM_INTERNAL_LABELS = new Set([
  'inbox', 'archive', 'sent', 'drafts', 'trash', 'spam', 'junk', 'starred', 'agent assigned', 'important',
  '收件箱', '归档', '已发送', '草稿箱', '草稿', '已删除', '垃圾邮件', '垃圾箱', '星标', '重要',
])

export function isUserVisibleLabel(label: string) {
  const trimmed = label.trim()
  if (!trimmed) return false
  const lower = trimmed.toLowerCase()
  if (SYSTEM_INTERNAL_LABELS.has(lower)) return false
  if (lower.startsWith('assigned-source:') || lower.startsWith('folder:')) return false
  return true
}

type StoredUserLabel = { name: string; color?: string }

export async function readUserLabels(userId: string): Promise<StoredUserLabel[]> {
  const row = await prisma.systemSetting.findUnique({ where: { key: `labels.user.${userId}` } })
  if (!row?.value) return []
  try {
    const parsed = JSON.parse(row.value)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is StoredUserLabel => Boolean(item && typeof item.name === 'string' && item.name.trim()))
      .map((item) => ({ name: item.name.trim(), ...(typeof item.color === 'string' && item.color ? { color: item.color } : {}) }))
  } catch {
    return []
  }
}

export async function writeUserLabels(userId: string, labels: StoredUserLabel[]) {
  await prisma.systemSetting.upsert({
    where: { key: `labels.user.${userId}` },
    create: { key: `labels.user.${userId}`, value: JSON.stringify(labels) },
    update: { value: JSON.stringify(labels) },
  })
}

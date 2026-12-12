import { prisma } from '../../../../../server/utils/prisma.js'

export function normalizeThreadTranslateKey(subject: string) {
  return (subject || '')
    .replace(/^((\s*(re|fwd?|回复|转发)\s*[:：]\s*)+)/gi, '')
    .trim()
    .toLowerCase()
    .slice(0, 160)
}

export async function readAutoTranslateThreads(userId: string): Promise<Record<string, string>> {
  const row = await prisma.systemSetting.findUnique({ where: { key: `ai.autotranslate.user.${userId}` } })
  if (!row?.value) return {}
  try {
    const parsed = JSON.parse(row.value)
    return parsed && typeof parsed === 'object' ? parsed as Record<string, string> : {}
  } catch {
    return {}
  }
}

export async function rememberAutoTranslateThread(userId: string, threadKey: string, targetLanguage: string) {
  if (!threadKey) return
  const current = await readAutoTranslateThreads(userId)
  current[threadKey] = targetLanguage
  const entries = Object.entries(current)
  const trimmed = entries.length > 300 ? Object.fromEntries(entries.slice(-300)) : current
  await prisma.systemSetting.upsert({
    where: { key: `ai.autotranslate.user.${userId}` },
    create: { key: `ai.autotranslate.user.${userId}`, value: JSON.stringify(trimmed) },
    update: { value: JSON.stringify(trimmed) },
  })
}

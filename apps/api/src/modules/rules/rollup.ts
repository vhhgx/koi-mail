import type Router from '@koa/router'
import { asRecord } from '../../shared/request.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireUser } from '../../shared/session.js'

export function registerRulesRollup(router: Router) {
  router.get('/api/rollup-rules', async (ctx) => {
    const user = await requireUser(ctx)
    ctx.body = { rules: await readRollupRules(user.id) }
  })

  router.put('/api/rollup-rules', async (ctx) => {
    const user = await requireUser(ctx)
    const body = asRecord(ctx.request.body)
    const rawRules = Array.isArray(body.rules) ? body.rules : []
    const rules: RollupRule[] = rawRules
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => ({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `rule-${Date.now()}-${idx}`,
        name: typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 40) : '未命名聚合组',
        enabled: item.enabled !== false,
        fromContains: typeof item.fromContains === 'string' ? item.fromContains.trim().slice(0, 200) : '',
        subjectContains: typeof item.subjectContains === 'string' ? item.subjectContains.trim().slice(0, 200) : '',
      }))
      .slice(0, 30)

    await prisma.systemSetting.upsert({
      where: { key: `rollup.rules.user.${user.id}` },
      create: { key: `rollup.rules.user.${user.id}`, value: JSON.stringify(rules) },
      update: { value: JSON.stringify(rules) },
    })
    ctx.body = { rules }
  })
}

type RollupRule = {
  id: string
  name: string
  enabled: boolean
  fromContains: string
  subjectContains: string
}

const DEFAULT_ROLLUP_RULES: RollupRule[] = [
  { id: 'github-ci', name: 'GitHub 与代码通知', enabled: true, fromContains: 'github.com', subjectContains: '' },
  { id: 'billing-digest', name: '账单与周报通知', enabled: false, fromContains: '', subjectContains: '账单,周报,digest,newsletter' },
]

async function readRollupRules(userId: string): Promise<RollupRule[]> {
  const row = await prisma.systemSetting.findUnique({ where: { key: `rollup.rules.user.${userId}` } })
  if (!row?.value) return DEFAULT_ROLLUP_RULES
  try {
    const parsed = JSON.parse(row.value)
    return Array.isArray(parsed) ? parsed as RollupRule[] : DEFAULT_ROLLUP_RULES
  } catch {
    return DEFAULT_ROLLUP_RULES
  }
}

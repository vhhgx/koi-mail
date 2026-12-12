import { getAuthorizedAccountIds } from '../../../../server/utils/auth.js'
import { prisma } from '../../../../server/utils/prisma.js'
import { recoverInterruptedDeliveries } from '../../../../server/utils/real-mail.js'
import { runRetrySentBridge } from '../bridges/send.js'
import { getUnknownErrorMessage } from '../shared/errors.js'

export async function sendDueMessages() {
  await recoverInterruptedDeliveries()
  const due = await prisma.sentMessage.findMany({
    where: { status: 'scheduled', scheduledAt: { lte: new Date() } },
    take: 10,
    orderBy: { scheduledAt: 'asc' },
  })
  for (const item of due) {
    try {
      // 排期与发送之间权限可能被撤销，到点必须重验发件权限。
      if (!item.scheduledByUserId) throw new Error('缺少原发件人，定时邮件未发送')
      if (item.scheduledByUserId) {
        const actor = await prisma.user.findUnique({
          where: { id: item.scheduledByUserId },
          select: { id: true, email: true, displayName: true, role: true, status: true },
        })
        const allowed = actor && actor.status === 'active'
          ? (await getAuthorizedAccountIds(actor, 'canSend')).includes(item.accountId)
          : false
        if (!allowed) {
          await prisma.sentMessage.updateMany({
            where: { id: item.id, status: 'scheduled' },
            data: { status: 'failed', error: '发件权限已被撤销或账号已停用，定时邮件未发送' },
          })
          continue
        }
      }
      // 复用已落库的定时记录与附件；sendMail 内部负责状态、尝试记录与失败重试队列，
      // 这里不再另建记录，避免已发送列表出现重复项。
      await runRetrySentBridge(item.id, true)
    } catch (err) {
      // 只在仍为 scheduled 时落 failed，避免覆盖 sendMail 已写入的 error 状态。
      await prisma.sentMessage.updateMany({
        where: { id: item.id, status: 'scheduled' },
        data: { status: 'failed', error: getUnknownErrorMessage(err) },
      }).catch(() => undefined)
    }
  }
}

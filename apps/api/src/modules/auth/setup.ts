import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { prisma } from '../../../../../server/utils/prisma.js'
import { SETUP_COMPLETED_KEY } from '../../../../../server/utils/system-settings.js'
import { createHttpError, isPrismaErrorCode } from '../../shared/errors.js'
import { asRecord } from '../../shared/request.js'
import { isSetupComplete } from '../../shared/session.js'
import { hashPassword } from './password.js'
import { normalizeSetupPayload } from './validation.js'

const completionMarker = { key: SETUP_COMPLETED_KEY, value: 'true' }

export async function backfillSetupCompletion() {
  const admin = await prisma.user.findFirst({ where: { role: 'admin' }, select: { id: true } })
  if (!admin) return

  try {
    await prisma.systemSetting.upsert({
      where: { key: SETUP_COMPLETED_KEY },
      create: completionMarker,
      update: {},
    })
  } catch (error) {
    // 多个实例可以同时启动，另一个实例已补齐同一主键时无需重试。
    if (!isPrismaErrorCode(error, 'P2002')) throw error
  }
}

function digestSetupToken(token: string) {
  return createHash('sha256').update(token).digest()
}

// 临时凭证只保留进程内摘要，避免写入配置或由子进程继承。
let portableTokenDigest: Buffer | undefined

export async function preparePortableSetup() {
  if (process.env.KOI_SETUP_TOKEN?.trim() || await isSetupComplete()) return
  const sshSession = process.env.SSH_TTY || process.env.SSH_CONNECTION || process.env.SSH_CLIENT
  if (!process.stdin.isTTY || !process.stdout.isTTY || sshSession) {
    console.warn('[init] 请在本机交互终端启动便携版，或设置 KOI_SETUP_TOKEN 后重启以初始化管理员。')
    return
  }

  const token = randomBytes(32).toString('base64url')
  process.stdout.write(`[init] 请在本机页面输入临时初始化凭证（重启后失效）：${token}\n`)
  portableTokenDigest = digestSetupToken(token)
}

function verifySetupToken(input: unknown) {
  const configured = process.env.KOI_SETUP_TOKEN
  const expected = configured?.trim() ? digestSetupToken(configured) : portableTokenDigest
  if (!expected) {
    throw createHttpError(503, '服务端未配置初始化凭证', 'SETUP_TOKEN_NOT_CONFIGURED')
  }

  if (typeof input !== 'string' || !timingSafeEqual(digestSetupToken(input), expected)) {
    throw createHttpError(403, '初始化凭证无效', 'SETUP_TOKEN_INVALID')
  }
}

function alreadyComplete() {
  return createHttpError(403, '管理员初始化已完成', 'SETUP_ALREADY_COMPLETE')
}

function isSetupWriteContention(error: unknown) {
  return isPrismaErrorCode(error, 'P1008')
    || isPrismaErrorCode(error, 'P2034')
    || isPrismaErrorCode(error, 'SQLITE_BUSY')
    || (isPrismaErrorCode(error, 'P2028') && error instanceof Error && /timeout|expired/i.test(error.message))
    || (error instanceof Error && /SQLITE_BUSY|database (?:table )?is locked/i.test(error.message))
}

export async function createInitialAdmin(input: unknown) {
  if (await isSetupComplete()) throw alreadyComplete()
  const body = asRecord(input)
  verifySetupToken(body.setupToken)
  const { email, displayName, password } = normalizeSetupPayload(body)
  const passwordHash = await hashPassword(password)

  // Prisma 的模型查询重试不覆盖事务开始和提交。锁竞争时先确认是否已有成功者。
  for (let attempt = 0; ; attempt++) {
    try {
      const user = await claimSetupAndCreateAdmin(email, displayName, passwordHash)
      portableTokenDigest = undefined
      return user
    } catch (error) {
      if (!isSetupWriteContention(error)) throw error
      if (await isSetupComplete()) throw alreadyComplete()
      if (attempt >= 2) throw error
      await delay(25 * 2 ** attempt)
    }
  }
}

function claimSetupAndCreateAdmin(email: string, displayName: string | null, passwordHash: string) {
  return prisma.$transaction(async (tx) => {
    // 以唯一主键插入作为事务的第一条写入。创建用户失败时，标记也会回滚。
    try {
      await tx.systemSetting.create({ data: completionMarker })
    } catch (error) {
      if (isPrismaErrorCode(error, 'P2002')) throw alreadyComplete()
      throw error
    }

    const admin = await tx.user.findFirst({ where: { role: 'admin' }, select: { id: true } })
    if (admin) throw alreadyComplete()

    try {
      return await tx.user.create({
        data: { email, displayName, passwordHash, role: 'admin', status: 'active' },
        select: { id: true, email: true, displayName: true, role: true, status: true },
      })
    } catch (error) {
      if (isPrismaErrorCode(error, 'P2002')) {
        throw createHttpError(409, '用户名已被使用', 'SETUP_USERNAME_CONFLICT')
      }
      throw error
    }
  })
}

import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { join } from 'node:path'

const SQLITE_BUSY_RETRY_COUNT = 4

function createPrismaClient() {
  const client = new PrismaClient({
    datasources: {
      db: {
        url: resolveDatabaseUrl(),
      },
    },
  })

  return client.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          return await withSqliteBusyRetry(() => query(args))
        },
      },
    },
  })
}

type LuminaPrismaClient = ReturnType<typeof createPrismaClient>

const globalForPrisma = globalThis as unknown as {
  prisma?: LuminaPrismaClient
  prismaInitialization?: Promise<void>
}

export const prisma =
  globalForPrisma.prisma ??
  createPrismaClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}

export function initializeDatabase() {
  if (!globalForPrisma.prismaInitialization) {
    globalForPrisma.prismaInitialization = configureSqlite().catch((error) => {
      globalForPrisma.prismaInitialization = undefined
      throw error
    })
  }
  return globalForPrisma.prismaInitialization
}

async function configureSqlite() {
  await withSqliteBusyRetry(async () => {
    await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL')
    await prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000')
    await prisma.$queryRawUnsafe('PRAGMA foreign_keys = ON')
    await prisma.$queryRawUnsafe('PRAGMA synchronous = NORMAL')
  })
}

async function withSqliteBusyRetry<T>(operation: () => Promise<T>) {
  let lastError: unknown
  for (let attempt = 0; attempt <= SQLITE_BUSY_RETRY_COUNT; attempt += 1) {
    try {
      return await operation()
    } catch (error) {
      lastError = error
      if (!isSqliteBusyError(error) || attempt === SQLITE_BUSY_RETRY_COUNT) throw error
      await delay(25 * 2 ** attempt + Math.floor(Math.random() * 20))
    }
  }
  throw lastError
}

function isSqliteBusyError(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const code = 'code' in error && typeof error.code === 'string' ? error.code : ''
  const message = error instanceof Error ? error.message : String(error)
  return code === 'P1008'
    || code === 'P2034'
    || /SQLITE_BUSY|database is locked|database table is locked/i.test(message)
}

function delay(milliseconds: number) {
  return new Promise<void>((resolveDelay) => setTimeout(resolveDelay, milliseconds))
}

function resolveDatabaseUrl() {
  const configuredUrl = process.env.DATABASE_URL

  if (!configuredUrl || configuredUrl === 'file:./dev.db') {
    return `file:${join(process.cwd(), 'prisma/dev.db')}`
  }

  return configuredUrl
}

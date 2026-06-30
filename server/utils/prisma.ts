import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { join } from 'node:path'

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: resolveDatabaseUrl(),
      },
    },
  })

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}

function resolveDatabaseUrl() {
  const configuredUrl = process.env.DATABASE_URL

  if (!configuredUrl || configuredUrl === 'file:./dev.db') {
    return `file:${join(process.cwd(), 'prisma/dev.db')}`
  }

  return configuredUrl
}

import { readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import Router from '@koa/router'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerComposeDrafts } from '../apps/api/src/modules/compose/drafts.js'
import * as scanner from '../apps/api/src/modules/attachments/scanner.js'
import { prisma } from '../server/utils/prisma.js'

vi.mock('../apps/api/src/shared/permissions.js', () => ({ requireAccountPermission: vi.fn() }))
vi.mock('../apps/api/src/modules/attachments/clamav.js', () => ({ getClamAvConfig: () => null }))

const { draftWrite, directory, databaseFile } = await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const directory = mkdtempSync(join(tmpdir(), 'draft-attachments-'))
  return { draftWrite: vi.fn(), directory, databaseFile: join(directory, 'draft.db') }
})
vi.mock('../server/utils/prisma.js', async () => {
  const { PrismaClient } = await import('@prisma/client')
  const db = new PrismaClient({ datasourceUrl: `file:${databaseFile}?connection_limit=1` })
  return {
    prisma: db.$extends({
      query: {
        draftMessage: {
          $allOperations({ operation, args, query }) {
            if (operation === 'create' || operation === 'update') draftWrite(operation)
            return query(args)
          },
        },
        mailAttachment: {
          async create({ args, query }) {
            if (args.data.filename === 'fail.txt') throw new Error('injected attachment write failure')
            return query(args)
          },
        },
      },
    }),
  }
})

const router = new Router()
registerComposeDrafts(router)

async function save(method: 'POST' | 'PATCH', changes: Record<string, unknown>) {
  const handler = router.stack.find(layer => layer.methods.includes(method))!.stack[0]
  const ctx = {
    params: { id: 'original' },
    request: { body: { accountId: 'account', bodyText: 'edited', ...changes } },
  }
  await handler(ctx as never, async () => {})
}

beforeAll(async () => {
  const migrations = fileURLToPath(new URL('../prisma/migrations/', import.meta.url))
  const db = new DatabaseSync(databaseFile)
  try {
    for (const name of readdirSync(migrations).filter(name => /^\d+_/.test(name)).sort()) {
      db.exec(readFileSync(join(migrations, name, 'migration.sql'), 'utf8'))
    }
  } finally {
    db.close()
  }
  await prisma.$executeRaw`INSERT INTO "Account" ("id", "email", "provider", "updatedAt")
    VALUES ('account', 'draft@example.test', 'demo', CURRENT_TIMESTAMP)`
})

afterAll(async () => {
  await prisma.$disconnect()
  rmSync(directory, { recursive: true, force: true })
})

function attachment(id: string, draftMessageId: string | null) {
  return {
    id, draftMessageId, accountId: 'account', source: 'draft', filename: id + '.txt',
    contentType: 'text/plain', size: 1, content: new Uint8Array([42]), scanStatus: 'clean',
  }
}

function inline(filename: string) {
  return { filename, contentType: 'text/plain', contentBase64: 'YQ==' }
}

async function snapshot() {
  return {
    drafts: await prisma.draftMessage.findMany({ orderBy: { id: 'asc' } }),
    attachments: await prisma.mailAttachment.findMany({ orderBy: { id: 'asc' } }),
  }
}

describe.each(['POST', 'PATCH'] as const)('%s draft with attachments', (method) => {
  beforeEach(async () => {
    vi.restoreAllMocks()
    await prisma.mailAttachment.deleteMany()
    await prisma.draftMessage.deleteMany()
    await prisma.mailAttachment.create({ data: attachment('upload', null) })
    if (method === 'PATCH') {
      await prisma.draftMessage.create({
        data: { id: 'original', accountId: 'account', bodyText: 'original text', subject: 'original subject' },
      })
      await prisma.mailAttachment.createMany({ data: [attachment('one', 'original'), attachment('two', 'original')] })
    }
    draftWrite.mockClear()
  })

  it('rejects references belonging to another draft before writing', async () => {
    await prisma.draftMessage.create({ data: { id: 'other', accountId: 'account' } })
    await prisma.mailAttachment.create({ data: attachment('taken', 'other') })
    draftWrite.mockClear()
    const before = await snapshot()
    await expect(save(method, { draftAttachmentIds: ['upload', 'taken'] }))
      .rejects.toMatchObject({ data: { code: 'ATTACHMENT_REFERENCE_INVALID' } })
    expect(draftWrite).not.toHaveBeenCalled()
    expect(await snapshot()).toEqual(before)
  })

  it('rejects a failed scan before writing, even after a clean attachment', async () => {
    const before = await snapshot()
    await expect(save(method, { draftAttachmentIds: ['upload'], attachments: [inline('ok.txt'), inline('blocked.exe')] }))
      .rejects.toMatchObject({ data: { code: 'ATTACHMENT_SECURITY_BLOCKED' } })
    expect(draftWrite).not.toHaveBeenCalled()
    expect(await snapshot()).toEqual(before)
  })

  it('propagates scanner exceptions before writing', async () => {
    const before = await snapshot()
    vi.spyOn(scanner, 'scanAttachmentContentLocal').mockRejectedValueOnce(new Error('scanner unavailable'))
    await expect(save(method, { attachments: [inline('ok.txt')] })).rejects.toThrow('scanner unavailable')
    expect(draftWrite).not.toHaveBeenCalled()
    expect(await snapshot()).toEqual(before)
  })

  it('rolls back if another draft claims the upload during scanning', async () => {
    await prisma.draftMessage.create({ data: { id: 'other', accountId: 'account' } })
    draftWrite.mockClear()
    const expected = await snapshot()
    const scan = scanner.scanAttachmentContentLocal
    vi.spyOn(scanner, 'scanAttachmentContentLocal').mockImplementationOnce(async (...args) => {
      await prisma.mailAttachment.update({ where: { id: 'upload' }, data: { draftMessageId: 'other' } })
      return scan(...args)
    })
    await expect(save(method, { draftAttachmentIds: ['upload'], attachments: [inline('ok.txt')] }))
      .rejects.toMatchObject({ data: { code: 'ATTACHMENT_REFERENCE_INVALID' } })
    expect(draftWrite).toHaveBeenCalledTimes(1)
    expected.attachments.find(row => row.id === 'upload')!.draftMessageId = 'other'
    expect(await snapshot()).toEqual(expected)
  })

  it('rolls back the draft, upload link, deletions and first insert if the second insert fails', async () => {
    const before = await snapshot()
    await expect(save(method, { draftAttachmentIds: ['upload'], attachments: [inline('ok.txt'), inline('fail.txt')] }))
      .rejects.toThrow('injected attachment write failure')
    expect(draftWrite).toHaveBeenCalledTimes(1)
    expect(await snapshot()).toEqual(before)
  })

  it('commits uploaded, retained and inline attachments with the body', async () => {
    const ids = method === 'PATCH' ? ['one', 'upload'] : ['upload']
    await save(method, { draftAttachmentIds: ids, attachments: [inline('new.txt')] })
    const { drafts, attachments } = await snapshot()
    expect(drafts).toHaveLength(1)
    expect(drafts[0].bodyText).toBe('edited')
    expect(attachments.map(row => row.filename).sort()).toEqual([...ids.map(id => id + '.txt'), 'new.txt'].sort())
    expect(attachments.every(row => row.draftMessageId === drafts[0].id)).toBe(true)
  })

  if (method === 'PATCH') {
    it('preserves omitted attachments and clears an explicit empty list', async () => {
      const before = await snapshot()
      await save(method, {})
      expect((await snapshot()).attachments).toEqual(before.attachments)
      await save(method, { draftAttachmentIds: [] })
      expect((await snapshot()).attachments.map(row => row.id)).toEqual(['upload'])
    })
  }
})

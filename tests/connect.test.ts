import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { once } from 'node:events'
import { expect, it, vi } from 'vitest'

vi.mock('../server/utils/ai-service.js', async importOriginal => ({
  ...await importOriginal<typeof import('../server/utils/ai-service.js')>(),
  runAiChat: async () => JSON.stringify({
    summary: '请跟进', actionItems: [
      { title: '确认需求', dueAt: '2027-01-03T01:00:00.000Z', priority: 'high' },
      ' 确认需求 ', '发送报价', 123, null,
    ], keyInfo: ['private'],
  }),
}))

it('isolates Connect identities, captures summaries only with consent and pages task revisions', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'koi-connect-'))
  vi.stubEnv('DATABASE_URL', 'file:' + join(dir, 'test.db'))
  execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
    env: process.env, stdio: 'pipe',
  })
  const { prisma } = await import('../server/utils/prisma.js')
  const { createApp } = await import('../apps/api/src/app.js')
  const server = createApp().listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('No address')
    const base = 'http://127.0.0.1:' + address.port
    async function login() {
      const token = randomUUID()
      const user = await prisma.user.create({ data: {
        email: randomUUID() + '@example.org', passwordHash: '-',
        sessions: { create: {
          tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 60000),
        } },
      } })
      const call = async (path: string, method = 'POST', data = {}) => {
        const res = await fetch(base + path, {
          method, headers: { cookie: 'koi_session=' + token, 'X-Koi-Action': 'true', 'content-type': 'application/json' },
          body: method === 'GET' ? undefined : JSON.stringify(data),
        })
        return { status: res.status, body: await res.json() }
      }
      return { user, call }
    }
    const { user, call } = await login()
    const other = await login()
    const account = await prisma.account.create({ data: {
      email: user.email, ownerUserId: user.id, authType: 'password', provider: 'imap',
    } })
    const email = await prisma.email.create({ data: {
      accountId: account.id, messageId: 'sample', uid: 1, fromAddress: 'sender@example.org',
      subject: 'offer', bodyText: 'private', to: user.email, date: new Date(),
    } })
    const summarize = () => call('/api/ai/email/' + email.id + '/summarize')
    expect((await summarize()).body.result.capturedCount).toBe(0)
    const key = (await call('/api/connect/keys', 'POST', { label: 'browser', autoCapture: true })).body
    expect(key.token).toMatch(/^koi_connect_/)
    const query = (path: string, token = key.token) => fetch(base + path, { headers: { Authorization: 'Bearer ' + token } })
    const me = '/api/connect/v1/me'
    const changes = '/api/connect/v1/changes?cursor='
    expect((await query(me, 'wrong')).status).toBe(401)
    expect((await query('/api/tasks-events')).status).toBe(401)
    expect((await query(changes + '-1')).status).toBe(400)
    const info = await (await fetch(base + '/.well-known/orbit.json')).json()
    expect(await (await query(me)).json()).toMatchObject({ instanceId: info.instanceId, user: { id: user.id }, permissions: ['todos:read'] })
    const listed = (await call('/api/connect/keys', 'GET')).body.keys[0]
    expect(listed.tokenHash).toBeUndefined()
    expect(listed.token).toBeUndefined()
    expect((await other.call('/api/connect/keys/' + key.key.id, 'DELETE')).status).toBe(404)
    await other.call('/api/tasks', 'POST', { title: 'private' })
    expect((await summarize()).body.result.capturedCount).toBe(2)
    expect((await summarize()).body.result.capturedCount).toBe(0)
    const page = await (await query(changes + '0')).json()
    expect(page.changes).toHaveLength(2)
    expect(page.changes[0].data).toMatchObject({
      title: '确认需求', dueAt: '2027-01-03T01:00:00.000Z', priority: 'high', sourceUrl: '/?emailId=' + email.id,
    })
    expect(JSON.stringify(page)).not.toContain('private')
    expect((await (await query(changes + page.cursor)).json()).changes).toEqual([])
    const task = '/api/tasks/' + page.changes[0].data.id
    await call(task, 'PATCH', { status: 'done' })
    const next = await (await query(changes + page.cursor)).json()
    expect(next.changes.map((row: { type: string }) => row.type)).toEqual(['todo.completed'])
    await call(task, 'DELETE')
    const last = await (await query(changes + next.cursor)).json()
    expect(last.changes[0].type).toBe('todo.deleted')
    const issue = async (opts: object) => (await call('/api/connect/keys', 'POST', { label: 'write', ...opts })).body
    const status = await issue({ allowStatus: true })
    const edit = await issue({ allowEdit: true })
    const remove = await issue({ allowDelete: true })
    const target = page.changes[1]
    const patch = async (credential: string, changes: object, revision = target.id, id = target.data.id, userId = user.id) => {
      const res = await fetch(base + '/api/connect/v1/tasks/' + id, {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, instanceId: info.instanceId, revision, changes }),
      })
      return { status: res.status, body: await res.json() }
    }
    expect((await patch(key.token, { completed: true })).status).toBe(403)
    expect((await patch(status.token, { title: 'bad', completed: true })).status).toBe(403)
    expect((await patch(edit.token, { completed: true })).status).toBe(403)
    expect((await patch(edit.token, { notes: 'bad' })).status).toBe(400)
    expect((await patch(edit.token, { dueAt: 'broken' })).status).toBe(400)
    expect((await patch(status.token, { deleted: true })).status).toBe(403)
    const foreign = (await other.call('/api/tasks', 'POST', { title: 'private' })).body.task
    expect((await patch(status.token, { completed: true }, target.id, foreign.id)).status).toBe(404)
    expect((await patch(status.token, { completed: true }, target.id, foreign.id, other.user.id)).status).toBe(403)
    const done = await patch(status.token, { completed: true })
    expect(done.status).toBe(200)
    expect((await patch(status.token, { completed: true })).body.revision).toBe(done.body.revision)
    expect((await patch(status.token, { completed: false })).status).toBe(409)
    expect((await patch(remove.token, { deleted: true })).status).toBe(409)
    const reopened = await patch(status.token, { completed: false }, done.body.revision)
    expect(reopened.status).toBe(200)
    const updated = await patch(edit.token, { title: '已编辑', priority: 'high', dueAt: null }, reopened.body.revision)
    expect(updated.status).toBe(200)
    expect(await prisma.mailTask.findUnique({ where: { id: target.data.id } })).toMatchObject({
      title: '已编辑', status: 'pending', dueAt: null, priority: 'high',
    })
    const removed = await patch(remove.token, { deleted: true }, updated.body.revision)
    expect(removed.status).toBe(200)
    expect((await patch(remove.token, { deleted: true }, updated.body.revision)).body.revision).toBe(removed.body.revision)
    expect((await (await query(changes + updated.body.revision)).json()).changes[0].type).toBe('todo.deleted')
    await call('/api/connect/keys/' + status.key.id, 'DELETE')
    expect((await patch(status.token, { completed: true })).status).toBe(401)
    await prisma.connectChange.createMany({ data: Array.from({ length: 101 }, (_, i) => ({
      userId: user.id, taskId: 'deleted-' + i,
    })) })
    const chunk = await (await query(changes + removed.body.revision)).json()
    expect(chunk.hasMore).toBe(true)
    expect(chunk.changes).toHaveLength(100)
    expect((await (await query(changes + chunk.cursor)).json()).changes).toHaveLength(1)
    await call('/api/connect/keys/' + key.key.id, 'DELETE')
    expect((await query(me)).status).toBe(401)
    expect((await summarize()).body.result.capturedCount).toBe(0)
  } finally {
    server.close()
    await prisma.$disconnect()
    vi.unstubAllEnvs()
    rmSync(dir, { recursive: true, force: true })
  }
}, 30000)

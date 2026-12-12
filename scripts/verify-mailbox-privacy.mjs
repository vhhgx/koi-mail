import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { PrismaClient } from '@prisma/client'

// Called only by verify-sync-policy-runtime with its disposable database.
export async function verifyMailboxPrivacy(baseUrl, admin, requestJson, instanceId) {
  const db = new PrismaClient()
  const password = randomBytes(18).toString('hex') + 'Z7!'
  async function call(headers, path, method = 'GET', data, status = 200) {
    const result = await requestJson(baseUrl + '/api/' + path, {
      method,
      headers,
      body: data && JSON.stringify(data),
    })
    assert.equal(result.response.status, status, method + ' ' + path + ' ' + (result.body.error?.message || ''))
    return result.body
  }
  async function user(email, permissions = []) {
    const credentials = { email, password }
    const { user } = await call(admin, 'admin/users', 'POST', { ...credentials, permissions })
    const login = await requestJson(baseUrl + '/api/auth/login', {
      method: 'POST',
      headers: { 'x-koi-action': 'true' },
      body: JSON.stringify(credentials),
    })
    assert.equal(login.response.status, 200)
    return { id: user.id, cookie: login.response.headers.get('set-cookie').split(';')[0], 'x-koi-action': 'true' }
  }
  try {
    const owner = await user('owner@example.com', [{ accountId: instanceId, canWrite: true, canSend: true }])
    const other = await user('other@example.com')
    const data = {
      email: 'private@example.com',
      provider: 'custom',
      password,
      host: 'imap.example.com',
      smtpHost: 'smtp.example.com',
      port: 993,
      smtpPort: 465,
      idleEnabled: false,
      syncEnabled: false,
    }
    const { account } = await call(owner, 'accounts', 'POST', data)
    const id = account.id
    const path = 'accounts/' + id
    assert.equal(account.adminVisible, false)
    const instances = (await call(owner, 'accounts')).accounts
    assert.equal(instances.find((x) => x.id === instanceId).adminVisible, undefined)
    await call(owner, 'accounts/' + instanceId, 'PATCH', { adminVisible: true }, 403)
    await call(other, path, 'PATCH', { adminVisible: true }, 403)
    await call(admin, 'accounts', 'POST', data, 409)
    const email = await db.email.create({
      data: {
        accountId: id,
        subject: 'private-subject',
        bodyText: 'private-text',
        uid: 1,
        folder: 'INBOX',
        messageId: '<mail@example.com>',
        fromAddress: 'from@example.com',
        to: data.email,
        date: new Date(),
      },
    })
    const detail = 'emails/' + email.id
    async function checkLists(headers, expected) {
      const { emails } = await call(headers, 'emails?view=all&subject=private-subject')
      const { senders } = await call(headers, 'emails/senders?view=all&subject=private-subject')
      assert.equal(emails.some(item => item.id === email.id), expected, 'private mail in message list')
      assert.equal(senders.some(item => item.latestEmailId === email.id), expected, 'private mail in sender list')
    }
    await checkLists(owner, true)
    await checkLists(admin, false)
    await checkLists(other, false)

    const { signature } = await call(owner, 'signatures', 'POST', {
      name: 'Personal', accountId: id, contentText: 'Owner', contentHtml: '<b>Owner</b>',
    })
    const { template } = await call(owner, 'templates', 'POST', {
      name: 'Personal', bodyText: 'Hello', bodyHtml: '<p>Hello</p>',
    })
    assert.equal(signature.contentHtml, '<b>Owner</b>')
    assert.equal(template.bodyHtml, '<p>Hello</p>')
    assert.equal((await call(owner, 'signatures')).signatures[0].contentHtml, signature.contentHtml)
    assert.equal((await call(owner, 'templates')).templates[0].bodyHtml, template.bodyHtml)

    const totalAttachments = async () => (await call(admin, 'admin/attachments/summary')).summary.total
    const initialTotal = await totalAttachments()
    const attachment = await db.mailAttachment.create({
      data: {
        emailId: email.id,
        accountId: id,
        filename: 'personal.txt',
        contentType: 'text/plain',
        size: 4,
        content: Buffer.from('test'),
        scanStatus: 'clean',
      },
    })
    assert.equal(await totalAttachments(), initialTotal)
    await call(admin, 'attachments/' + attachment.id, 'GET', null, 403)
    const grant = { name: 'personal-agent', permissions: [{ accountId: id, canRead: true, canSend: true }] }
    const { agent, apiKey } = await call(owner, 'admin/agents', 'POST', grant)
    assert.equal(agent.permissions[0].account.email, data.email)
    assert.equal(
      (await call(admin, 'admin/agents')).agents.some((a) => a.id === agent.id),
      false,
    )
    await call(admin, 'admin/agents/' + agent.id + '/credentials', 'POST', {}, 403)
    const agentHeaders = { authorization: 'Bearer ' + apiKey }
    assert.equal((await call(agentHeaders, 'agent/me')).permissions[0].accountId, id)
    for (const resource of [
      'accounts',
      'emails',
      'admin/users',
      'admin/authorizations',
      'admin/account-health',
      'admin/audit',
    ]) {
      const text = JSON.stringify(await call(admin, resource))
      assert(!text.includes(data.email) && !text.includes(email.subject), 'private data in ' + resource)
    }
    await call(admin, detail, 'GET', null, 403)
    await call(other, detail, 'GET', null, 403)
    await call(owner, path, 'PATCH', { adminVisible: true })
    const visible = (await call(admin, 'accounts')).accounts.find((item) => item.id === id)
    assert(visible && !visible.access.canSend && !visible.access.canWrite)
    await call(admin, detail)
    await checkLists(admin, true)
    await checkLists(other, false)
    assert(!(await call(admin, 'signatures')).signatures.some(item => item.id === signature.id))
    assert(!(await call(admin, 'templates')).templates.some(item => item.id === template.id))
    assert.equal(await totalAttachments(), initialTotal + 1)
    await call(admin, detail, 'PATCH', { isRead: true }, 403)
    await call(admin, 'admin/agents', 'POST', grant, 403)
    await call(admin, 'admin/agents/' + agent.id + '/credentials', 'POST', {}, 403)
    const sharedBackup = await call(admin, 'data/export', 'POST', { modules: ['accounts'] })
    assert(!JSON.stringify(sharedBackup).includes(data.email))
    await call(admin, path, 'PATCH', { adminVisible: false }, 403)
    await call(admin, path, 'DELETE', null, 403)
    await call(other, detail, 'GET', null, 403)
    await call(owner, path, 'PATCH', { adminVisible: false })
    assert.equal(await totalAttachments(), initialTotal)
    await call(admin, 'attachments/' + attachment.id, 'GET', null, 403)
    await call(admin, detail, 'GET', null, 403)

    await checkLists(admin, false)
    await checkLists(owner, true)

    const config = {
      enabled: true,
      baseUrl: 'https://example.com/private-path',
      model: 'user-model',
      apiKey: password,
      personalContext: 'private-bio',
    }
    await call(owner, 'admin/ai/config', 'PUT', config)
    assert.equal((await call(owner, 'ai/config')).config.hasApiKey, true)
    assert.equal((await call(other, 'ai/config')).config.hasApiKey, false)
    assert.deepEqual((await call(admin, 'ai/config')).shared, [])
    await call(owner, 'admin/ai/config', 'PUT', { adminVisible: true })
    const shared = await call(admin, 'ai/config')
    assert.deepEqual(shared.shared, [
      { email: 'owner@example.com', model: config.model, enabled: true, origin: 'https://example.com' },
    ])
    assert.equal((await call(other, 'ai/config')).shared, undefined)
    await call(owner, 'admin/ai/config', 'PUT', { adminVisible: false })
    assert.deepEqual((await call(admin, 'ai/config')).shared, [])
    const backup = JSON.stringify(await call(admin, 'data/export', 'POST', { modules: ['accounts', 'systemSettings'] }))
    for (const hidden of [data.email, 'ai.user.', 'private-bio', 'user-model']) assert(!backup.includes(hidden))

    await call(owner, 'admin/ai/config', 'PUT', { baseUrl: 'https://example.org/v1' })
    assert.equal((await call(owner, 'ai/config')).config.hasApiKey, false)
    await call(owner, 'admin/ai/config', 'PUT', { apiKey: password })
    await call(owner, 'admin/ai/config', 'PUT', { clearApiKey: true })
    assert.equal((await call(owner, 'ai/config')).config.hasApiKey, false)

    const send = { accountId: id, to: 'test@example.com', subject: 'test', bodyText: 'test' }
    await call(owner, 'send', 'POST', { ...send, scheduledAt: new Date(0).toISOString() }, 400)
    const scheduled = await call(owner, 'send', 'POST', {
      ...send,
      scheduledAt: new Date(Date.now() + 86400000).toISOString(),
    })
    assert.equal(scheduled.sentMessage.status, 'scheduled')
    await call(admin, 'admin/system-settings', 'PATCH', { allowUserSend: false })
    await call(owner, 'send', 'POST', { ...send, scheduledAt: new Date(Date.now() + 86400000).toISOString() }, 403)
    await call(owner, 'drafts', 'POST', send, 403)
    await call(admin, 'admin/users/' + owner.id, 'DELETE')
    assert.equal((await db.agentApp.findUniqueOrThrow({ where: { id: agent.id } })).status, 'disabled')
    assert.equal(await db.systemSetting.count({ where: { key: { startsWith: 'ai.user.' + owner.id + '.' } } }), 0)
    assert.equal((await db.sentMessage.findUniqueOrThrow({ where: { id: scheduled.sentMessage.id } })).status, 'failed')
    assert.equal(
      (await call(admin, 'accounts')).accounts.some((a) => a.id === id),
      false,
    )
  } finally {
    await db.$disconnect()
  }
}

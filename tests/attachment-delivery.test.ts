import { once } from 'node:events'
import { createServer } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { attachmentRecordsToOutgoing, prepareSentAttachmentRecords } from '../server/utils/attachments.js'

const content = Buffer.from('sample')
const attachment = {
  filename: 'sample.txt', contentType: 'text/plain', content,
  size: content.length, contentBase64: content.toString('base64'),
}

afterEach(() => vi.unstubAllEnvs())

describe('outgoing attachment checks before delivery', () => {
  it('allows a clean inline attachment but rejects the whole batch if any item is blocked', async () => {
    vi.stubEnv('KOI_ATTACHMENT_SCANNER', 'local')
    const records = await prepareSentAttachmentRecords('test-only', [attachment])
    expect(records).toMatchObject([{ scanStatus: 'clean', filename: 'sample.txt' }])
    const rejected = { ...attachment, filename: 'blocked.exe' }
    await expect(prepareSentAttachmentRecords('test-only', [attachment, rejected]))
      .rejects.toMatchObject({ data: { code: 'ATTACHMENT_SECURITY_BLOCKED' } })
  })

  it('does not reuse a blocked or unscanned upload on retry', () => {
    for (const scanStatus of ['infected', 'skipped']) {
      expect(() => attachmentRecordsToOutgoing([{
        ...attachment, scanStatus, scanVerdict: null, scanDetail: null,
      }])).toThrow(/未通过安全扫描/)
    }
  })

  it.each([
    ['stream: MockSignature FOUND', 'true', 'ATTACHMENT_SECURITY_BLOCKED'],
    ['scanner unavailable', 'true', 'ATTACHMENT_SECURITY_BLOCKED'],
    ['scanner unavailable', 'false', 'ATTACHMENT_SCAN_INCOMPLETE'],
  ])('checks the final scan result (%s, fail closed %s)', async (response, failClosed, code) => {
    const server = createServer(socket => socket.once('data', () => socket.end(response)))
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('No scanner port')
      vi.stubEnv('KOI_ATTACHMENT_SCANNER', 'clamav')
      vi.stubEnv('KOI_CLAMAV_HOST', '127.0.0.1')
      vi.stubEnv('KOI_CLAMAV_PORT', String(address.port))
      vi.stubEnv('KOI_CLAMAV_FAIL_CLOSED', failClosed)
      vi.stubEnv('KOI_CLAMAV_TIMEOUT_MS', '1000')
      await expect(prepareSentAttachmentRecords('test-only', [attachment]))
        .rejects.toMatchObject({ data: { code } })
    } finally {
      const closed = once(server, 'close')
      server.close()
      await closed
    }
  })
})

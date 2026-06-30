import { sendMail } from '../server/utils/real-mail'

const chunks: Buffer[] = []

for await (const chunk of process.stdin) {
  chunks.push(Buffer.from(chunk))
}

try {
  const payload = normalizePayload(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
  console.log(JSON.stringify(await sendMail(payload)))
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}

function normalizePayload(payload: any) {
  if (!payload || typeof payload !== 'object') return payload
  if (Array.isArray(payload.attachments)) {
    payload.attachments = payload.attachments.map((attachment: any) => ({
      ...attachment,
      content: typeof attachment?.contentBase64 === 'string'
        ? Buffer.from(attachment.contentBase64, 'base64')
        : Buffer.isBuffer(attachment?.content)
          ? attachment.content
          : Buffer.from([]),
    }))
  }
  return payload
}

import { sendMail } from '../server/utils/real-mail'

const chunks: Buffer[] = []

for await (const chunk of process.stdin) {
  chunks.push(Buffer.from(chunk))
}

try {
  const payload = normalizePayload(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
  console.log(JSON.stringify(await sendMail(payload)))
} catch (error) {
  const record = error && typeof error === 'object' ? error as {
    status?: unknown
    statusCode?: unknown
    data?: { code?: unknown; details?: unknown }
  } : null
  console.error(JSON.stringify({
    luminaBridgeError: true,
    status: typeof record?.status === 'number' ? record.status : typeof record?.statusCode === 'number' ? record.statusCode : 500,
    code: typeof record?.data?.code === 'string' ? record.data.code : 'BRIDGE_FAILED',
    message: error instanceof Error ? error.message : '发信失败',
    details: record?.data?.details,
  }))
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

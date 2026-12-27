import { retrySentMessage } from '../server/utils/real-mail'
import { ApiRouteError } from '../server/utils/route-errors'

const chunks: Buffer[] = []

for await (const chunk of process.stdin) {
  chunks.push(Buffer.from(chunk))
}

try {
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  if (!payload || typeof payload.id !== 'string' || !payload.id.trim()) {
    console.error('Sent message id is required')
    process.exit(2)
  }

  console.log(JSON.stringify(await retrySentMessage(payload.id.trim(), { scheduled: payload.scheduled === true })))
} catch (error) {
  if (error instanceof ApiRouteError) {
    console.error(JSON.stringify({ koiBridgeError: true, status: error.status, ...error.data }))
  } else {
    console.error(error instanceof Error ? error.message : error)
  }
  process.exit(1)
}

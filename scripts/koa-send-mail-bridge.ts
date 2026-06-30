import { sendMail } from '../server/utils/real-mail'

const chunks: Buffer[] = []

for await (const chunk of process.stdin) {
  chunks.push(Buffer.from(chunk))
}

try {
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  console.log(JSON.stringify(await sendMail(payload)))
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}

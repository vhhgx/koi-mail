import { refreshSystemSettingsCache } from '../server/utils/system-settings'
import { runDueRetryJobs, runRetryJob } from '../server/utils/retry-runner'

const chunks: Buffer[] = []

process.stdin.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
process.stdin.on('end', async () => {
  try {
    await refreshSystemSettingsCache()
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {
      operation?: string
      payload?: {
        id?: string
        limit?: number
        actorId?: string
        actorEmail?: string
      }
    }
    const operation = input.operation
    const payload = input.payload ?? {}

    if (operation === 'run-one') {
      if (!payload.id) {
        console.error('Retry job id is required')
        process.exit(2)
      }
      const result = await runRetryJob(payload.id, {
        actorType: 'user',
        actorId: payload.actorId ?? null,
        actorEmail: payload.actorEmail ?? null,
      })
      console.log(JSON.stringify({ ok: true, ...result }))
      return
    }

    if (operation === 'run-due') {
      const results = await runDueRetryJobs(payload.limit ?? 10)
      console.log(JSON.stringify({ results }))
      return
    }

    console.error(`Unsupported operation: ${operation}`)
    process.exit(2)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
})

/**
 * Run from the project root with the API's DATABASE_URL. Back up SQLite before applying.
 *   npx tsx scripts/sanitize-agent-audit.ts
 *   npx tsx scripts/sanitize-agent-audit.ts --apply
 * Repeat the dry run after applying or restart after interruption. With no new legacy
 * writes, verification should show changed = 0 and equal before/after byte counts.
 *
 * On a test copy, include a historical confirmSend with payload.to, text and a
 * base64/Buffer attachment, malformed JSON and an unrelated log. Verify only the
 * targeted metadata and error summaries change, with recipient and attachment totals retained, malformed
 * metadata replaced by {}, and the AgentOperation payload still available for retry.
 */
import { AGENT_AUDIT_ACTIONS, sanitizeAgentAuditError, sanitizeAgentAuditMetadata } from '../apps/api/src/shared/agent-audit-metadata.js'
import { prisma } from '../server/utils/prisma.js'

// A single old row can include both base64 and a serialized Buffer for each attachment.
const batchSize = 5

function parseMetadata(json: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(json)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
  } catch {
    // Never log parse errors: their messages can quote the original mail.
  }
  return null
}

async function sanitizeHistory(apply: boolean) {
  const stats = { mode: apply ? 'apply' : 'dry-run', scanned: 0, changed: 0, sanitizedErrors: 0, invalid: 0, beforeBytes: 0, afterBytes: 0 }
  let lastId: string | undefined

  while (true) {
    const rows = await prisma.auditLog.findMany({
      where: {
        action: { in: AGENT_AUDIT_ACTIONS },
        ...(lastId === undefined ? {} : { id: { gt: lastId } }),
      },
      orderBy: { id: 'asc' },
      take: batchSize,
      select: { id: true, action: true, metadataJson: true, errorSummary: true },
    })
    if (!rows.length) break

    const changes: { row: (typeof rows)[number], clean: string, errorSummary: string | null }[] = []
    for (const row of rows) {
      const metadata = parseMetadata(row.metadataJson)
      const clean = JSON.stringify(sanitizeAgentAuditMetadata(row.action, metadata) ?? {})
      stats.scanned++
      if (metadata === null) stats.invalid++
      stats.beforeBytes += Buffer.byteLength(row.metadataJson, 'utf8')
      stats.afterBytes += Buffer.byteLength(clean, 'utf8')
      const errorSummary = sanitizeAgentAuditError(row.action, row.errorSummary)
      if (errorSummary !== row.errorSummary) stats.sanitizedErrors++
      if (clean !== row.metadataJson || errorSummary !== row.errorSummary) changes.push({ row, clean, errorSummary })
    }

    if (apply && changes.length) {
      await prisma.$transaction(async tx => {
        for (const { row, clean, errorSummary } of changes) {
          // Roll back this batch if a row changed since it was read.
          await tx.auditLog.update({
            where: { id: row.id, action: row.action, metadataJson: row.metadataJson, errorSummary: row.errorSummary },
            data: { metadataJson: clean, errorSummary },
            select: { id: true },
          })
        }
      })
    }
    stats.changed += changes.length
    lastId = rows[rows.length - 1]!.id
  }
  return stats
}

async function main() {
  const args = process.argv.slice(2)
  if (args.length > 1 || (args.length === 1 && args[0] !== '--apply' && args[0] !== '--dry-run')) {
    console.error('Usage: npx tsx scripts/sanitize-agent-audit.ts [--dry-run | --apply]')
    process.exitCode = 1
    return
  }

  try {
    console.log(JSON.stringify(await sanitizeHistory(args[0] === '--apply')))
  } finally {
    await prisma.$disconnect()
  }
}

main().catch(() => {
  // Prisma exceptions can contain query arguments, including the previous metadata.
  console.error('Audit cleanup failed. Check the database connection and retry. Completed batches are safe to rescan.')
  process.exitCode = 1
})

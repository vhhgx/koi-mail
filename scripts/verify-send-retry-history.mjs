import { readFileSync } from 'node:fs'

function assertIncludes(source, needle, label) {
  if (!source.includes(needle)) {
    throw new Error(`Missing ${label}: ${needle}`)
  }
}

const schema = readFileSync('prisma/schema.prisma', 'utf8')
const sentUtils = readFileSync('server/utils/sent-messages.ts', 'utf8')
const realMail = readFileSync('server/utils/real-mail.ts', 'utf8')
const retryApi = readFileSync('server/api/sent/[id]/retry.post.ts', 'utf8')
const koa = readFileSync('apps/api/src/index.ts', 'utf8')
const types = readFileSync('apps/web/src/types/mail.ts', 'utf8')
const list = readFileSync('apps/web/src/components/compose/SentList.vue', 'utf8')
const pkg = readFileSync('package.json', 'utf8')

assertIncludes(pkg, '"verify:send-retry-history": "node scripts/verify-send-retry-history.mjs"', 'send retry history script')
assertIncludes(schema, 'model SentMessageAttempt', 'sent attempt model')
assertIncludes(schema, 'attempts    SentMessageAttempt[]', 'sent message attempts relation')
assertIncludes(schema, 'retryJobId    String?', 'attempt retry job id')

assertIncludes(sentUtils, 'export async function createSentMessageAttempt', 'attempt writer')
assertIncludes(sentUtils, 'export async function serializeSentMessage', 'sent message serializer')
assertIncludes(sentUtils, 'retryJob: job ? serializeRetryJob(job) : null', 'retry job summary')
assertIncludes(sentUtils, 'attempts: message.attempts.map(serializeAttempt)', 'attempt history summary')

assertIncludes(realMail, 'createSentMessageAttempt({', 'real mail writes attempts')
assertIncludes(realMail, "mode: options.sentMessageId ? 'retry-send' : 'initial-send'", 'initial and retry send modes')
assertIncludes(realMail, "mode: 'retry-append'", 'append retry mode')
assertIncludes(realMail, 'retryJobId: retryJob?.id ?? null', 'attempt links retry job')
assertIncludes(realMail, 'function markSentRetryJobSuccess', 'retry job success marker')
assertIncludes(realMail, "markSentRetryJobSuccess(sentMessageId, 'mail.send')", 'manual send retry marks mail send job success')
assertIncludes(realMail, "markSentRetryJobSuccess(sentMessageId, 'mail.appendSent')", 'append retry marks append job success')

assertIncludes(retryApi, 'return {\n      message: await serializeSentMessage(updatedMessage),\n      result,\n    }', 'module retry response shape')
assertIncludes(koa, 'message: await serializeSentMessage(updatedMessage)', 'koa retry response shape')

assertIncludes(types, 'retryJob?: {', 'web retry job type')
assertIncludes(types, 'attempts?: Array<{', 'web attempts type')
assertIncludes(list, '最近记录', 'sent list attempt history UI')
assertIncludes(list, '自动重试', 'sent list retry job UI')
assertIncludes(list, '重试保存副本', 'sent-local append retry copy')

console.log('send retry history verification ok')

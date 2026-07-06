import { readFileSync } from 'node:fs'

function assertIncludes(source, needle, label) {
  if (!source.includes(needle)) {
    throw new Error(`Missing ${label}: ${needle}`)
  }
}

const pkg = readFileSync('package.json', 'utf8')
const sentUtils = readFileSync('server/utils/sent-messages.ts', 'utf8')
const sentApi = readFileSync('server/api/sent.get.ts', 'utf8')
const koa = readFileSync('apps/api/src/index.ts', 'utf8')
const compose = readFileSync('apps/web/src/composables/useCompose.ts', 'utf8')
const page = readFileSync('apps/web/src/pages/compose.vue', 'utf8')
const sentList = readFileSync('apps/web/src/components/compose/SentList.vue', 'utf8')

assertIncludes(pkg, '"verify:sent-filter": "node scripts/verify-sent-filter.mjs"', 'sent filter script')

assertIncludes(sentUtils, "['all', 'sent', 'sent-local', 'error']", 'status choices present')
assertIncludes(sentUtils, 'hasAttachment?: boolean | null', 'has attachment filter type')
assertIncludes(sentUtils, 'hasPdf?: boolean | null', 'has pdf filter type')
assertIncludes(sentUtils, 'q?: string | null', 'query filter type')
assertIncludes(sentUtils, 'buildSentMessageWhere', 'sent where builder')
assertIncludes(sentUtils, 'pdfAttachmentWhere()', 'pdf filter where')
assertIncludes(sentUtils, 'const andConditions', 'sent filters combine with AND')
assertIncludes(sentUtils, 'where.AND = andConditions', 'sent filters apply AND conditions')

assertIncludes(sentApi, 'normalizeSentMessageFilters(getQuery(event))', 'module sent api normalizes filters')
assertIncludes(sentApi, 'buildSentMessageWhere(filters, authorizedAccountIds)', 'module sent api applies filters')
assertIncludes(koa, 'normalizeSentMessageFilters(ctx.query)', 'koa sent api normalizes filters')
assertIncludes(koa, 'buildSentMessageWhere(query, authorizedAccountIds)', 'koa sent api applies filters')

assertIncludes(compose, 'export type SentMessageFilters', 'compose filter type')
assertIncludes(compose, 'const sentFilters = ref<SentMessageFilters>', 'compose filter state')
assertIncludes(compose, 'hasAttachment: sentFilters.value.hasAttachment', 'compose has attachment query')
assertIncludes(compose, 'hasPdf: sentFilters.value.hasPdf', 'compose has pdf query')
assertIncludes(compose, 'q: sentFilters.value.q.trim()', 'compose keyword query')
assertIncludes(page, 'v-model:filters="sentFilters"', 'page wires sent filters')

assertIncludes(sentList, '状态', 'sent list status filter label')
assertIncludes(sentList, '附件', 'sent list attachment filter label')
assertIncludes(sentList, 'PDF', 'sent list pdf filter label')
assertIncludes(sentList, '搜索收件人、主题或错误', 'sent list keyword filter')

console.log('sent filter verification ok')

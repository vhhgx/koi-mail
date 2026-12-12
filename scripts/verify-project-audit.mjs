import { readApiSource } from './api-source.mjs'
import { readFileSync } from 'node:fs'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function read(path) {
  return readFileSync(path, 'utf8')
}

const pkg = JSON.parse(read('package.json'))
for (const script of ['typecheck', 'verify:sync-policy-runtime', 'verify:route-code-splitting', 'verify:project-audit']) {
  assert(pkg.scripts[script], `package script is missing: ${script}`)
}

// 原先这里校验 docs/0721-项目功能审计与开发报告.md 的散文短语，但该文档从未提交，
// 脚本必然 ENOENT；而且文档措辞检查无法发现功能回归。改为断言 AUDIT.md 中
// 各项修复在代码里的实际落点。
const api = readApiSource()
const attachments = read('server/utils/attachments.ts')
const aiService = read('server/utils/ai-service.ts')
const urlSafety = read('server/utils/url-safety.ts')
const realMail = read('server/utils/real-mail.ts')
const crypto = read('server/utils/crypto.ts')
const retryQueue = read('server/utils/retry-queue.ts')
const dataTransfer = read('server/utils/data-transfer.ts')
const editor = read('apps/web/src/components/compose/RichTextEditor.vue')
const mailBody = read('apps/web/src/components/mail/MailBody.vue')
const sidebar = read('apps/web/src/components/mail/MailSidebar.vue')
const nginx = read('deploy/nginx/koi-mail.conf')

// H2/H6：AI 与退订出站请求必须走统一的 DNS pinning + 私网拦截
assert(urlSafety.includes('export async function safeHttpRequest'), 'url-safety must export safeHttpRequest')
assert(urlSafety.includes('isMetadataAddress'), 'url-safety must block cloud metadata addresses')
assert(aiService.includes('safeHttpRequest(endpoint'), 'AI requests must use safeHttpRequest')
assert(aiService.includes('allowsPrivateNetwork'), 'AI must gate private-network targets by role')
assert(!/fetch\(endpoint/.test(aiService), 'AI must not use unpinned global fetch')
assert(api.includes("safeHttpRequest(unsubUrl"), 'unsubscribe must use safeHttpRequest')

// H1：收件附件必须有单个与总量上限，且按实际字节数判定
assert(attachments.includes('MAX_INCOMING_TOTAL_BYTES'), 'incoming attachments need a total byte cap')
assert(attachments.includes('const size = content.length'), 'incoming size must come from actual bytes')
assert(realMail.includes('MAX_INCOMING_MESSAGE_BYTES'), 'sync must precheck raw message size')

// H3：草稿入库消毒 + 前端预览消毒 + 不常驻 DOM
assert(api.includes('sanitizeDraftHtml'), 'draft writes must sanitize bodyHtml')
assert(editor.includes('DOMPurify.sanitize'), 'draft preview must sanitize HTML')
assert(!/v-show="previewMode === 'html'"/.test(editor), 'HTML preview must not stay mounted while hidden')

// H4：删除账户是实例级破坏操作，只允许管理员
assert(/router\.delete\('\/api\/accounts\/:id'[\s\S]{0,400}requireAdmin\(ctx\)/.test(api), 'account deletion must require admin')

// H5：定时发送必须原子持久化附件、复用同一条记录、到点重验权限
assert(/if \(scheduledAt\)[\s\S]{0,1400}prepareSentAttachmentRecords/.test(api), 'scheduled send must build attachment records')
assert(/if \(scheduledAt\)[\s\S]{0,1600}attachments: \{ create: attachmentRecords \}/.test(api), 'scheduled send must write attachments atomically')
assert(/if \(scheduledAt\)[\s\S]{0,1600}scheduledByUserId: user\.id/.test(api), 'scheduled send must record the scheduling actor')
assert(api.includes('runRetrySentBridge(item.id, true)'), 'scheduled timer must reuse the stored record')
assert(/getAuthorizedAccountIds\(actor, 'canSend'\)/.test(api), 'scheduled timer must recheck send permission')
assert(/where: \{ id: item\.id, status: 'scheduled' \}/.test(api), 'timer failure must not overwrite sendMail status')

// M1：CSRF 门必须与路由同口径归一化，否则大小写变体可绕过
assert(/csrfWriteProtection[\s\S]{0,300}normalizeRequestBodyDispatchPath\(ctx\.path\)/.test(api), 'CSRF gate must normalize the path')

// M8：重试抢占必须是条件更新
assert(retryQueue.includes('updateMany'), 'retry claim must be a conditional update')
assert(retryQueue.includes('if (claimed.count === 0) return null'), 'retry claim must report loss')

// M16/M2：安全响应头与 XFF 覆写
assert(api.includes("ctx.set('X-Content-Type-Options', 'nosniff')"), 'API must send nosniff')
assert(api.includes('frame-ancestors'), 'API must send a frame-ancestors CSP')
assert(nginx.includes('X-Forwarded-For   $remote_addr'), 'nginx must overwrite XFF instead of appending')
assert(nginx.includes('listen 443 ssl'), 'nginx sample must terminate TLS')

// M12/L3/L4：前端缓存清理、字体转义、最小授权
assert(sidebar.includes('clearMailboxClientCache()'), 'logout must clear the mailbox cache')
assert(mailBody.includes('safeFontFamily'), 'font family must be escaped before entering <style>')

// L6/L7/M19：口令与凭据加密强度
assert(api.includes('SCRYPT_COST = 2 ** 17'), 'password hashing must use OWASP scrypt cost')
assert(crypto.includes('MIN_PRODUCTION_SECRET_LENGTH'), 'production MAIL_SECRET must have a length floor')
assert(dataTransfer.includes('MIN_EXPORT_PASSPHRASE_LENGTH = 12'), 'credential export passphrase must be >= 12 chars')
assert(!/scryptSync/.test(dataTransfer), 'passphrase KDF must not block the event loop')

// ── 复核轮：新引入回归的修复与未闭环项 ──
const router = read('apps/web/src/router.ts')
const mailList = read('apps/web/src/components/mail/MailList.vue')
const mailbox = read('apps/web/src/composables/useMailbox.ts')
const maintenance = read('server/utils/database-maintenance.ts')
const retryRunner = read('server/utils/retry-runner.ts')

// H2 复核：跨域跳转不得携带凭据；映射式 IPv6 元数据必须拦截
assert(urlSafety.includes('nextUrl.origin !== initialOrigin'), 'cross-origin redirect must be detected')
assert(/nextUrl\.origin !== initialOrigin[\s\S]{0,200}delete headers\.authorization/.test(urlSafety), 'cross-origin redirect must strip Authorization')
assert(urlSafety.includes("status === 303"), '303 must convert to GET')
assert(urlSafety.includes('function embeddedIpv4'), 'IPv4-mapped IPv6 must be normalized before metadata check')

// M13 复核：渲染窗口方案已撤销，改为数据层封顶
assert(!mailList.includes('renderLimit'), 'fragile render-window slicing must be removed')
assert(!mailList.includes('renderedTimeline'), 'timeline must render fully so pagination is not truncated')
assert(mailbox.includes('MAX_LOADED_EMAILS'), 'DOM growth must be capped at the data layer')
assert(mailList.includes('props.loadedEmailCapReached'), 'cap state must be surfaced honestly in the footer')

// M16 复核：nginx 版本兼容 + 不重复下发安全头
assert(!/^\s*http2 on;/m.test(nginx), 'http2 on requires nginx>=1.25.1 and breaks older distros')
assert(nginx.includes('listen 443 ssl http2'), 'TLS listener must use the compatible parameter form')
assert(!/add_header X-Content-Type-Options/.test(nginx), 'nginx must not duplicate app security headers')

// L5 复核：共享 in-flight 去重 + 以实时确认为准
assert(router.includes('inflightAuthRequest'), 'auth requests must be deduplicated')
assert(router.includes('to.meta.admin && !authIsFresh'), 'admin routes must require a live confirmation')

// M8 复核：残锁 running 必须可恢复；空载不 spawn
assert(retryRunner.includes("status: 'running', lockedAt: { lt:"), 'stale running jobs must be recoverable')
assert(api.includes('if (await hasDueRetryJobs())'), 'idle timer must not spawn a child process')

// M10 复核：BLOB 懒加载
assert(api.includes('readAttachmentContentById(attachment.id)'), 'package builder must load content lazily')

// M12 复核：缓存绑定用户 + 清理 AI 草稿
assert(mailbox.includes('ownerUserId'), 'mailbox cache must be bound to the user')
assert(mailbox.includes("sessionStorage.removeItem('koi-ai-draft')"), 'logout must clear the AI draft too')

// M15 复核：分类下推 SQL
assert(api.includes('function attachmentCategoryWhere'), 'attachment category must be pushed into SQL')

// L12 复核：分批删除避开 SQLite 绑定上限
assert(maintenance.includes('index += 500'), 'cache eviction must chunk IN clauses')

// 回复小窗换行丢失：只传 bodyText 时必须生成带分段/<br> 的 HTML，
// 否则收件客户端优先渲染 HTML alternative，换行会被折叠成空格。
assert(realMail.includes('export function textToHtmlBlocks'), 'backend must expose a text->html block converter')
assert(/const html = input\.bodyHtml \|\| textToHtmlBlocks\(text\)/.test(realMail), 'withBodyFallback must preserve line breaks')
assert(!/`<p>\$\{escapeHtml\(text\)\}<\/p>`/.test(realMail), 'no path may wrap raw text in a single <p>')
assert((realMail.match(/input\.bodyHtml \|\| textToHtmlBlocks\(text\)/g) || []).length === 2, 'both SMTP delivery and IMAP raw MIME must use the converter')
assert(read('apps/web/src/composables/compose-utils.ts').includes("value.replace(/\\r\\n?/g, '\\n').trim()"), 'frontend textToHtml must stay aligned with backend')
assert(mailbox.includes("textToHtml(email.bodyText ?? email.snippet ?? '')"), 'reading plain-text mail must preserve line breaks too')

// 附件中心：跳转必须带 accountId 并钉住选中项，否则列表 watcher 会改写成第一封；
// 加载失败必须可见且可重试，账户晚到要补加载。
const attachmentsCenter = read('apps/web/src/components/mail/AttachmentsCenter.vue')
const indexPage = read('apps/web/src/pages/index.vue')
assert(mailbox.includes('function selectEmailById'), 'mailbox must expose an id-based jump that switches account')
assert(mailbox.includes('pinnedEmailId.value && selectedEmailId.value === pinnedEmailId.value'), 'list watcher must not clobber a pinned jump target')
assert(indexPage.includes('selectEmailById(payload.emailId, payload.accountId)'), 'hub jump must pass accountId')
assert(attachmentsCenter.includes('loadError.value = getErrorMessage(error)'), 'attachment load failure must be surfaced')
assert(attachmentsCenter.includes('watch(() => props.accounts.length'), 'must reload when accounts arrive after mount')

// 裸 URL 自动链接化：必须在净化之后只操作 DOM 文本节点，且协议/反斜杠/凭据都要校验。
const linkify = read('apps/web/src/lib/linkify.ts')
const mailBodyVue = read('apps/web/src/components/mail/MailBody.vue')
assert(linkify.includes('doc.createElement(\'a\')'), 'linkify must build elements, not HTML strings')
assert(linkify.includes('anchor.textContent = range.text'), 'link text must be assigned as text, never markup')
assert(!/\.innerHTML\s*=/.test(linkify), 'linkify must never assign innerHTML')
assert(linkify.includes("parsed.protocol !== 'http:'"), 'linkify must whitelist schemes via URL parsing')
assert(linkify.includes("candidate.includes('\\\\')"), 'linkify must reject backslash spoofing')
assert(linkify.includes('parsed.username || parsed.password'), 'linkify must reject embedded credentials')
assert(linkify.includes('u4e00-\\u9fff'), 'linkify must not swallow following CJK text')
assert(linkify.includes("closest(SKIP_ANCESTORS)"), 'linkify must skip existing anchors and code blocks')
assert(/DOMPurify\.sanitize[\s\S]{0,600}linkifyElement\(docEl\)/.test(mailBodyVue), 'linkify must run after sanitization')

console.log('project audit verification ok')
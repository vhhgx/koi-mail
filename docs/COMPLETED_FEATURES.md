# Lumina Mail 已完成功能清单

本文档整理当前项目相对 `REAL_MAIL_PLAN.md` 已经完成的功能点。当前项目已经从前端 mock 形态推进为 Nuxt API + Prisma + SQLite 的多邮箱客户端 MVP，并具备真实邮箱接入所需的大部分基础能力。

最后更新：2026-06-27

## 1. 当前项目定位

- 项目是一个多邮箱邮件客户端 MVP。
- 前端使用 Nuxt 4 / Vue 3。
- 后端使用 Nuxt server routes。
- 数据库使用 SQLite。
- ORM 使用 Prisma。
- 当前 demo 数据来自 SQLite seed，不再是前端硬编码 mock。
- 已引入真实邮箱接入依赖：
  - `imapflow`：IMAP 收信、文件夹、IDLE watcher。
  - `mailparser`：MIME 邮件解析。
  - `nodemailer`：SMTP 发信。
  - `@prisma/client` / `prisma`：SQLite 数据访问与 schema 管理。

## 2. 数据库与数据模型

已完成 Prisma 数据模型扩展：

- `Account`
  - 支持多邮箱账号。
  - 保存 provider、authType、status。
  - 保存 IMAP 配置：host、port、tls、username、password。
  - 保存 SMTP 配置：smtpHost、smtpPort、smtpTls、smtpUsername。
  - 保存 OAuth 配置：oauthProvider、oauthAccessToken、oauthRefreshToken、oauthExpiresAt、oauthScopes、oauthRedirectUri。
  - 保存同步开关：syncEnabled、idleEnabled。
  - 保存 lastSyncAt、lastError。

- `Email`
  - 按 accountId 隔离邮件。
  - 保存 folder、uid、messageId。
  - 保存 subject、from、to、cc、date。
  - 保存状态：isRead、isNew、isFlagged、isDeleted。
  - 保存 labelsJson、attachmentsJson。
  - 保存 snippet、bodyText、bodyHtml。
  - 为 account/date、isNew/date、messageId 等建立索引。

- `SyncLog`
  - 保存同步、连接测试、SMTP 测试、状态写回、发信等运行日志。
  - 保存 mode、status、message、newCount、startedAt、endedAt。

- `SyncCursor`
  - 按 accountId + folder 保存 IMAP UID 游标。
  - 保存 uidValidity、lastUid、lastSyncedAt。
  - 用于增量同步，避免重复拉取。

- `SentMessage`
  - 保存本地发信记录。
  - 支持 `sent`、`sent-local`、`error` 等状态。
  - 支持发信失败后重试。

- `DraftMessage`
  - 保存本地草稿。
  - 草稿按账号隔离。
  - 支持创建、更新、删除、列表读取。

## 3. 凭据加密与环境配置

已完成真实邮箱凭据加密基础：

- 新增 `MAIL_SECRET` 环境变量。
- 使用 Node `crypto` AES-256-GCM 加密：
  - 邮箱密码 / app password。
  - OAuth access token。
  - OAuth refresh token。
- 生产环境如果 `MAIL_SECRET` 是空值或示例占位值，会拒绝加密新凭据。
- 诊断接口会提示 `MAIL_SECRET` 是否仍是 placeholder。

已完成环境变量支持：

- `DATABASE_URL`
- `MAIL_SECRET`
- `APP_BASE_URL`
- `GMAIL_CLIENT_ID`
- `GMAIL_CLIENT_SECRET`
- `OUTLOOK_CLIENT_ID`
- `OUTLOOK_CLIENT_SECRET`
- `MAIL_SYNC_INTERVAL_MS`
- `DISABLE_MAIL_SCHEDULER`
- `DISABLE_MAIL_IDLE_WATCHERS`

## 4. 账号接入能力

已完成多邮箱账号管理：

- 列表读取：`GET /api/accounts`
- 创建密码 / app password 账号：`POST /api/accounts`
- 更新账号配置：`PATCH /api/accounts/:id`
- 删除账号：`DELETE /api/accounts/:id`
- 账号序列化时返回连接状态、IMAP/SMTP 配置、同步状态、未读数、总邮件数。

已完成账号配置校验：

- Email 必须合法。
- provider 只能是 `custom`、`gmail`、`outlook`。
- authType 只能是 `password` 或 `oauth`。
- status 只能是 `demo`、`connected`、`error`、`disabled`。
- IMAP/SMTP host 只能是 hostname，不能是带协议 URL。
- IMAP/SMTP port 必须在 1-65535。
- 密码 / app password 账号必须提供密码。
- 编辑账号时不能清空 IMAP/SMTP host 或 port。

已完成 OAuth 创建边界：

- `/api/accounts` 只允许创建密码 / app password 账号。
- `authType=oauth` 通过 `/api/accounts` 会被拒绝。
- OAuth 账号必须通过 `/api/oauth/gmail/start` 或 `/api/oauth/outlook/start` 创建。

已完成 provider 默认配置：

- Gmail：
  - IMAP: `imap.gmail.com:993 TLS`
  - SMTP: `smtp.gmail.com:465 SMTP TLS on`
- Outlook：
  - IMAP: `outlook.office365.com:993 TLS`
  - SMTP: `smtp.office365.com:587 SMTP TLS off`
  - SMTP 587 由 Nodemailer 走 STARTTLS。

## 5. Gmail / Outlook OAuth

已完成 OAuth 基础流程：

- Gmail OAuth start/callback。
- Outlook OAuth start/callback。
- OAuth start 会生成服务端随机 state。
- state 使用 HttpOnly cookie 校验。
- 不信任调用方传入的 state。
- 支持 OAuth reconnect：
  - `/api/oauth/:provider/start?accountId=<id>`
  - reconnect 时会校验授权邮箱必须与原账号匹配。

已完成 OAuth 配置检查：

- `GET /api/oauth/config`
- 返回 provider 是否配置 client id / secret。
- 返回 redirect URI。
- 返回 scopes。
- 返回 SMTP 默认值。
- 不返回 secret 明文。

已完成 OAuth redirect URI 稳定处理：

- 优先使用 `APP_BASE_URL`。
- 未设置时使用当前 request origin。
- OAuth callback 会保存当次使用的 `oauthRedirectUri`。
- Outlook refresh token 复用保存的 redirect URI，避免端口或域名变化导致 refresh 失败。
- 诊断接口会显示 saved/current redirect URI 是否不一致。

已完成 scopes：

- Gmail：
  - `openid`
  - `email`
  - `profile`
  - `https://mail.google.com/`

- Outlook：
  - `openid`
  - `email`
  - `profile`
  - `offline_access`
  - `https://outlook.office.com/IMAP.AccessAsUser.All`
  - `https://outlook.office.com/SMTP.Send`

已完成 OAuth token refresh：

- access token 接近过期时自动用 refresh token 更新。
- refresh token 缺失、撤销、过期时会记录账号错误。
- 诊断面板会提示 OAuth reconnect required。

## 6. IMAP 收信与同步

已完成真实 IMAP 同步基础：

- 通过 `imapflow` 连接 IMAP。
- 支持 password/app password 登录。
- 支持 OAuth2 access token 登录。
- 使用 `mailparser` 解析 MIME。
- 同步邮件头、正文、snippet、附件元数据。
- 保存 `bodyText` 和 `bodyHtml`。
- 限制正文保存大小：
  - text 最大 200000 字符。
  - html 最大 500000 字符。
- 限制附件元数据数量和字段长度。

已完成同步状态处理：

- 同步 `\Seen` 到 `isRead`。
- 同步 `\Flagged` 到 `isFlagged`。
- 同步 `\Deleted` 到 `isDeleted`。
- 新邮件 `isNew=true`。
- 已删除邮件不会出现在新邮件列表。

已完成 IMAP UID 游标：

- 每个账号每个 folder 维护独立 `SyncCursor`。
- 保存 uidValidity。
- 保存 lastUid。
- 再次同步同一文件夹时使用 UID 增量拉取。
- 同步接口返回：
  - `folder`
  - `newCount`
  - `uidValidity`
  - `previousLastUid`
  - `lastUid`
- 验证脚本会检查 UID 游标不会倒退。

已完成同步入口：

- 单账号同步：`POST /api/accounts/:id/sync`
- 全账号同步：`POST /api/sync`
- 同步日志：`GET /api/accounts/:id/logs`
- 活跃同步运行查看：`GET /api/sync-runs`

已完成同步互斥：

- 同一账号同一文件夹已有同步在运行时，新同步会返回 `skipped: sync-already-running`。
- 防止重复连接远端和 UID 游标竞争。

已完成 folder 校验：

- 手动同步 folder 会校验非空。
- 拒绝控制字符。
- 拒绝过长 folder。
- `inbox` 会规范化为 `INBOX`。

## 7. 文件夹能力

已完成文件夹列表：

- `GET /api/accounts/:id/folders`
- 对真实账号优先读取远端 IMAP folder。
- 远端读取失败时，如果本地已有邮件文件夹，则回退到本地文件夹。
- demo 账号只返回本地文件夹。

已完成特殊文件夹角色识别：

- inbox
- sent
- archive
- all
- drafts
- trash
- junk
- ordinary folder

已完成 folder role 在前端展示，用于 History 文件夹下拉。

## 8. 邮件列表与详情

已完成统一邮件列表 API：

- `GET /api/emails`
- 支持 view：
  - `new`
  - `history`
  - `starred`
- 支持 `limit`。
- 支持 `q` 搜索。
- history 支持 `accountId`。
- history 支持 folder 过滤。

已完成 New mail 行为：

- `New mail` 聚合所有账号的新邮件。
- 不受当前账号下拉过滤。
- 即使请求带 `accountId`，`view=new` 仍返回聚合新邮件。
- 每条邮件返回 account 信息，用于显示所属邮箱。
- 删除邮件不会出现在 New mail。

已完成 History 行为：

- `History` 按当前选中账号展示。
- 不混入其他账号邮件。
- 可按文件夹过滤。

已完成 Starred 行为：

- `Starred` 聚合所有账号星标邮件。
- 取消星标后会从 Starred 列表移除。

已完成邮件详情：

- `GET /api/emails/:id`
- 返回邮件正文、附件元数据、账号信息。
- 前端右侧详情区展示邮件内容和所属邮箱。

已完成阅读状态：

- 打开未读/新邮件后会 PATCH 为 `isRead=true`、`isNew=false`。
- 邮件会从 New mail 移出。
- 邮件仍保留在对应账号 History 中。
- 验证脚本已覆盖 demo read flow。

## 9. 邮件状态写回

已完成本地状态更新：

- `PATCH /api/emails/:id`
- 支持：
  - `isRead`
  - `isNew`
  - `isFlagged`
  - `isDeleted`
  - `folder`
  - `labels`

已完成远端状态同步：

- 真实账号会尝试通过 IMAP 写回：
  - 已读 / 未读：`\Seen`
  - 星标 / 取消星标：`\Flagged`
  - 删除：`\Deleted`
  - 移动文件夹：`messageMove`
- demo、disabled、sync off 账号会返回 skipped，不连接远端。
- 远端同步失败会返回错误并写入日志，应用不崩溃。

已完成归档行为：

- 本地归档会移动到 `Archive`。
- 真实账号会尝试解析远端 Archive / All Mail 文件夹。
- 如果远端返回实际目标文件夹，本地会回写为远端文件夹名。

## 10. 邮件 HTML 安全

已完成服务端 HTML 净化：

- 移除高风险元素：
  - `script`
  - `style`
  - `iframe`
  - `object`
  - `embed`
  - `form`
  - 输入控件
  - `svg`
  - `math`
- 移除所有 `on*` 事件属性。
- 移除内联 style。
- 移除高风险资源属性。
- 只保留安全链接协议：
  - `http`
  - `https`
  - `mailto`
  - 站内路径
  - 锚点
- 安全链接补充：
  - `target="_blank"`
  - `rel="noopener noreferrer nofollow"`

已完成前端受控渲染：

- 邮件 HTML 在详情页正文容器中渲染。
- 正文容器限制图片最大宽度。
- 长链接和长 token 会自动换行。
- 表格和预格式文本支持横向滚动。
- 默认不加载原始远程资源。
- 远程图片必须经用户确认或命中用户图片偏好后，通过服务端代理加载。

## 11. SMTP 发信

已完成 SMTP 发信：

- `POST /api/send`
- 使用 `nodemailer`。
- 支持 To / Cc / Bcc。
- 支持 subject。
- 支持 bodyText / bodyHtml。
- 支持 password/app password。
- 支持 OAuth2 access token。

已完成发信记录：

- 发送成功后写入 `SentMessage`。
- 保存 messageId。
- 保存 to/cc/bcc/subject/body。
- 保存状态：
  - `sent`
  - `sent-local`
  - `error`

已完成远端 Sent 追加：

- 发信成功后尝试通过 IMAP append 到远端 Sent 文件夹。
- 会解析远端 Sent special folder。
- append 成功：状态为 `sent`。
- SMTP 发送成功但远端 Sent append 失败：状态为 `sent-local`。
- `sent-local` 不代表收件失败，只代表远端 Sent 副本保存失败。

已完成发信日志与诊断：

- 发信成功/失败都会写 `SyncLog(mode=send)`。
- SMTP 失败会将账号 status 设置为 `error`。
- SMTP 失败会写入账号 lastError。
- 诊断面板可显示发信失败原因。

已完成发送重试：

- `POST /api/sent/:id/retry`
- `error` 状态会重新 SMTP 发信。
- `sent-local` 且已有 messageId 时，只重试远端 Sent append。
- `sent-local` 重试不会再次发给收件人。

## 12. 草稿

已完成草稿 API：

- `GET /api/drafts`
- `POST /api/drafts`
- `PATCH /api/drafts/:id`
- `DELETE /api/drafts/:id`

已完成草稿功能：

- 草稿按账号保存。
- 支持 To / Cc / Bcc。
- 支持 subject。
- 支持 bodyText / bodyHtml。
- 支持编辑已有草稿。
- 支持删除草稿。
- 前端可从草稿列表加载回写信区。
- 从草稿发送成功后，前端会删除对应草稿。

已完成草稿校验：

- 草稿账号必须存在。
- disabled 账号不能创建草稿。
- 邮箱地址格式会校验。
- subject/header 会拒绝控制字符。
- 正文长度有限制。

## 13. IMAP IDLE 实时监听

已完成 IDLE watcher：

- 每个账号可单独启动 watcher。
- `POST /api/accounts/:id/watcher/start`
- `POST /api/accounts/:id/watcher/stop`
- `GET /api/watchers`
- watcher 状态包括：
  - starting
  - idle
  - reconnecting
  - stopped
  - error

已完成实时策略：

- watcher 打开 INBOX。
- 收到 `exists` 事件后触发 `syncAccount(accountId, 'idle')`。
- 断线后指数退避重连。
- 记录 reconnectAttempts。
- watcher 错误会写入账号 lastError 和同步日志。

已完成环境开关：

- `DISABLE_MAIL_IDLE_WATCHERS=true` 时：
  - 自动启动 watcher 会跳过。
  - 手动 start watcher 会返回 skipped。
  - 不会创建后台 watcher。
- demo、disabled、sync off、live off 账号都会 skipped，不连接远端。

## 14. 定时同步

已完成后端定时同步：

- 服务启动时启动 scheduler。
- 默认间隔 5 分钟。
- `MAIL_SYNC_INTERVAL_MS` 可配置。
- 最小间隔 30 秒。
- `DISABLE_MAIL_SCHEDULER=true` 可关闭。
- 调度状态可通过 `GET /api/scheduler` 查看。

已完成 scheduler 状态：

- enabled
- intervalMs
- startedAt
- lastRunStartedAt
- lastRunEndedAt
- nextRunAt
- running
- lastStatus
- lastError
- lastResultCount
- skippedOverlaps

已完成重叠保护：

- 调度运行中再次触发会 skipped。
- 记录 skippedOverlaps。

## 15. 诊断面板与可观测性

已完成账号诊断 API：

- `GET /api/accounts/:id/diagnostics`

诊断内容包括：

- IMAP 配置是否完整。
- SMTP 配置是否完整。
- Auth 是否可用。
- OAuth client id/secret 是否配置。
- OAuth refresh token 是否缺失。
- OAuth 是否需要 reconnect。
- OAuth access token 是否过期。
- OAuth redirect URI 是否发生变化。
- canSync。
- canSend。
- syncEnabled。
- idleEnabled。
- lastSyncAt。
- lastError。
- 最近一条 sync log。
- active sync run。
- sync cursors。
- scheduler 状态。
- IDLE watcher 环境开关。
- MAIL_SECRET 是否仍是 placeholder。
- issues 列表。

已完成前端诊断展示：

- 账号状态。
- IMAP / SMTP / Auth / OAuth / Sync / Send 状态。
- Scheduler 状态。
- IDLE env 状态。
- MAIL_SECRET 状态。
- OAuth reconnect 按钮。
- 最近同步日志。
- 活跃同步。
- UID cursor 列表。

## 16. 前端已完成能力

已完成主要页面结构：

- 左侧账号列表与账号选择。
- New mail / History / Starred 视图切换。
- 邮件列表。
- 邮件详情。
- 账号配置区。
- 诊断区。
- 同步日志。
- Drafts。
- Sent messages。
- Compose 弹窗。

已完成账号管理 UI：

- Gmail OAuth 连接入口。
- Outlook OAuth 连接入口。
- Custom IMAP/SMTP 表单。
- Gmail password/app password preset。
- Outlook password/app password preset。
- Mailbox settings 编辑。
- 删除账号。
- Sync on/off。
- Live on/off。

已完成邮件操作 UI：

- 打开邮件自动标已读。
- 标未读。
- 星标/取消星标。
- 归档。
- 删除。
- 回复。
- 查看附件元数据。

已完成同步与测试 UI：

- Sync all。
- Sync one。
- Sync folder。
- IMAP 测试。
- SMTP 测试。
- Start live。
- Stop live。
- 操作结果提示。

已完成写信 UI：

- 选择发件账号。
- To / Cc / Bcc。
- Subject。
- Body。
- 保存草稿。
- 更新草稿。
- 发送邮件。
- 发送后清空写信区。
- 发送成功后刷新 Sent / Drafts / Diagnostics。

已完成实时刷新：

- 页面可见时每 30 秒刷新：
  - 新邮件
  - 当前邮件列表
  - 账号
  - watcher
  - diagnostics
- 发现新的 New mail 邮件 ID 时显示提示。

## 17. 安全与边界处理

已完成 demo / disabled / sync off / live off 边界：

- demo 账号不会连接远端服务器。
- disabled 账号不会连接远端服务器。
- sync off 账号不会同步。
- live off 账号不会启动 watcher。
- disabled 账号不能创建草稿。
- disabled 账号不能发信。
- disabled 账号手动同步返回 skipped。
- disabled 账号 IMAP/SMTP 测试返回 skipped。
- disabled 账号 Start live 返回 skipped。

已完成输入校验：

- 邮件列表 query 校验：
  - view
  - accountId
  - folder
  - q
  - limit
- 邮件状态更新校验：
  - boolean 类型
  - folder
  - labels
- 账号创建/编辑校验：
  - email
  - provider
  - authType
  - status
  - host
  - port
  - boolean
- 发信/草稿校验：
  - accountId
  - to/cc/bcc email list
  - subject
  - bodyText/bodyHtml
  - 长度限制
  - 控制字符检查

## 18. 自动验证脚本

已完成 `scripts/verify-real-mail.mjs`。

默认验证不发信、不主动同步真实账号，当前覆盖：

- 加载账号。
- 加载聚合 New mail。
- New mail 每条邮件必须有账号标签。
- New mail 不包含 deleted 邮件。
- New mail 即使传入 accountId 也保持聚合语义。
- demo 新邮件标已读后：
  - 从 New mail 移出。
  - 仍在对应账号 History 中。
  - 最后恢复原状态。
- demo 草稿生命周期：
  - 创建。
  - 列表读回。
  - 更新。
  - 删除。
  - 确认无残留。
- disabled 临时账号 guard rails：
  - 创建临时账号。
  - 设置 disabled。
  - sync skipped。
  - IMAP test skipped。
  - SMTP test skipped。
  - watcher start skipped。
  - 不出现在 `/api/watchers`。
  - draft create 被拒绝。
  - send 被拒绝。
  - 删除临时账号。
- `/api/accounts` 拒绝 `authType=oauth`。

已完成可选严格验证开关：

- `RUN_OAUTH=1`
  - 检查 Gmail/Outlook OAuth client id。
  - 检查 client secret。
  - 检查 redirect URI。
  - 检查 scopes。
  - 检查 SMTP 默认值。
  - provider 已配置时检查 OAuth start 302 到 Google/Microsoft，并带正确 redirect_uri、scope、state。

- `RUN_CONNECTION_TESTS=1`
  - IMAP 配置缺失视为失败。
  - SMTP 配置缺失视为失败。
  - IMAP/SMTP 测试 skipped 视为失败。

- `RUN_SYNC=1`
  - 要求 diagnostics.canSync=true。
  - 同步 skipped 视为失败。
  - 检查同步响应 folder。
  - 检查 lastUid。
  - 检查 previousLastUid。
  - 检查 UID 游标不会倒退。

- `RUN_IDLE=1`
  - 要求 diagnostics.runtime.canRunIdleWatcher=true。
  - 启动 watcher。
  - 等待 watcher 进入 idle。
  - 检查 `/api/watchers`。
  - 停止 watcher。
  - 启动失败时尽量清理 watcher。

- `SEND_TEST=1 SEND_TO=...`
  - 要求 diagnostics.canSend=true。
  - 实际调用 SMTP 发送测试邮件。
  - 检查 send response 包含 ok/messageId。
  - 检查本地 Sent messages 出现测试邮件。
  - 检查 sent 状态为 `sent` 或 `sent-local`。

## 19. 最近运行过的验证

最近已运行并通过：

```bash
npm run build
node --check scripts/verify-real-mail.mjs
BASE_URL=http://127.0.0.1:3001 npm run verify:real-mail
```

最近默认验证结果：

```text
10/10 checks passed.
```

还额外确认过：

- demo 新邮件状态流验证后已恢复。
- 临时 demo 草稿无残留。
- 临时 disabled 账号无残留。
- 被拒绝的 OAuth-through-password 临时账号无残留。

## 20. 当前仍未完成/未证明完成的事项

以下不是代码完全缺失，而是还没有真实外部账号凭据完成端到端证明，因此不能把 `REAL_MAIL_PLAN.md` 的目标标记为完成：

- Gmail OAuth 账号真实授权。
- Gmail OAuth 账号真实 IMAP 同步。
- Gmail OAuth 账号真实 SMTP 发信。
- Gmail OAuth 账号真实 IDLE 收信。
- Outlook OAuth 账号真实授权。
- Outlook OAuth 账号真实 IMAP 同步。
- Outlook OAuth 账号真实 SMTP 发信。
- Outlook OAuth 账号真实 IDLE 收信。
- 自定义 IMAP/SMTP 账号真实连接测试。
- 自定义 IMAP/SMTP 账号真实同步。
- 自定义 IMAP/SMTP 账号真实发信。
- 多个真实邮箱同时收到新邮件后，New mail 展示所有真实新邮件。
- 外部发送新邮件后，IDLE 或 30 秒刷新能在页面及时出现。
- 真实收件方确认收到 SMTP 测试邮件。

要完成这些，需要提供真实邮箱账号、OAuth app client id/secret，以及可用的 redirect URI。

## 21. 建议下一步

1. 准备 Gmail OAuth app，并配置：
   - `GMAIL_CLIENT_ID`
   - `GMAIL_CLIENT_SECRET`
   - redirect URI：`<APP_BASE_URL>/api/oauth/gmail/callback`

2. 准备 Outlook OAuth app，并配置：
   - `OUTLOOK_CLIENT_ID`
   - `OUTLOOK_CLIENT_SECRET`
   - redirect URI：`<APP_BASE_URL>/api/oauth/outlook/callback`

3. 准备一个自定义 IMAP/SMTP 测试邮箱。

4. 按顺序运行：

```bash
BASE_URL=http://127.0.0.1:3001 RUN_OAUTH=1 npm run verify:real-mail
BASE_URL=http://127.0.0.1:3001 RUN_CONNECTION_TESTS=1 RUN_SYNC=1 npm run verify:real-mail
BASE_URL=http://127.0.0.1:3001 RUN_IDLE=1 npm run verify:real-mail
BASE_URL=http://127.0.0.1:3001 SEND_TEST=1 SEND_TO="you@example.com" npm run verify:real-mail
```

5. 用 2-5 个真实邮箱做多账号收信测试，确认：
   - New mail 跨账号聚合。
   - History 按账号隔离。
   - Sent、Drafts、Diagnostics 行为符合预期。


## 22. 用户登录、权限与主界面布局修复

最后更新：2026-06-28

已完成 0628 开发计划中的第一阶段安全与布局能力：

- 新增数据库用户体系：
  - `User`：保存用户邮箱、显示名称、密码哈希、角色和状态。
  - `Session`：保存登录会话 token hash 和过期时间。
  - `UserMailboxPermission`：保存用户与邮箱的授权关系，包含 `canRead`、`canWrite`、`canSend`。

- 新增登录与初始化流程：
  - `/setup`：无管理员时创建第一个管理员，创建后自动登录。
  - `/login`：管理员和普通用户登录。
  - `/api/auth/me`：返回当前用户和是否需要初始化。
  - `/api/auth/login`：登录并写入 HttpOnly session cookie。
  - `/api/auth/logout`：退出登录并删除 session。
  - `/api/setup`：仅在无管理员时可创建初始管理员。

- 新增访问保护：
  - 页面路由默认需要登录。
  - `/login` 和 `/setup` 公开。
  - `/settings` 和 `/admin/*` 仅管理员可访问。
  - `/api/*` 默认需要登录，登录、setup 和 OAuth callback 除外。

- 新增管理员用户管理：
  - `/admin/users` 可创建用户、切换角色、启用/禁用用户、删除用户。
  - 管理员可按邮箱给普通用户分配可见、可读写、可发信权限。
  - 管理员默认可见和管理全部邮箱。

- 已接入核心 API 权限：
  - 账号列表按用户授权过滤。
  - 账号创建、编辑、删除、诊断、同步、连接测试、watcher、OAuth start、scheduler、sync-runs 仅管理员可用。
  - 邮件聚合列表只返回用户有 `canRead` 权限的邮箱邮件。
  - 邮件详情需要 `canRead`。
  - 邮件状态更新需要 `canWrite`。
  - 草稿、已发送、发送、重试发送需要 `canSend`。

- 已修复主邮件界面高度与滚动模型：
  - 根页面使用固定视口高度。
  - 三栏布局不再被邮件列表撑高。
  - 左侧栏、邮件列表和邮件详情改为内部滚动。
  - `全部邮件` 内容较多时页面整体不应继续增长。

- 已完成验证：
  - `npm run db:generate` 通过。
  - `npm run db:push` 通过。
  - `npm run build` 通过。
  - 未登录访问 `/api/accounts` 返回 401。
  - 无管理员时访问 `/` 跳转 `/setup`。
  - 创建初始管理员后 `/api/setup` 再次调用返回 403。
  - admin 可访问全部账号和 `/api/admin/users`。
  - 普通用户只看到被授权邮箱。
  - 普通用户访问 `/api/admin/users` 返回 403。
  - 普通用户无 `canSend` 时调用 `/api/send` 返回 403。
  - 普通用户读取未授权邮箱邮件详情返回 403。
  - 普通用户对授权邮箱邮件执行状态更新成功。

后续增强：

- 审计日志和会话管理增强。

## 23. 远程图片代理与 cid 图片展示

最后更新：2026-06-28

已完成 0628 开发计划中的邮件正文图片安全策略：

- 新增邮件图片元数据字段：
  - `remoteImagesJson`：保存正文中发现的远程 `http/https` 图片 URL。
  - `cidImagesJson`：保存 MIME 中小尺寸 inline `cid:` 图片的 content type、大小和 data URL。

- 调整真实邮件同步：
  - 同步时保留原始 HTML，输出时再净化。
  - 同步时提取远程图片列表。
  - 同步时提取 `cid:` 内嵌图片，并对小尺寸图片保存安全 data URL。
  - 已存在邮件再次同步时会更新正文、摘要、附件和图片元数据。

- 调整 HTML sanitizer：
  - 默认继续阻止原始远程图片和 `cid:` 图片。
  - 支持调用方传入图片 src 转换函数。
  - 只允许代理地址、data image、blob 等安全图片来源进入输出 HTML。
  - 继续移除事件属性、危险资源属性、危险元素和不安全链接。

- 新增图片代理接口：
  - `GET /api/images/proxy?emailId=<id>&url=<encoded-url>`
  - 校验用户对邮件有读取权限。
  - 校验 URL 是该邮件记录过的远程图片。
  - 拒绝非 HTTP/HTTPS 协议。
  - 拒绝 localhost、本机地址、内网地址和不可解析 host。
  - 限制图片大小为 5MB。
  - 校验响应 `Content-Type` 必须是 `image/*`。
  - 设置 8 秒超时和私有缓存。

- 前端邮件详情体验：
  - 检测到远程图片时显示提示条。
  - 默认不加载外部图片。
  - 点击“显示远程图片”后，只对当前邮件请求 `loadImages=true`。
  - 远程图片会被改写为代理地址。
  - `cid:` 图片会被映射为安全 data URL。

已完成验证：

- `npm run db:push` 通过。
- `npm run build` 通过。
- 默认邮件详情会将远程图片和 `cid:` 图片输出为 blocked image。
- `?loadImages=true` 会将远程图片改写为 `/api/images/proxy`。
- `?loadImages=true` 会将 `cid:` 图片改写为 data URL。
- 图片代理拒绝 localhost 地址，验证 SSRF 防护生效。

后续增强：

- 远程图片偏好的管理/删除 UI 暂未实现。

## 24. 附件下载、草稿附件与发信附件

最后更新：2026-06-28

已完成 0628 P1 中的附件基础能力：

- 新增 `MailAttachment` 数据表：
  - 可关联收信邮件、草稿和发送记录。
  - 保存附件文件名、Content-Type、大小、来源、Content-ID、disposition 和受限大小内的内容。
  - 附件按账号隔离，删除账号、邮件、草稿或发送记录时级联删除。

- 收信同步：
  - 使用 `mailparser` 解析附件。
  - 同步时保存附件元数据。
  - 10MB 以内的收信附件保存内容，可通过本地接口下载。
  - 超限附件只展示元数据，不提供下载。
  - `attachmentsJson` 保留展示用元数据，并写入可下载附件 ID。

- 下载接口：
  - 新增 `GET /api/attachments/:id`。
  - 未登录访问返回 401。
  - 收信附件下载需要所属邮箱 `canRead` 权限。
  - 草稿和发送记录附件下载需要所属邮箱 `canSend` 权限。
  - 响应设置 `Content-Disposition`、`Content-Type` 和 `X-Content-Type-Options: nosniff`。

- 写邮件和草稿：
  - 写邮件页支持选择多个附件。
  - 保存草稿时保存附件内容。
  - 再次保存草稿时可保留或移除已保存附件。
  - 发送草稿时后端根据 `draftId` 读取草稿附件内容，不把已保存附件内容暴露到草稿列表接口。

- 发信：
  - SMTP 发信支持附件。
  - 发信附件受 `canSend` 权限控制。
  - 本地发送记录会保存附件，发送失败后重试仍会带上附件。
  - 追加远端 Sent 副本时会构造包含附件的 MIME。

限制：

- 暂未做附件在线预览。
- 暂未对附件做病毒扫描或内容解析。
- 真实大附件场景仍需要外部邮箱端到端测试。

已完成验证：

- `npm run db:generate` 通过。
- `npm run db:push` 通过。
- `npm run build` 通过。
- 未登录下载附件返回 401。
- 登录后创建带附件草稿成功。
- 登录后下载草稿附件返回原始附件内容。

## 25. 邮件高级搜索

最后更新：2026-06-28

已完成 0628 P1 中的搜索增强：

- 服务端 `GET /api/emails` 新增筛选参数：
  - `q`：关键词，匹配主题、发件人、收件人、抄送和摘要。
  - `accountId`：限定邮箱账号。
  - `folder`：限定文件夹。
  - `from`：筛选发件人名称或邮箱地址。
  - `to`：筛选收件人。
  - `subject`：筛选主题。
  - `dateFrom` / `dateTo`：按日期范围筛选，格式为 `YYYY-MM-DD`。
  - `hasAttachment`：按是否有附件筛选。

- 权限行为：
  - 聚合视图仍只返回当前用户有 `canRead` 权限的邮箱邮件。
  - 指定 `accountId` 时会先校验当前用户是否有该邮箱读取权限。
  - 历史视图仍要求传入当前邮箱账号。

- 前端邮件列表：
  - 搜索框下方增加高级筛选区。
  - 聚合视图可选择全部邮箱或某个邮箱。
  - 支持文件夹、发件人、收件人、主题、日期范围和附件状态筛选。
  - 支持一键重置筛选。

已完成验证：

- `npm run build` 通过。
- 登录后组合查询 `view=all&hasAttachment=true&from=Product&subject=Meeting` 能返回匹配邮件。
- 登录后 `hasAttachment=true` 能返回有附件邮件。
- 登录后非法 `dateFrom` 返回 400。

## 26. 邮件批量操作

最后更新：2026-06-28

已完成 0628 P1 中的批量操作：

- 新增 `POST /api/emails/batch`：
  - 支持 `mark-read`。
  - 支持 `mark-unread`。
  - 支持 `flag`。
  - 支持 `unflag`。
  - 支持 `archive`。
  - 支持 `delete`。

- 权限与结果：
  - 一次最多操作 100 封邮件。
  - 逐封校验当前用户是否有对应邮箱 `canWrite` 权限。
  - 逐封执行本地状态更新。
  - 对真实邮箱尝试同步远端已读、星标、归档和删除状态。
  - 返回总成功数、失败数和每封邮件的结果。

- 前端体验：
  - 邮件列表支持多选。
  - 选中邮件后显示批量操作工具条。
  - 支持批量已读、未读、星标、取消星标、归档、删除。
  - 操作完成后清空选择并刷新邮件、账号和详情状态。

已完成验证：

- `npm run build` 通过。
- 登录后对 demo 邮件执行批量星标成功。
- 登录后对同一封 demo 邮件执行批量取消星标成功。
- demo 账号远端同步返回 `skipped: demo-account`，本地操作仍成功。

## 27. 详情页相关邮件

最后更新：2026-06-28

已完成 0628 P1 中邮件线程/会话视图的第一版：

- 数据模型：
  - `Email.inReplyTo`：保存 `In-Reply-To`。
  - `Email.referencesJson`：保存 `References`。
  - 为 `inReplyTo` 增加索引。

- 同步：
  - 真实 IMAP 同步时从 `mailparser` 提取 `inReplyTo` 和 `references`。
  - 已存在邮件再次同步时会更新线程字段。

- 详情接口：
  - `GET /api/emails/:id` 返回 `relatedEmails`。
  - 优先基于 `Message-ID`、`In-Reply-To`、`References` 查找相关邮件。
  - 对旧数据或缺少线程头的邮件，使用去掉 `Re:` / `Fw:` / `Fwd:` 后的主题做兜底匹配。
  - admin 可跨邮箱查看相关邮件。
  - 普通用户只能看到自己有 `canRead` 权限的邮箱内相关邮件。
  - 最多返回 8 封，按时间倒序。

- 前端：
  - 邮件详情中展示“相关邮件”紧凑列表。
  - 点击相关邮件复用现有邮件选择逻辑打开详情。

已完成验证：

- `npm run db:push` 通过。
- `npm run build` 通过。
- 详情接口对同主题 Microsoft 安全代码邮件返回 `relatedEmails`。

## 28. 主界面同步状态体验

最后更新：2026-06-28

已完成 0628 P1 中的同步状态体验补充：

- 左侧邮箱历史列表展示：
  - 邮箱连接状态。
  - 同步开关状态。
  - 全局同步中状态。
  - 上次同步时间。
  - 最近错误摘要。
  - 未读数。

- 主页面只展示轻量状态：
  - 正常状态显示“可同步”。
  - 同步关闭显示“同步关闭”。
  - disabled 账号显示“已停用”。
  - 有错误时显示“同步异常”和错误摘要。
  - 手动全局同步时显示“同步中”。

- 详细诊断仍保留在设置页，避免主界面继续堆叠诊断和账号配置模块。

已完成验证：

- `npm run build` 通过。

## 29. 远程图片偏好、正文样式和渲染测试

最后更新：2026-06-28

已完成 0628 计划中邮件正文体验的剩余项：

- 远程图片偏好：
  - 新增 `RemoteImagePreference` 数据模型。
  - 支持当前用户对某个发件人设置“始终显示此发件人”的远程图片。
  - 支持当前用户对某个邮箱账号设置“始终显示此邮箱”的远程图片。
  - 新增 `POST /api/remote-images/preferences`。
  - 写入偏好前会校验当前用户对该邮件有读取权限。
  - 偏好按用户隔离，不影响其他登录用户。
  - 命中偏好后，详情接口会自动把远程图片改写为 `/api/images/proxy`，仍不会让浏览器直接请求原始远程图片。

- 邮件正文样式：
  - 图片限制为容器最大宽度。
  - 长链接和长 token 使用 `overflow-wrap:anywhere` 防止撑破详情区域。
  - 表格允许横向滚动，复杂营销邮件不会撑开整个页面。
  - 移动端降低正文字号并限制表格单元格宽度。
  - `pre` / `code` 支持换行和横向滚动。

- 渲染验证脚本：
  - 新增 `scripts/verify-mail-rendering.mjs`。
  - 新增 npm script：`npm run verify:mail-rendering`。
  - 脚本会临时创建并清理测试账号和测试邮件。
  - 覆盖纯文本邮件、普通 HTML 邮件、带远程图片邮件、带 `cid:` 内嵌图片邮件、复杂表格营销邮件。
  - 覆盖“始终显示此发件人图片”偏好自动加载。

已完成验证：

- `npm run db:push` 通过。
- `npm run build` 通过。
- `BASE_URL=http://127.0.0.1:3103 npm run verify:mail-rendering` 通过。

## 30. 0629 审计日志与 Agent API 第一阶段

最后更新：2026-06-28

已完成 0629 计划中的基础安全追踪和 Agent 调用能力第一阶段：

- 审计日志：
  - 新增 `AuditLog` 模型。
  - 新增 `server/utils/audit.ts`，审计写入为 best-effort，不阻断主业务。
  - 已接入登录成功、登录失败、退出登录、setup 创建管理员。
  - 已接入用户创建、更新、删除。
  - 已接入邮箱账号创建、更新、删除。
  - 已接入邮件详情查看、邮件状态修改、批量操作。
  - 已接入发信成功、发信失败、重试发信成功、重试发信失败。
  - 新增 `GET /api/admin/audit`。
  - 新增 `/admin/audit` 管理页面。

- Agent 数据模型：
  - 新增 `AgentApp`。
  - 新增 `AgentCredential`，API key 只保存 hash。
  - 新增 `AgentMailboxPermission`。
  - 新增 `AgentOperation`。

- Agent 管理：
  - 新增 `/admin/agents`。
  - 管理员可创建 Agent 应用。
  - 管理员可分配邮箱读取、状态修改、发信、删除、附件下载权限。
  - 创建和轮换 API key 时只返回一次明文 key。
  - 支持撤销 API key。
  - 页面可查看待确认 Agent 操作，并执行确认或取消。

- Agent HTTP API：
  - `/api/agent/*` 不走普通用户 cookie 登录，使用 `Authorization: Bearer <apiKey>`。
  - `GET /api/agent/me`：查看 Agent 身份和权限。
  - `GET /api/agent/mailboxes`：列出授权邮箱。
  - `GET /api/agent/messages`：列出或搜索授权邮件。
  - `GET /api/agent/messages/:id`：读取邮件详情。
  - `PATCH /api/agent/messages/:id`：按权限修改已读、星标、归档、删除等状态。
  - `POST /api/agent/drafts`：按 `canSend` 权限创建草稿。
  - `POST /api/agent/send`：默认生成待确认发信操作，不直接发送。

- Agent 安全边界：
  - Agent 不能读取邮箱密码、OAuth token 或 `MAIL_SECRET`。
  - Agent 只能访问被授权邮箱。
  - Agent 读取邮件会返回 `untrustedContent=true`。
  - Agent 详情接口不返回未净化 HTML，第一版只给结构化字段和文本正文。
  - Agent 发信默认需要管理员确认。
  - Agent 调用会写入统一 `AuditLog`。

已完成验证：

- `npm run db:push` 通过。
- `npm run build` 通过。
- 本地预览 `PORT=3104 node .output/server/index.mjs` 通过。
- 管理员登录后 `GET /api/admin/audit` 返回登录审计日志。
- 管理员创建 Agent 后能获得一次性 API key。
- Agent 使用 Bearer token 能访问 `/api/agent/me` 和 `/api/agent/messages`。
- Agent 调用 `/api/agent/send` 会生成 `pending` 的 `AgentOperation`，不会直接发信。
- 管理员可通过 `/api/admin/agent-operations` 看到待确认操作。

未完成项：

- standalone MCP Server 进程已在后续章节完成。
- Agent 大附件下载二次确认已在后续章节完成。
- Agent 操作按授权用户确认已在后续章节完成。

## 38. Agent 操作授权用户确认

最后更新：2026-06-28

继续推进 0629 Agent 高风险操作确认能力：

- 公共服务逻辑：
  - 新增 `server/utils/agent-operations.ts`。
  - 管理员确认/取消和普通授权用户确认/取消共用同一套执行逻辑。
  - 支持 `send_message`、`reply_message`、`download_attachment`。
  - 过期操作会自动标记为 `expired`。
  - 非 pending 操作会被拒绝。

- 普通用户 API：
  - 新增 `GET /api/agent-operations`。
  - 新增 `POST /api/agent-operations/:id/confirm`。
  - 新增 `POST /api/agent-operations/:id/cancel`。
  - 普通用户只能看到和处理自己有权限的待确认操作。

- 权限规则：
  - 管理员仍可处理所有待确认操作。
  - 普通用户确认或取消 `send_message` / `reply_message` 需要对应邮箱 `canSend` 权限。
  - 普通用户确认或取消 `download_attachment` 需要对应邮箱 `canRead` 权限。
  - 确认和取消都会记录统一审计日志，并记录 `confirmedByUserId`。

- 管理 API 复用：
  - `/api/admin/agent-operations/:id/confirm` 改为调用公共确认函数。
  - `/api/admin/agent-operations/:id/cancel` 改为调用公共取消函数。

已完成验证：

- `npm run build` 通过。
- 本地预览 `PORT=3113 node .output/server/index.mjs` 通过。
- 临时创建 Agent、邮箱、邮件、附件和 `download_attachment` 待确认操作。
- 给 `user@example.com` 授权该临时邮箱 `canRead`。
- 使用 `user@example.com` 登录后，`GET /api/agent-operations` 可以看到该操作。
- 使用 `POST /api/agent-operations/:id/confirm` 后，操作状态变为 `confirmed`，`confirmedByUserId` 写入普通用户 ID。
- 验证后已清理临时 Agent、邮箱、邮件、附件、授权和 session。

## 39. 用户组与角色模板

最后更新：2026-06-28

继续推进 0629 P3 管理员与多用户体验：

- 数据模型：
  - 新增 `UserGroup`。
  - 新增 `UserGroupMember`。
  - 新增 `UserGroupMailboxPermission`。
  - `UserGroup` 支持 `name`、`description`、`roleTemplate`、`status`。

- 权限继承：
  - 普通用户最终邮箱权限 = 直接授权 + active 用户组授权。
  - `getAuthorizedAccountIds` 已合并用户组权限。
  - `requireAccountPermission` 已支持用户组权限。
  - 禁用用户组后，成员不会继续继承该组权限。
  - Agent 待确认操作的授权用户确认也支持用户组继承权限。

- 管理 API：
  - 新增 `GET /api/admin/groups`。
  - 新增 `POST /api/admin/groups`。
  - 新增 `PATCH /api/admin/groups/:id`。
  - 新增 `DELETE /api/admin/groups/:id`。
  - 创建、更新、删除用户组都会写入审计日志。

- 管理页面：
  - 新增 `/admin/groups`。
  - 管理员可创建用户组。
  - 管理员可选择组成员。
  - 管理员可按邮箱给组分配可见、可读写、可发信权限。
  - 支持客服、财务、只读审计、外包协作和自定义角色模板。
  - 用户管理页增加“用户组”入口。
  - 用户管理页展示普通用户继承的用户组权限来源。

已完成验证：

- `npm run db:push` 通过。
- `npm run build` 通过。
- 本地预览 `PORT=3114 node .output/server/index.mjs` 通过。
- 临时创建邮箱账号。
- 管理员通过 `POST /api/admin/groups` 创建临时用户组，把 `user@example.com` 加为成员并授权临时邮箱 `canRead/canWrite`。
- `GET /api/admin/groups` 能返回该组、成员和邮箱权限。
- `user@example.com` 登录后，`GET /api/accounts` 能看到通过用户组继承授权的临时邮箱。
- 验证后已清理临时用户组、临时邮箱和 session。

## 40. 授权视图增强

最后更新：2026-06-28

继续推进 0629 P3 管理员与多用户体验：

- 授权总览 API：
  - 新增 `GET /api/admin/authorizations`。
  - 返回按用户聚合的邮箱访问权限。
  - 返回按邮箱聚合的用户、用户组和组成员。
  - 返回有效权限 `effective`，以及每个权限来源 `sources`。
  - 读取授权视图会写入审计日志 `admin.authorizationOverview.read`。

- 权限来源：
  - 管理员默认权限：admin 对所有邮箱默认可见、可读写、可发信。
  - 直接授权：来自 `UserMailboxPermission`。
  - 用户组继承：来自 active `UserGroup` 的 `UserGroupMailboxPermission`。
  - disabled 用户组会显示为已禁用来源，但不会计入有效权限。

- 管理页面：
  - 新增 `/admin/authorizations`。
  - 支持“按用户”视图：查看某用户可访问哪些邮箱、能否写邮件状态、能否发信。
  - 支持“按邮箱”视图：查看某邮箱分配给了哪些用户和用户组。
  - 页面展示权限来源标签：管理员默认权限、直接授权、用户组授权。
  - `/admin/users` 和 `/admin/groups` 增加授权视图入口。

已完成验证：

- `npm run build` 通过。
- 本地预览 `PORT=3115 node .output/server/index.mjs` 通过。
- 临时创建邮箱和用户组，把 `user@example.com` 加入组并授权该邮箱只读。
- `GET /api/admin/authorizations` 返回临时邮箱。
- 返回中包含 `source=admin` 的管理员默认权限。
- 返回中包含 `source=group` 的用户组继承权限。
- 按邮箱视图中能看到该用户组、组成员和该邮箱权限。
- 验证后已清理临时邮箱、临时用户组和 session。
- RetryJob / JobQueue、账号健康总览和系统设置页已在后续章节完成。

## 34. 系统用户密码强度策略

最后更新：2026-06-28

继续推进 0629 登录与会话安全：

- 后端：
  - 系统用户密码最小长度从 8 位提升到 12 位。
  - setup 创建初始管理员、管理员创建用户、管理员重置用户密码都会使用同一套强度规则。
  - 密码必须至少包含大写字母、小写字母、数字、符号中的 3 类。
  - 密码不能包含 `password`、`admin`、`qwerty`、`123456` 等常见弱口令片段。
  - 密码不能包含邮箱名前缀或显示名称。
  - 登录接口仍只校验非空，不会因为旧密码不满足新策略而阻止已有用户登录。
  - 邮箱 IMAP/SMTP 密码和应用专用密码不受此规则影响。

- 前端：
  - setup 页面密码占位提示改为 12 位复杂密码。
  - 用户管理页创建用户密码占位提示改为 12 位复杂密码。
  - 用户管理页新增“重置密码，留空不修改”输入。
  - setup、登录、用户管理会显示后端返回的中文化错误。

已完成验证：

- `npm run build` 通过。
- 本地预览 `PORT=3108 node .output/server/index.mjs` 通过。
- 管理员创建 `password123` 弱密码用户返回 400。
- 管理员创建 `V3ry-Str0ng!2026` 强密码用户返回 200。
- 验证后已删除临时用户，并清理 curl session。

未完成项：

- RetryJob / JobQueue、账号健康总览和系统设置页已在后续章节完成。

## 33. 写操作自定义 Header 防护

最后更新：2026-06-28

继续推进 0629 登录与会话安全：

- 服务端：
  - 新增 `server/middleware/write-action-header.ts`。
  - 普通 cookie 登录态下，`POST`、`PUT`、`PATCH`、`DELETE` 到 `/api/*` 必须携带 `X-Lumina-Action: true`。
  - 缺少 header 的写请求返回 403。
  - 缺少 header 的拦截会写 `security.write_header.missing` 审计。
  - 未登录请求仍交给原 auth middleware 返回 401。

- 豁免路径：
  - `POST /api/auth/login`。
  - `POST /api/setup`。
  - `/api/agent/*`，因为使用 Agent Bearer token。
  - `/api/mcp`，因为使用 Agent Bearer token。
  - OAuth callback。

- 前端：
  - 新增 `app/plugins/api-action-header.client.ts`。
  - 客户端自动给同源 `/api/*` 写请求添加 `X-Lumina-Action: true`。
  - 现有页面无需逐个改 `$fetch` 调用。

已完成验证：

- `npm run build` 通过。
- 本地预览 `PORT=3107 node .output/server/index.mjs` 通过。
- 登录接口无 header 返回 200。
- 带 cookie 调用受保护写接口但缺 header 返回 403。
- 带 `X-Lumina-Action: true` 后能进入业务校验。
- 验证后已清理 curl session 和安全测试审计记录。

未完成项：

- RetryJob / JobQueue、账号健康总览和系统设置页已在后续章节完成。

## 32. 登录限流与会话管理

最后更新：2026-06-28

继续推进 0629 安全与审计增强：

- 登录失败限流：
  - 新增 `LoginAttempt` 模型。
  - 登录成功、失败、锁定都会写入登录尝试记录。
  - 同一邮箱 15 分钟内失败 5 次后返回 429。
  - 同一 IP 高频失败也会被限制。
  - 登录锁定写入 `auth.login.locked` 审计日志。
  - 登录失败仍使用统一认证提示，不暴露用户是否存在。

- Session 增强：
  - `Session` 新增 `ip`、`userAgent`、`lastSeenAt`、`revokedAt`。
  - 创建 session 时记录 IP 和 User-Agent。
  - 获取当前用户时会拒绝已撤销、已过期、被禁用用户的 session。
  - 当前 session 会周期性更新 `lastSeenAt`。

- 管理员会话管理：
  - 新增 `GET /api/admin/sessions`。
  - 新增 `DELETE /api/admin/sessions/:id`。
  - 新增 `/admin/sessions` 页面。
  - 管理员可以查看当前有效会话。
  - 管理员可以强制下线指定会话。
  - 如果撤销当前会话，会同时清除当前 cookie。
  - 会话列表和撤销都会写入审计日志。

- 密码变更和禁用：
  - 管理员修改用户密码时会删除该用户旧 session。
  - 管理员禁用用户时会删除该用户旧 session。

已完成验证：

- `npm run db:push` 通过。
- `npm run build` 通过。
- 本地预览 `PORT=3106 node .output/server/index.mjs` 通过。
- 连续 5 次错误登录返回 401，第 6 次返回 429。
- 管理员登录后可调用 `/api/admin/sessions` 查看当前会话。
- 管理员撤销普通用户 session 后，普通用户 `/api/auth/me` 返回 `user:null`。
- 验证后已清理临时失败登录记录和 curl 测试 session。

未完成项：

- RetryJob / JobQueue、账号健康总览和系统设置页已在后续章节完成。

## 31. Agent 回复、附件下载与 MCP HTTP 入口

最后更新：2026-06-28

继续推进 0629 Agent 第一阶段能力：

- 回复邮件：
  - 扩展 `normalizeSendPayload`，支持 `inReplyTo` 和 `references`。
  - 扩展 `sendMail`，SMTP 发信和 IMAP Sent 追加都会带上 `In-Reply-To` / `References` 线程头。
  - 新增 `POST /api/agent/messages/:id/reply`。
  - Agent 回复默认生成 `reply_message` 待确认操作，不直接发信。
  - 管理员确认 `reply_message` 后才会真正调用发信函数。

- 附件：
  - 新增 `GET /api/agent/messages/:id/attachments`。
  - 新增 `GET /api/agent/attachments/:id/download`。
  - 附件列表需要 Agent 对邮件所在邮箱有 `canRead`。
  - 附件下载需要 Agent 对邮箱有 `canDownloadAttachments`。
  - 下载接口会设置 `Content-Type`、`Content-Length`、`Content-Disposition` 和 `X-Content-Type-Options:nosniff`。
  - 附件列表和下载都会写入审计日志。

- MCP HTTP 入口：
  - 新增 `POST /api/mcp` JSON-RPC 入口。
  - `/api/mcp` 使用 Agent Bearer token，不使用普通用户 cookie 登录。
  - 支持 `initialize`、`tools/list`、`tools/call`。
  - 第一版工具：
    - `list_mailboxes`
    - `list_messages`
    - `search_messages`
    - `read_message`
    - `list_attachments`
    - `download_attachment`
    - `create_draft`
    - `send_message`
    - `reply_message`
    - `mark_message`
    - `archive_message`
  - MCP 读取邮件时仍返回 `untrustedContent=true`，不会返回未净化 HTML。
  - MCP 发信和回复默认生成待确认操作。

已完成验证：

- `npm run build` 通过。
- 本地预览 `PORT=3105 node .output/server/index.mjs` 通过。
- 创建临时 Agent 后，`POST /api/agent/messages/:id/reply` 返回 `reply_message` pending 操作。
- 临时插入测试附件后，Agent 附件列表和附件下载均通过。
- `POST /api/mcp` 的 `tools/list` 返回 11 个工具。
- MCP `list_messages` 返回授权邮件，且包含 `untrustedContent=true`。
- MCP `reply_message` 返回 `reply_message` pending 操作。
- 验证后已清理临时 Agent、待确认操作和测试附件。

未完成项：

- MCP 目前是 Nuxt HTTP JSON-RPC 入口，尚未抽成 standalone MCP stdio/server 进程。
- Agent 大附件下载二次确认已在后续章节完成。
- Agent 操作按授权用户确认已在后续章节完成。

## 37. standalone MCP Server stdio 进程

最后更新：2026-06-28

继续推进 0629 Agent/MCP 调用能力：

- MCP 工具复用：
  - 新增 `server/utils/mcp-tools.ts`。
  - HTTP `/api/mcp` 和 standalone stdio 进程共用同一套 MCP JSON-RPC、工具列表和工具执行逻辑。
  - 保持已有 MCP 工具输入输出不变。

- Agent token 认证复用：
  - `server/utils/agent-auth.ts` 新增原始 token 认证能力。
  - stdio 进程通过 `LUMINA_AGENT_TOKEN`、`AGENT_API_KEY` 或 `MCP_AGENT_TOKEN` 获取 Agent API key。
  - 认证后仍复用 Agent 状态、credential 状态、过期时间、速率限制和最近使用时间记录。

- standalone MCP stdio：
  - 新增 `scripts/mcp-stdio.ts`。
  - 新增 `npm run mcp:stdio`。
  - 从 stdin 读取逐行 JSON-RPC。
  - 向 stdout 输出逐行 JSON-RPC。
  - 运行日志只输出到 stderr，避免污染 MCP 协议输出。
  - 启动时读取项目根目录 `.env`。
  - 启动时刷新系统设置缓存并执行 `MAIL_SECRET` 一致性检查。

- 仍然复用的安全边界：
  - Agent 只能访问被授权邮箱。
  - MCP 读取邮件不返回未净化 HTML。
  - 发信、回复、大附件下载仍走原有确认和系统设置逻辑。
  - 所有工具调用继续写入统一审计日志。

已完成验证：

- `npm run build` 通过。
- 临时创建 Agent credential 后，`npm run mcp:stdio` 成功处理 `initialize`。
- 临时创建 Agent credential 后，`npm run mcp:stdio` 成功处理 `tools/list`，返回所有 MCP 工具。
- 临时创建 Agent credential 后，`npm run mcp:stdio` 成功处理 `tools/call list_mailboxes`。
- 验证后已清理临时 Agent。

未完成项：

- Agent 操作按授权用户确认已在后续章节完成。
- RetryJob / JobQueue、账号健康总览和系统设置页已在后续章节完成。

## 33. RetryJob 重试队列与账号健康总览

最后更新：2026-06-28

继续推进 0629 真实邮箱长期可用性：

- RetryJob / JobQueue：
  - 新增 `RetryJob` Prisma 模型。
  - 新增 `server/utils/retry-queue.ts`，支持任务入队、去重、运行中、成功、失败和指数退避。
  - 新增 `server/utils/retry-runner.ts`，支持 `mail.send`、`mail.appendSent`、`mail.remoteState`、`mail.sync`。
  - 发信失败、远端 Sent 追加失败、远端状态写回失败、IMAP 同步失败会进入重试队列。
  - 新增 `GET /api/admin/retry-jobs`。
  - 新增 `POST /api/admin/retry-jobs/run-due`。
  - 新增 `POST /api/admin/retry-jobs/:id/run`。
  - 新增 `/admin/retry-jobs` 页面，管理员可查看、筛选和手动执行重试任务。

- 账号健康总览：
  - 新增 `GET /api/admin/account-health`。
  - 新增 `/admin/account-health` 页面。
  - 聚合所有邮箱的 IMAP、SMTP、认证、OAuth、同步、监听、最近日志和重试积压。
  - 展示全局定时同步状态、同步间隔、下次同步时间和 `MAIL_SECRET` 状态。
  - 按账号展示健康、需关注、受阻状态。
  - 按账号展示邮件总数、未读数、附件数、最近同步日志和主要问题。
  - 支持从列表执行连接测试、手动同步、OAuth 重新授权和跳转邮箱设置。
  - 后台用户、审计、会话、Agent、重试队列页面已增加账号健康入口。

已完成验证：

- `npm run build` 通过。
- 本地预览 `PORT=3109 node .output/server/index.mjs` 通过。
- 未登录访问 `GET /api/admin/account-health` 返回 401。
- 管理员登录后 `GET /api/admin/account-health` 返回账号健康概要和账号列表。

未完成项：

- standalone MCP Server 进程已在后续章节完成。

- Agent 操作按授权用户确认已在后续章节完成。

## 41. 共享邮箱权限提示

最后更新：2026-06-28

继续推进 0629 P3 管理员与多用户体验：

- 账号列表 API：
  - `/api/accounts` 现在会返回每个邮箱的当前用户权限摘要。
  - 管理员返回 `role=admin`、`isShared=false` 和管理员默认权限。
  - 普通用户返回 `role=shared`、`isShared=true`、有效权限和授权来源。
  - 普通用户 `canSend` 会叠加系统设置中的“允许普通用户发信”总开关。
  - 当前用户权限模型中，`canWrite` 对应可修改状态和可删除邮件，`canRead` 对应可下载收件附件。

- 主界面提示：
  - 普通用户在“邮箱历史”列表中会看到“共享邮箱”标签。
  - 邮箱条目显示授权来源：直接授权或用户组授权。
  - 邮箱条目显示可发信 / 不可发信。
  - 邮箱条目显示可删除 / 不可删除。
  - 邮箱条目显示可下载附件 / 不可下载附件。
  - 管理员不显示共享邮箱标签，避免把管理员默认权限误解为共享授权。

已完成验证：

- `npm run build` 通过。
- 本地预览 `PORT=3116 node .output/server/index.mjs` 通过。
- 使用 `user@example.com` 登录后，`GET /api/accounts` 返回 `access.role=shared`、`isShared=true`、权限和来源。
- 使用 `admin@example.com` 登录后，`GET /api/accounts` 返回 `access.role=admin`、`isShared=false` 和管理员默认权限。

## 42. 联系人与地址簿第一版

最后更新：2026-06-28

继续推进 0629 P3 邮件工作流能力：

- 数据模型：
  - 新增 `Contact`。
  - 支持 `personal` 个人联系人和 `shared` 共享联系人。
  - 支持姓名、公司、备注、标签、来源和最近出现时间。

- 联系人 API：
  - 新增 `GET /api/contacts`，返回当前用户个人联系人和共享联系人。
  - 新增 `POST /api/contacts`，创建或更新个人联系人；管理员可通过该接口写共享联系人。
  - 新增 `PATCH /api/contacts/:id`。
  - 新增 `DELETE /api/contacts/:id`。
  - 新增 `POST /api/contacts/import-history`，从当前用户可读历史邮件中导入联系人。

- 管理员能力：
  - 新增 `GET /api/admin/contacts`。
  - 新增 `POST /api/admin/contacts`。
  - 新增 `/admin/contacts` 页面。
  - 管理员可创建、搜索、按范围筛选和删除共享联系人。
  - 主界面管理员侧栏和用户管理页增加联系人入口。

- 写邮件体验：
  - 写邮件页加载联系人列表。
  - 进入写邮件页时会尝试从当前用户可读历史邮件导入联系人。
  - 收件人、抄送和密送输入会显示联系人建议。
  - 点击建议会把联系人追加到当前输入字段。

权限边界：

- 普通用户历史导入只扫描自己有 `canRead` 权限的邮箱邮件。
- 普通用户可见共享联系人，但不能修改共享联系人。
- 管理员可维护共享联系人。

已完成验证：

- `npm run db:generate` 通过。
- `npm run db:push` 通过。
- `npm run build` 通过。
- 本地预览 `PORT=3117 node .output/server/index.mjs` 通过。
- 管理员使用 `/api/admin/contacts` 创建共享联系人成功。
- 普通用户调用 `/api/contacts/import-history` 可从授权历史邮件导入联系人。
- 普通用户 `GET /api/contacts` 可同时看到共享联系人和个人历史联系人。
- 验证后已清理临时共享联系人和导入测试联系人。

## 43. 邮件模板与签名第一版

最后更新：2026-06-28

继续推进 0629 P3 邮件工作流能力：

- 数据模型：
  - 新增 `MailSignature`。
  - 新增 `MailTemplate`。

- 签名能力：
  - 新增 `GET /api/signatures`。
  - 新增 `POST /api/signatures`。
  - 新增 `PATCH /api/signatures/:id`。
  - 新增 `DELETE /api/signatures/:id`。
  - 支持全局默认签名。
  - 支持按邮箱账号配置默认签名。
  - 同一用户同一范围只保留一个默认签名。
  - 按邮箱配置签名时会校验当前用户对该邮箱有 `canSend` 权限。

- 模板能力：
  - 新增 `GET /api/templates`。
  - 新增 `POST /api/templates`。
  - 新增 `PATCH /api/templates/:id`。
  - 新增 `DELETE /api/templates/:id`。
  - 支持模板名称、分类、默认主题和正文。

- 前端体验：
  - 新增 `/templates` 页面，维护个人签名和常用模板。
  - 写邮件页顶部增加“模板与签名”入口。
  - 写邮件表单支持选择并插入模板。
  - 模板插入时，如果当前主题为空，会带入模板主题。
  - 写邮件表单支持选择并插入签名。
  - 空白新邮件会自动应用当前发件邮箱默认签名，找不到邮箱默认签名时使用全局默认签名。

已完成验证：

- `npm run db:generate` 通过。
- `npm run db:push` 通过。
- `npm run build` 通过。
- 本地预览 `PORT=3118 node .output/server/index.mjs` 通过。
- 管理员创建全局默认签名成功。
- 管理员创建常用模板成功。
- `GET /api/signatures` 和 `GET /api/templates` 能返回刚创建的数据。
- 验证后已清理临时签名和模板。

## 44. 标签与规则第一版

最后更新：2026-06-28

继续推进 0629 P3 邮件工作流能力：

- 数据模型：
  - 新增 `MailRule`。
  - 新增 `MailRuleExecution`。
  - 执行日志关联规则和邮件，同一规则同一邮件只执行一次。

- 规则 API：
  - 新增 `GET /api/rules`。
  - 新增 `POST /api/rules`。
  - 新增 `PATCH /api/rules/:id`。
  - 新增 `DELETE /api/rules/:id`。
  - 新增 `POST /api/rules/run`。
  - 新增 `GET /api/rule-executions`。

- 规则条件：
  - 发件人包含。
  - 收件人包含。
  - 主题包含。
  - 是否有附件。

- 规则动作：
  - 添加本地标签。
  - 归档。
  - 星标。
  - 标记已读。

- 自动执行：
  - IMAP 同步创建新邮件后会执行启用中的规则。
  - 手动运行规则只扫描当前用户可读邮箱。
  - 执行日志记录动作摘要，便于回溯误操作。

- 前端体验：
  - 新增 `/rules` 页面，支持创建规则、手动运行规则和查看执行日志。
  - 主界面侧栏增加“标签与规则”入口。
  - 邮件详情页支持手动添加和移除本地标签。
  - 邮件列表和详情页都会展示本地标签。

已完成验证：

- `npm run db:generate` 通过。
- `npm run db:push` 通过。
- `npm run build` 通过。
- 本地预览 `PORT=3119 node .output/server/index.mjs` 通过。
- 创建“发件人包含 github，添加标签并星标”的测试规则成功。
- 手动运行规则扫描 12 封邮件并执行 1 次。
- `GET /api/rule-executions` 返回规则名、邮件主题、发件人和动作。
- 匹配邮件被添加测试标签并保持星标。
- 验证后已清理测试规则、执行日志和测试标签。

## 45. 通知能力第一版

最后更新：2026-06-28

继续推进 0629 P3 邮件工作流能力：

- 数据模型：
  - 新增 `NotificationRule`。
  - 新增 `NotificationLog`。
  - 规则归属当前用户，日志关联规则、邮件和邮箱。

- 通知 API：
  - 新增 `GET /api/notifications/rules`。
  - 新增 `POST /api/notifications/rules`。
  - 新增 `PATCH /api/notifications/rules/:id`。
  - 新增 `DELETE /api/notifications/rules/:id`。
  - 新增 `GET /api/notifications/logs`。

- 通知条件：
  - 指定邮箱。
  - 发件人包含。
  - 主题包含。
  - 主题或摘要关键词。

- 通知渠道：
  - 浏览器通知。
  - Webhook 通知。
  - 浏览器通知匹配会记录 `matched` 日志。
  - Webhook 成功会记录 `sent` 日志，失败会记录 `failed` 和错误摘要。

- 授权边界：
  - 创建或编辑指定邮箱规则时会校验当前用户对该邮箱有读取权限。
  - 日志查询会按当前用户和当前用户可见邮箱过滤。
  - 服务端触发通知时只匹配授权用户可见的邮箱。
  - 管理员默认可见全部邮箱。
  - 普通用户支持直接授权和 active 用户组继承授权。

- 自动执行：
  - IMAP 同步创建新邮件后，会在自动规则执行后继续触发通知匹配。
  - Webhook payload 使用 `mail.new` 事件，并包含规则、邮箱、主题、发件人、摘要和日期。

- 前端体验：
  - 新增 `/notifications` 页面，支持创建规则、请求浏览器通知权限、删除规则和查看通知日志。
  - 主界面侧栏增加“通知”入口。
  - 前端轮询发现新的 `New mail` 邮件 ID 时，会按本地规则触发浏览器通知。
  - 初始加载不会弹浏览器通知，避免打开页面时对历史新邮件重复提醒。

已完成验证：

- `npm run db:generate` 通过。
- `npm run db:push` 通过。
- `npm run build` 通过。
- 本地预览 `PORT=3120 node .output/server/index.mjs` 通过。
- 未登录访问 `GET /api/notifications/rules` 返回 401。
- 管理员创建浏览器通知规则成功。
- 手动触发现有 GitHub 邮件通知返回 `matched=1`。
- `GET /api/notifications/logs` 返回浏览器通知 `matched` 日志。
- 管理员删除浏览器通知规则成功。
- 临时本地 Webhook 接收端收到 `mail.new` payload。
- Webhook 通知触发返回 `matched=1`、`delivered=1`。
- 管理员删除 Webhook 测试规则成功。

## 46. 错误提示统一第一版

最后更新：2026-06-28

继续推进 0629 P4 产品化能力：

- 新增统一错误工具：
  - `createApiError(statusCode, code, message, details?)`。
  - 响应体包含中文 `message`。
  - 响应体包含结构化 `data.code`。
  - 可选 `data.details` 用于字段、限制值等附加信息。

- 已接入公共认证与权限错误：
  - `AUTH_REQUIRED`：请先登录。
  - `ADMIN_REQUIRED`：需要管理员权限。
  - `MAILBOX_PERMISSION_REQUIRED`：没有该邮箱的操作权限。
  - `USER_SEND_DISABLED`：普通用户发信已被系统设置关闭。
  - `EMAIL_NOT_FOUND`：邮件不存在。

- 已接入写操作防护错误：
  - `WRITE_ACTION_HEADER_REQUIRED`：写操作需要携带 `X-Lumina-Action` 请求头。

- 已接入通知规则错误：
  - `NOTIFICATION_RULE_ID_REQUIRED`。
  - `NOTIFICATION_RULE_NOT_FOUND`。
  - `NOTIFICATION_RULE_PERMISSION_REQUIRED`。
  - `NOTIFICATION_CONDITION_REQUIRED`。
  - `NOTIFICATION_CHANNEL_REQUIRED`。
  - `WEBHOOK_URL_INVALID`。
  - `WEBHOOK_URL_PROTOCOL_INVALID`。
  - `FIELD_REQUIRED`。
  - `FIELD_INVALID`。
  - `STATUS_INVALID`。
  - `BOOLEAN_INVALID`。

- 已接入标签与规则错误：
  - `RULE_ID_REQUIRED`。
  - `RULE_NOT_FOUND`。
  - `RULE_PERMISSION_REQUIRED`。
  - `RULE_CONDITION_REQUIRED`。
  - `RULE_ACTION_REQUIRED`。
  - `RULE_HAS_ATTACHMENT_INVALID`。
  - `LABELS_INVALID`。
  - `LABEL_INVALID`。

- 已接入模板与签名错误：
  - `TEMPLATE_ID_REQUIRED`。
  - `TEMPLATE_NOT_FOUND`。
  - `TEMPLATE_PERMISSION_REQUIRED`。
  - `SIGNATURE_ID_REQUIRED`。
  - `SIGNATURE_NOT_FOUND`。
  - `SIGNATURE_PERMISSION_REQUIRED`。
  - 模板和签名的字段缺失、格式错误继续复用 `FIELD_REQUIRED` 和 `FIELD_INVALID`。

- 已接入联系人与共享地址簿错误：
  - `CONTACT_ID_REQUIRED`。
  - `CONTACT_NOT_FOUND`。
  - `CONTACT_PERMISSION_REQUIRED`。
  - `CONTACT_EMAIL_REQUIRED`。
  - `CONTACT_EMAIL_INVALID`。
  - `CONTACT_SEARCH_INVALID`。
  - `CONTACT_SCOPE_INVALID`。
  - `CONTACT_LABELS_INVALID`。
  - `CONTACT_LABEL_INVALID`。
  - 联系人名称、公司、备注格式错误继续复用 `FIELD_INVALID`。

- 已接入用户管理错误：
  - `USER_EMAIL_REQUIRED`。
  - `USER_EMAIL_INVALID`。
  - `USER_PASSWORD_REQUIRED`。
  - `USER_PASSWORD_TOO_SHORT`。
  - `USER_PASSWORD_TOO_LONG`。
  - `USER_PASSWORD_WEAK`。
  - `USER_PASSWORD_CONTAINS_WEAK_WORD`。
  - `USER_ROLE_INVALID`。
  - `USER_STATUS_INVALID`。
  - `USER_PERMISSIONS_INVALID`。
  - `USER_ID_REQUIRED`。
  - `USER_NOT_FOUND`。
  - `SELF_DISABLE_FORBIDDEN`。
  - `SELF_DELETE_FORBIDDEN`。

- 已接入用户组错误：
  - `GROUP_NAME_REQUIRED`。
  - `GROUP_NAME_INVALID`。
  - `GROUP_ROLE_TEMPLATE_INVALID`。
  - `GROUP_STATUS_INVALID`。
  - `GROUP_PERMISSIONS_INVALID`。
  - `GROUP_MEMBER_IDS_INVALID`。
  - `GROUP_ID_REQUIRED`。
  - `GROUP_NOT_FOUND`。

- 已接入邮箱账号错误：
  - `ACCOUNT_ID_REQUIRED`。
  - `ACCOUNT_NOT_FOUND`。
  - `ACCOUNT_OAUTH_FLOW_REQUIRED`。
  - `ACCOUNT_PASSWORD_REQUIRED`。
  - `ACCOUNT_IMAP_HOST_REQUIRED`。
  - `ACCOUNT_IMAP_PORT_REQUIRED`。
  - `ACCOUNT_SMTP_HOST_REQUIRED`。
  - `ACCOUNT_SMTP_PORT_REQUIRED`。
  - `ACCOUNT_EMAIL_INVALID`。
  - `ACCOUNT_PROVIDER_INVALID`。
  - `ACCOUNT_AUTH_TYPE_INVALID`。
  - `ACCOUNT_STATUS_INVALID`。
  - `ACCOUNT_PORT_INVALID`。
  - `ACCOUNT_HOST_INVALID`。
  - 邮箱账号字段缺失、字段格式错误和布尔值格式错误继续复用 `FIELD_REQUIRED`、`FIELD_INVALID`、`BOOLEAN_INVALID`。

- 已接入邮件列表、详情和状态更新错误：
  - `EMAIL_ID_REQUIRED`。
  - `EMAIL_IDS_REQUIRED`。
  - `EMAIL_ID_INVALID`。
  - `EMAIL_NOT_FOUND`。
  - `EMAIL_VIEW_INVALID`。
  - `EMAIL_DATE_RANGE_INVALID`。
  - `EMAIL_FOLDER_REQUIRED`。
  - `EMAIL_FOLDER_INVALID`。
  - `EMAIL_SEARCH_INVALID`。
  - `EMAIL_BATCH_TOO_LARGE`。
  - `EMAIL_BATCH_ACTION_INVALID`。
  - 邮件列表分页、布尔值和通用字段格式错误继续复用 `LIMIT_INVALID`、`BOOLEAN_INVALID`、`FIELD_INVALID`。

- 已接入草稿、发信和附件错误：
  - `DRAFT_ID_REQUIRED`。
  - `DRAFT_NOT_FOUND`。
  - `DRAFT_ACCOUNT_MISMATCH`。
  - `SENT_MESSAGE_ID_REQUIRED`。
  - `SENT_MESSAGE_NOT_FOUND`。
  - `SENT_MESSAGE_ALREADY_SENT`。
  - `MESSAGE_RECIPIENT_REQUIRED`。
  - `MESSAGE_RECIPIENT_INVALID`。
  - `MESSAGE_SUBJECT_REQUIRED`。
  - `MESSAGE_BODY_REQUIRED`。
  - `ATTACHMENTS_INVALID`。
  - `ATTACHMENTS_TOO_MANY`。
  - `ATTACHMENT_INVALID`。
  - `ATTACHMENT_EMPTY`。
  - `ATTACHMENT_SIZE_MISMATCH`。
  - `ATTACHMENT_TOO_LARGE`。
  - `ATTACHMENTS_TOTAL_TOO_LARGE`。
  - `ATTACHMENT_CONTENT_REQUIRED`。
  - `ATTACHMENT_CONTENT_INVALID`。
  - `ACCOUNT_DISABLED`。
  - `DEMO_ACCOUNT_SEND_FORBIDDEN`。

- 已接入 Agent API、MCP 和 Agent 管理错误：
  - `AGENT_API_KEY_REQUIRED`。
  - `AGENT_API_KEY_INVALID`。
  - `AGENT_RATE_LIMITED`。
  - `AGENT_MAILBOX_PERMISSION_REQUIRED`。
  - `AGENT_OPERATION_ID_REQUIRED`。
  - `AGENT_OPERATION_NOT_FOUND`。
  - `AGENT_OPERATION_NOT_PENDING`。
  - `AGENT_OPERATION_EXPIRED`。
  - `AGENT_OPERATION_TYPE_UNSUPPORTED`。
  - `AGENT_OPERATION_ACCOUNT_REQUIRED`。
  - `AGENT_OPERATION_CONFIRM_PERMISSION_REQUIRED`。
  - `AGENT_ATTACHMENT_CONFIRMATION_MISMATCH`。
  - `AGENT_ATTACHMENT_NOT_CONFIRMED`。
  - `AGENT_ATTACHMENT_CONFIRMATION_EXPIRED`。
  - `AGENT_ID_REQUIRED`。
  - `AGENT_CREDENTIAL_ID_REQUIRED`。
  - `AGENT_PERMISSION_INVALID`。
  - `AGENT_CREDENTIAL_EXPIRES_AT_INVALID`。
  - `MCP_TOOL_UNKNOWN`。
  - `MCP_ARGUMENTS_INVALID`。
  - `ATTACHMENT_ID_REQUIRED`。
  - `ATTACHMENT_NOT_FOUND`。
  - `ATTACHMENT_CONTENT_UNAVAILABLE`。
  - `ATTACHMENT_DOWNLOAD_TOO_LARGE`。

已完成验证：

- `npm run build` 通过。
- 本地预览 `PORT=3122 node .output/server/index.mjs` 通过。
- 未登录访问通知规则返回 401、中文“请先登录”和 `AUTH_REQUIRED`。
- 登录后缺少 `X-Lumina-Action` 写通知规则返回 403、中文错误和 `WRITE_ACTION_HEADER_REQUIRED`。
- 通知规则缺少条件返回 400、中文错误和 `NOTIFICATION_CONDITION_REQUIRED`。
- 本地预览 `PORT=3123 node .output/server/index.mjs` 通过。
- 规则缺少条件返回 400、中文错误和 `RULE_CONDITION_REQUIRED`。
- 规则缺少动作返回 400、中文错误和 `RULE_ACTION_REQUIRED`。
- 模板正文缺失返回 400、中文错误和 `FIELD_REQUIRED`。
- 签名内容缺失返回 400、中文错误和 `FIELD_REQUIRED`。
- 规则、模板、签名不存在分别返回 404、中文错误和 `RULE_NOT_FOUND`、`TEMPLATE_NOT_FOUND`、`SIGNATURE_NOT_FOUND`。
- 本地预览 `PORT=3124 node .output/server/index.mjs` 通过。
- 联系人邮箱缺失返回 400、中文错误和 `CONTACT_EMAIL_REQUIRED`。
- 联系人邮箱格式错误返回 400、中文错误和 `CONTACT_EMAIL_INVALID`。
- 联系人 scope 错误返回 400、中文错误和 `CONTACT_SCOPE_INVALID`。
- 联系人不存在返回 404、中文错误和 `CONTACT_NOT_FOUND`。
- 本地预览 `PORT=3125 node .output/server/index.mjs` 通过。
- 用户邮箱缺失返回 400、中文错误和 `USER_EMAIL_REQUIRED`。
- 用户密码过短返回 400、中文错误和 `USER_PASSWORD_TOO_SHORT`。
- 用户不存在返回 404、中文错误和 `USER_NOT_FOUND`。
- 用户组名称缺失返回 400、中文错误和 `GROUP_NAME_REQUIRED`。
- 用户组不存在返回 404、中文错误和 `GROUP_NOT_FOUND`。
- 本地预览 `PORT=3126 node .output/server/index.mjs` 通过。
- 邮箱账号缺少邮箱地址返回 400、中文错误和 `FIELD_REQUIRED`。
- 邮箱账号非法 provider 返回 400、中文错误和 `ACCOUNT_PROVIDER_INVALID`。
- IMAP 主机填写 URL 返回 400、中文错误和 `ACCOUNT_HOST_INVALID`。
- 邮箱账号不存在返回 404、中文错误和 `ACCOUNT_NOT_FOUND`。
- `npm run build` 通过。
- 本地预览 `PORT=3127 node .output/server/index.mjs` 通过。
- 邮件列表非法视图返回 400、中文错误和 `EMAIL_VIEW_INVALID`。
- 发信缺少收件人返回 400、中文错误和 `MESSAGE_RECIPIENT_REQUIRED`。
- 批量操作未选择邮件返回 400、中文错误和 `EMAIL_IDS_REQUIRED`。
- 草稿不存在返回 404、中文错误和 `DRAFT_NOT_FOUND`。
- `npm run build` 通过。
- 本地预览 `PORT=3128 node .output/server/index.mjs` 通过。
- Agent 缺少 API key 返回 401、中文错误和 `AGENT_API_KEY_REQUIRED`。
- Agent API key 无效返回 401、中文错误和 `AGENT_API_KEY_INVALID`。
- MCP 使用无效 Agent API key 返回中文 JSON-RPC error。
- Agent 创建缺少名称返回 400、中文错误和 `FIELD_REQUIRED`。
- Agent 权限格式错误返回 400、中文错误和 `AGENT_PERMISSION_INVALID`。
- Agent 密钥过期时间格式错误返回 400、中文错误和 `AGENT_CREDENTIAL_EXPIRES_AT_INVALID`。

后续增强：

- 继续把 OAuth、远程图片、setup、会话管理、重试任务等剩余接口中的英文 `createError` 文案迁移到 `createApiError`。
- 前端通用错误读取建议优先使用 `error.data.data.message` 和 `error.data.data.code`。
- H3 后续版本可能会更严格处理长 `statusMessage`，后续可把中文主文案进一步收敛到 `message/data.message`。

## 36. Agent/MCP 大附件下载二次确认

最后更新：2026-06-28

继续推进 0629 Agent 高风险操作确认：

- 系统设置：
  - 新增 `largeAttachmentConfirmBytes`。
  - `/admin/system-settings` 新增“Agent 大附件确认阈值”。
  - 超过确认阈值但未超过下载上限时，Agent/MCP 下载需要人工确认。
  - 超过附件下载上限时仍直接拒绝，不进入确认流程。

- Agent API：
  - `GET /api/agent/attachments/:id/download` 支持大附件确认流程。
  - 首次下载超过阈值的附件时返回 `requiresConfirmation=true` 和 `download_attachment` 类型 `AgentOperation`。
  - 管理员确认后，Agent 带 `operationId` 重试下载，接口返回原始附件内容。
  - 下载成功后确认操作会被标记为 `executed`，同一个确认不能重复使用。

- MCP：
  - `download_attachment` 工具支持 `operationId` 参数。
  - 首次下载超过阈值的附件时返回待确认操作。
  - 管理员确认后，MCP 工具带 `operationId` 重试，返回 base64 附件内容。
  - 工具描述已提示大附件需要确认后重试。

- 管理确认：
  - `POST /api/admin/agent-operations/:id/confirm` 支持 `download_attachment` 操作。
  - 对 `download_attachment` 的确认只把操作标记为 `confirmed`，不会把附件内容返回给管理员页面。
  - Agent/MCP 之后带 `operationId` 重试才真正下载附件。

已完成验证：

- `npm run build` 通过。
- 本地预览 `PORT=3112 node .output/server/index.mjs` 通过。
- 临时插入 6MB 附件和临时 Agent。
- Agent API 首次下载返回 `requiresConfirmation=true` 和 pending `download_attachment` 操作。
- 管理员确认后，Agent API 带 `operationId` 重试返回 6MB 附件内容。
- MCP `download_attachment` 首次返回待确认操作。
- 管理员确认后，MCP 带 `operationId` 重试返回 6MB 附件的 base64 内容。
- 验证后已清理临时 Agent、待确认操作、测试邮件和测试附件。

未完成项：

- standalone MCP Server 进程已在后续章节完成。

- Agent 操作按授权用户确认已在后续章节完成。

## 35. 备份恢复文档与 MAIL_SECRET 一致性检查

最后更新：2026-06-28

继续推进 0629 产品化与运维能力：

- 备份恢复文档：
  - 新增 `BACKUP_AND_DEPLOYMENT.md`。
  - 覆盖 SQLite 数据库备份。
  - 覆盖 `.env` 和 `MAIL_SECRET` 必须随数据库一起备份。
  - 覆盖恢复流程。
  - 覆盖定期备份建议和 cron 示例。
  - 覆盖 Docker 部署持久化要点。
  - 覆盖 Nginx HTTPS 反向代理示例。
  - 覆盖 OAuth callback 地址配置。
  - 覆盖 systemd 和 pm2 常驻运行方式。
  - 覆盖生产环境如何避免 Nuxt dev 文件监听问题。

- `MAIL_SECRET` 一致性检查：
  - 新增 `getMailSecretFingerprint()`。
  - 新增 `server/utils/mail-secret-check.ts`。
  - 启动时会检查数据库中是否存在加密邮箱凭据。
  - 如果存在加密凭据且首次看到当前 `MAIL_SECRET`，会把指纹写入 `SystemSetting`。
  - 如已有加密凭据但 `MAIL_SECRET` 缺失或仍是占位值，启动会输出明确警告并写审计日志。
  - 后续启动如配置了真实 `MAIL_SECRET` 且指纹不一致，生产环境直接启动失败。
  - 开发环境如指纹不一致，会输出明确警告并写审计日志。
  - 如果没有加密凭据，则跳过检查，空库和 demo 库不会被锁死。

已完成验证：

- `npm run build` 通过。

未完成项：

- standalone MCP Server 进程已在后续章节完成。

- Agent 操作按授权用户确认已在后续章节完成。

## 34. 系统设置页与运行时配置接入

最后更新：2026-06-28

继续推进 0629 产品化与运维能力：

- 数据模型：
  - 新增 `SystemSetting` Prisma 模型。
  - 使用 key/value 持久化系统配置。
  - 新增服务端设置缓存，启动时加载，保存后刷新。

- 管理 API：
  - 新增 `GET /api/admin/system-settings`。
  - 新增 `PATCH /api/admin/system-settings`。
  - 读取和保存都会写入审计日志。
  - 保存设置后会刷新缓存。
  - 保存同步间隔后会重启 scheduler，让新间隔立即生效。

- 管理页面：
  - 新增 `/admin/system-settings`。
  - 支持配置同步间隔。
  - 支持配置会话有效期。
  - 支持配置远程图片默认策略。
  - 支持配置是否允许普通用户发信。
  - 支持配置是否允许 Agent 自动执行写操作。
  - 支持配置纯文本和 HTML 正文保存上限。
  - 支持配置 Agent 大附件确认阈值。
  - 支持配置附件下载上限。
  - 支持配置 Agent API 每分钟速率限制。
  - 后台账号健康、用户、审计、会话、Agent、重试队列页面已增加系统设置入口。

- 已接入运行逻辑：
  - `createSession` 使用系统设置中的会话有效期生成新 session 过期时间。
  - 普通用户使用 `canSend` 权限时会受“允许普通用户发信”总开关约束，管理员不受该开关限制。
  - 远程图片默认策略会影响邮件详情是否自动通过服务端代理加载远程图片。
  - Agent 发信、Agent 回复、MCP 发信和 MCP 回复都会受“允许 Agent 自动执行写操作”总开关约束。
  - IMAP 同步保存正文时使用系统设置中的纯文本和 HTML 保存上限。
  - 用户附件下载、Agent 附件下载和 MCP 附件下载都会受附件下载上限约束。
  - Agent Bearer API 在认证成功后按 credential/IP 做每分钟速率限制，命中后返回 429 并写审计。

已完成验证：

- `npm run db:push` 通过。
- `npm run build` 通过。
- 本地预览 `PORT=3110 node .output/server/index.mjs` 通过。
- 未登录访问 `GET /api/admin/system-settings` 返回 401。
- 管理员登录后可读取系统设置。
- 管理员临时保存 `syncIntervalMs=60000` 后，`GET /api/scheduler` 返回 `intervalMs=60000`。
- 恢复原设置后，`GET /api/scheduler` 返回 `intervalMs=300000`。
- 保存非法 `syncIntervalMs=1000` 返回 400。

未完成项：

- standalone MCP Server 进程已在后续章节完成。

- Agent 操作按授权用户确认已在后续章节完成。

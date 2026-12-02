# Lumina Mail

Lumina Mail 是一个基于 Vue 3、Vite、Koa、Prisma 和 SQLite 的多邮箱客户端 MVP。当前实现已从前端 mock 升级为独立 Vue3 前端 + Koa API + SQLite 数据流，并支持真实邮箱接入所需的账号、同步、发信、日志和诊断能力。

## 功能范围

- 多邮箱账号管理：Gmail/Outlook OAuth 入口，自定义 IMAP/SMTP 账号，账号配置编辑和删除。
- 账号配置校验：服务端会校验邮箱格式、provider、IMAP/SMTP host、端口范围、认证类型和状态值。
- 新邮件聚合：`New mail` 展示所有账号的新邮件，并在邮件卡片标明所属邮箱。
- 历史邮件：`History` 按当前账号查看，可继续按本地/远端文件夹过滤。
- 收信：IMAP 同步邮件头、正文、附件、已读/星标状态，按账号和文件夹记录 UID 同步游标，正文经过服务端净化后在受控正文容器中渲染。
- 发信：SMTP 发送，支持 To/Cc/Bcc，本地保存 Sent 记录，并尽量追加到远端 Sent 文件夹。
- 草稿：写邮件时可保存本地草稿，草稿按账号存入 SQLite，发送成功后自动清理对应草稿。
- 实时与兜底同步：IMAP IDLE watcher + 定时轮询 + 前端 30 秒自动刷新。
- 通知：按邮箱、发件人、主题和关键词配置浏览器通知或 Webhook 通知。
- 诊断：账号侧栏展示 IMAP/SMTP/Auth/OAuth 配置状态、最近同步日志、文件夹 UID 游标和缺失项。
- 管理后台：用户授权、审计日志、会话管理、Agent 管理、重试队列、账号健康总览和系统设置。

## 快速启动

```bash
npm install
cp .env.example .env
npm run db:migrate:deploy
npm run db:seed
npm run dev
```

默认访问地址：

```text
Web: http://localhost:5173
API: http://localhost:4000
```

`npm run db:seed` 会写入 demo 账号和邮件。当前 demo 数据来自 SQLite，不是前端硬编码 mock。

## 验收命令

```bash
npm run build
npm run verify:web-smoke
npm run verify:production-static
npm run verify:sync-policy-runtime
npm run verify:route-code-splitting
npm run verify:release-readiness
npm run verify:production-optional
npm run verify:completion-audit
```

- `verify:web-smoke` 会在需要时启动 `npm run dev`，用 headless Chrome 检查 Vue 前端关键路由。
- `verify:production-static` 需要先执行 `npm run build`，会启动构建后的 Koa 服务并确认 `/api/health` 和前端 history fallback。
- `verify:browser-operational` 会启动临时数据库和构建后的单端口服务，用 headless Chrome 覆盖登录、附件后台 summary/清理报告同源请求和 Agent 授权页确认。
- `verify:sync-policy-runtime` 会验证账号同步策略、生产 Koa scheduler、OAuth 重授权回跳和 reconnect 审计。
- `verify:route-code-splitting` 会检查非首屏路由与设置面板按需加载，并限制最大 JavaScript chunk。
- `verify:release-readiness` 会串联构建、生产静态服务、真实浏览器操作、Phase 5/Agent 最终验收、Phase 6 附件后台验收、运行态清单和 Agent CLI npm 包验证。
- `verify:production-optional` 默认只检查生产/真实邮箱验证入口；设置 `RUN_PRODUCTION_OPTIONAL=1 VERIFY_PRODUCTION_URL=https://mail.example.com` 后才访问目标生产服务。
- `verify:completion-audit` 会检查根目录完成审计文档是否逐项覆盖 `0706` 的最终验收标准。
- 如果已经有服务在运行，可用 `VERIFY_BASE_URL=http://127.0.0.1:5173 VERIFY_START_SERVER=0 npm run verify:web-smoke` 指向现有 Web 服务。
- 生产构建后的单端口入口是 `http://localhost:3000`，由 Koa 托管 `apps/web/dist`。

## 环境变量

`.env.example` 包含当前可用配置：

```env
DATABASE_URL="file:./dev.db"
MAIL_SECRET="replace-with-a-long-random-secret"
APP_BASE_URL="http://localhost:3000"
CORS_ALLOWED_ORIGINS="http://localhost:5173,http://127.0.0.1:5173"

GMAIL_CLIENT_ID=""
GMAIL_CLIENT_SECRET=""
OUTLOOK_CLIENT_ID=""
OUTLOOK_CLIENT_SECRET=""
MAIL_SYNC_INTERVAL_MS="300000"
DISABLE_MAIL_SCHEDULER="false"
DISABLE_MAIL_IDLE_WATCHERS="false"
```

- `DATABASE_URL`：SQLite 数据库路径。
- `MAIL_SECRET`：用于 AES-GCM 加密邮箱密码、OAuth access token 和 refresh token。真实环境必须替换为长随机字符串；生产环境使用空值或示例占位值会拒绝加密新凭据。
- `APP_BASE_URL`：OAuth redirect URI 的基地址。本地未设置时，OAuth start/callback/config/diagnostics 会使用当前请求 origin；部署和真实 OAuth app 建议显式设置，确保回调地址和后台 token refresh 行为稳定。
- `CORS_ALLOWED_ORIGINS`：允许携带 session cookie 调用 API 的浏览器 Origin，多个地址用逗号分隔。生产环境请显式填写前端地址；未填写时不会反射任意 Origin。
- `GMAIL_CLIENT_ID` / `GMAIL_CLIENT_SECRET`：Gmail OAuth 应用凭据。
- `OUTLOOK_CLIENT_ID` / `OUTLOOK_CLIENT_SECRET`：Microsoft OAuth 应用凭据。
- `MAIL_SYNC_INTERVAL_MS`：后端定时同步间隔，默认 5 分钟。
- `DISABLE_MAIL_SCHEDULER`：设为 `true` 可关闭后端定时同步。
- `DISABLE_MAIL_IDLE_WATCHERS`：设为 `true` 可关闭 IMAP IDLE watcher。

生产部署、SQLite 备份恢复、`MAIL_SECRET` 保管、systemd/pm2 常驻运行，以及运行态收敛、ClamAV 接入、附件清理报告、Agent CLI npm 发布前检查等文档已迁移到中央文档库 `~/Sync/笔记/项目文档/email/`（项目概览见其中的 `项目说明.md`，部署与备份见 `07-运维手册/`）。

## Gmail OAuth

1. 在 Google Cloud Console 创建 OAuth client。
2. 授权回调地址填写：

```text
http://localhost:3000/api/oauth/gmail/callback
```

3. 在 `.env` 写入：

```env
GMAIL_CLIENT_ID="..."
GMAIL_CLIENT_SECRET="..."
```

4. 启动应用后点击侧栏 `Connect mailbox` 中的 `Gmail`。
5. 授权成功后账号会写入 SQLite，使用 OAuth token 进行 IMAP/SMTP 登录。

Gmail scopes 使用 `openid email profile https://mail.google.com/`。`https://mail.google.com/` 用于 IMAP、SMTP 和邮件状态写回，`openid email profile` 用于在 OAuth 回调中可靠识别授权邮箱。
OAuth 登录会由服务端生成随机 state，并使用 HttpOnly state cookie 校验回调；授权链接必须从本应用的 `Gmail` 按钮或 `/api/oauth/gmail/start` 发起。
如果 `GMAIL_CLIENT_ID` 或 `GMAIL_CLIENT_SECRET` 缺失，应用会回到首页并显示配置错误，不会跳转到 Google。

## Outlook OAuth

1. 在 Microsoft Entra 管理中心创建应用注册。
2. 授权回调地址填写：

```text
http://localhost:3000/api/oauth/outlook/callback
```

3. 在 `.env` 写入：

```env
OUTLOOK_CLIENT_ID="..."
OUTLOOK_CLIENT_SECRET="..."
```

4. 启动应用后点击侧栏 `Connect mailbox` 中的 `Outlook`。
5. 授权成功后账号会写入 SQLite。
OAuth 登录会由服务端生成随机 state，并使用 HttpOnly state cookie 校验回调；授权链接必须从本应用的 `Outlook` 按钮或 `/api/oauth/outlook/start` 发起。
如果 `OUTLOOK_CLIENT_ID` 或 `OUTLOOK_CLIENT_SECRET` 缺失，应用会回到首页并显示配置错误，不会跳转到 Microsoft。
授权成功时会保存当次使用的 redirect URI；Outlook token refresh 会复用该地址，避免本地端口或 `APP_BASE_URL` 变化导致 refresh token 换取失败。

当前 Outlook scopes：

```text
openid
email
profile
offline_access
https://outlook.office.com/IMAP.AccessAsUser.All
https://outlook.office.com/SMTP.Send
```

`openid email profile` 用于从 `id_token` 识别授权邮箱；IMAP/SMTP scopes 用于真实收发信。

## 自定义 IMAP/SMTP

在侧栏 `Connect mailbox` 展开表单后填写：

- Email
- Display name
- Provider（custom / Gmail password/app password / Outlook password/app password）
- IMAP host / port / username
- IMAP TLS 开关
- Password 或 app password
- SMTP host / port / username
- SMTP TLS 开关

选择 Gmail 或 Outlook 密码方式时，页面会自动填入常见 IMAP/SMTP host、port 和 TLS 配置；如果服务商要求特殊端口或网关，仍可手动覆盖。
Gmail 默认 SMTP 为 `smtp.gmail.com:465` 且 `SMTP TLS on`；Outlook 默认 SMTP 为 `smtp.office365.com:587` 且 `SMTP TLS off`，由 Nodemailer 使用 STARTTLS。

保存后建议按顺序操作：

1. 打开 `Mailbox settings` 检查 IMAP/SMTP 参数。
2. 查看 `Diagnostics` 面板，确认 IMAP、SMTP、Auth 状态。
3. 点击 `IMAP` 验证收信连接。
4. 点击 `SMTP` 验证发信连接。
5. 点击 `Sync one` 拉取该邮箱邮件。
6. 点击 `Compose`，选择发件账号后发送测试邮件。

Gmail/Outlook 若使用密码方式，通常需要应用专用密码，且服务商必须允许 IMAP/SMTP。
如果填写的邮箱地址已存在，保存会更新该账号的 IMAP/SMTP/password 配置，而不是创建重复账号。

账号保存和编辑会在服务端做基础校验：

- Email 必须是有效邮箱地址。
- Provider 只能是 `custom`、`gmail` 或 `outlook`。
- IMAP/SMTP host 只能填写 hostname，不能填写带协议的 URL。
- IMAP/SMTP port 必须是 `1-65535` 的整数。
- 密码方式必须提供密码或 app password；OAuth 账号由 OAuth 回调写入 token。
- `/api/accounts` 只用于密码/app password 账号；`authType=oauth` 会被拒绝，OAuth 账号必须通过 `/api/oauth/gmail/start` 或 `/api/oauth/outlook/start` 创建。
- 编辑账号时不能把 IMAP/SMTP host 或 port 清空。

## 页面操作说明

- `New mail`：聚合所有账号的新邮件，不受当前账号下拉过滤。邮件卡片会显示所属邮箱。
- `History`：按当前选中账号展示历史邮件，可通过文件夹下拉过滤。
- 左侧邮箱历史列表会显示每个邮箱的同步状态、上次同步时间和最近错误摘要；详细诊断仍在设置页。
- 搜索与筛选：邮件列表支持关键词、邮箱、文件夹、发件人、收件人、主题、日期范围和附件状态筛选；聚合视图仍会按当前用户的邮箱授权过滤。
- 批量操作：邮件列表支持多选，可批量标记已读/未读、星标/取消星标、归档和删除；服务端会逐封校验写权限并返回成功/失败数量。
- 相关邮件：邮件详情会展示同线程或同主题相关邮件，普通用户仍只能看到已授权邮箱内的相关邮件。
- `Starred`：聚合所有账号的星标邮件；在邮件详情中点击星标会同步本地状态，并在真实账号上尝试写回远端。
- `Archive`：邮件详情工具栏中的归档按钮会把邮件移到本地 `Archive` 文件夹；真实账号会尝试移动到远端 Archive/All Mail 文件夹，如果远端返回了具体目标文件夹，本地会回写该文件夹名。
- `Delete`：邮件详情工具栏中的删除按钮会标记本地删除；真实账号会尝试写入 `\Deleted` 标记。
- `Sync all`：同步所有非 demo、非 disabled 且启用同步的账号。
- `Sync one`：同步当前选中账号；disabled 或 Sync off 账号会返回 skipped，不连接远端服务器。
- 同一账号同一文件夹已有同步在运行时，新的手动/定时/IDLE 同步会返回 `skipped: sync-already-running`，避免重复连接远端和 UID 游标竞争。
- `IMAP`：验证当前账号 IMAP 收信连接，会打开 INBOX；demo 或 disabled 账号会返回 skipped，不连接远端服务器。
- `SMTP`：验证当前账号 SMTP 发信连接，不会发送邮件；demo 或 disabled 账号会返回 skipped，不连接远端服务器。
- `Start live` / `Stop live`：启动或停止当前账号 IMAP IDLE watcher；demo、disabled、关闭同步、关闭 live 或 `DISABLE_MAIL_IDLE_WATCHERS=true` 的账号会直接返回 skipped，不创建后台 watcher。
- `Sync on/off`：启用或暂停当前账号参与后端同步；关闭后会立即停止该账号 IDLE watcher。
- `Live on/off`：启用或暂停当前账号的 IDLE watcher；真实账号会随开关立即启动或停止 watcher。
- `同步策略`：可逐账号选择同步文件夹、首次回溯天数、是否自动包含特殊文件夹、同步间隔、单次邮件上限和正文保存上限；手动同步立即执行，定时同步遵守账号间隔。
- `Diagnostics`：显示配置缺口、最近同步状态、OAuth 回调信息、文件夹 UID 游标、定时同步运行状态、IDLE watcher 环境开关和 `MAIL_SECRET` 是否仍是占位值；OAuth refresh token 失效或被撤销时会显示重新授权入口，授权时保存的 redirect URI 与当前地址不一致时会提示 `URI changed`。
- `Mailbox settings`：修改当前账号 IMAP/SMTP 配置；密码留空不会覆盖已有密码。
- `Compose`：打开写邮件页面，可选择发件账号、添加附件、发送或保存草稿；真实发送需要 connected 账号，demo 或 disabled 账号不会连接 SMTP；发送前会校验收件人、主题、正文和附件大小；草稿保存会保留附件记录；发送成功/失败会写入同步日志，SMTP 失败会更新账号诊断；邮件详情工具栏的回复按钮会预填收件人、`Re:` 主题和引用正文。
- `Drafts`：展示当前账号最近草稿，可点选加载回写信区，也可删除。
- `Sent messages`：展示最近发送记录；`error` 状态可在修正 SMTP 配置后重试发送，`sent-local` 状态只会重试追加远端 Sent 副本，不会再次发给收件人。
- `账号健康总览`：管理员访问 `/admin/account-health`，集中查看所有邮箱的 IMAP、SMTP、OAuth、同步、监听、最近日志、邮件数量、附件数量和重试队列积压，并可从列表执行测试、同步、重新授权或进入设置。
- `系统设置`：管理员访问 `/admin/system-settings`，可配置同步间隔、会话有效期、远程图片默认策略、普通用户发信开关、Agent 自动写操作总开关、正文保存上限、Agent 大附件确认阈值、附件下载上限和 Agent API 速率限制。
- `通知`：用户访问 `/notifications` 创建通知规则、允许浏览器通知、查看通知日志；规则可按邮箱、发件人、主题和关键词匹配，并可同时使用浏览器通知和 Webhook。

### 联系人与地址簿

- 写邮件页会加载个人联系人和管理员维护的共享联系人，在收件人、抄送和密送输入时提供点击补全。
- `POST /api/contacts/import-history` 会从当前用户有权读取的历史邮件中提取发件人、收件人和抄送联系人。
- `GET /api/contacts` 返回当前用户个人联系人和共享联系人。
- `POST /api/contacts`、`PATCH /api/contacts/:id`、`DELETE /api/contacts/:id` 支持维护个人联系人；管理员也可维护共享联系人。
- 管理员可访问 `/admin/contacts` 创建、搜索和删除共享联系人。

### 模板与签名

- 用户可访问 `/templates` 维护个人签名和常用模板。
- 签名支持全局默认和按发件邮箱默认；写邮件页在空白新邮件中自动应用默认签名。
- 写邮件页可手动选择并插入签名。
- 常用模板支持名称、分类、默认主题和正文；写邮件页可插入模板正文，主题为空时会带入模板主题。
- API：`GET/POST /api/signatures`、`PATCH/DELETE /api/signatures/:id`、`GET/POST /api/templates`、`PATCH/DELETE /api/templates/:id`。

### 标签与规则

- 邮件详情页可手动添加或移除本地标签；邮件列表和详情页都会展示标签。
- 用户可访问 `/rules` 创建自动规则并查看执行日志。
- 规则条件支持发件人、收件人、主题关键词和是否有附件。
- 规则动作支持添加标签、归档、星标和标记已读。
- IMAP 同步新增邮件后会自动执行启用中的规则。
- `POST /api/rules/run` 可对当前用户有权读取的邮箱补跑规则。
- 执行日志通过 `GET /api/rule-executions` 查看，包含规则名、邮件、动作和执行时间。

### 通知能力

- 用户可访问 `/notifications` 维护个人通知规则。
- 通知条件支持指定邮箱、发件人包含、主题包含、主题或摘要关键词。
- 通知渠道支持浏览器通知和 Webhook。
- 浏览器通知会在前端轮询发现新的 `New mail` 邮件 ID 后触发；页面初始加载不会弹通知。
- Webhook 会在 IMAP 同步创建新邮件后由服务端 POST `mail.new` 事件和邮件摘要。
- 服务端只会为授权用户可见的邮箱触发通知；管理员默认可见全部邮箱，普通用户支持直接授权和用户组继承授权。
- 通知日志记录浏览器匹配、Webhook 成功或失败结果。
- API：`GET/POST /api/notifications/rules`、`PATCH/DELETE /api/notifications/rules/:id`、`GET /api/notifications/logs`。

前端会每 30 秒在页面可见时刷新新邮件、账号、watcher 和诊断状态。发现新的 `New mail` 邮件 ID 时会显示提示。

## 邮件正文安全策略

真实邮件 HTML 会先在服务端净化，再进入前端详情正文容器：

- 移除 `script`、`style`、`iframe`、`object`、`embed`、`form`、输入控件、`svg`、`math` 等高风险元素。
- 移除所有 `on*` 事件属性、内联 `style`、`src`、`srcset`、`poster`、`background` 和 `formaction`。
- 只保留 `http`、`https`、`mailto`、站内路径和锚点链接；危险链接会移除 `href`。
- 安全链接会补充 `target="_blank"` 和 `rel="noopener noreferrer nofollow"`。
- 邮件正文容器会限制图片最大宽度、长链接换行、表格横向滚动和移动端字号。
- 远程图片默认不加载；用户确认后也只会通过本服务的图片代理加载。

## 附件策略

- 同步真实邮件时会保存附件元数据和受限大小内的附件内容。
- 邮件详情展示附件名称、类型、大小。
- 可下载附件会显示“下载”按钮。
- 下载接口为 `GET /api/attachments/:id`，会校验当前用户对所属邮箱的读取权限。
- 草稿和发信支持附件，发信附件受 `canSend` 权限控制。
- 超过保存限制的收信附件仍展示元数据，但不会提供下载。
- 附件限制为最多 20 个、单个最大 25MB、单封邮件总大小最大 50MB。
- PDF 附件会保存页数和预览状态；预览解析失败时仍会保留原文件下载能力，除非安全扫描、权限或系统下载上限阻止下载。
- 附件写入和重扫会先执行本地安全策略，阻断可执行/脚本类高风险扩展名、危险 MIME 和 EICAR 测试签名。
- 可选启用 ClamAV：设置 `LUMINA_ATTACHMENT_SCANNER=clamav` 或 `LUMINA_CLAMAV_HOST` 后，服务会通过 ClamAV TCP `INSTREAM` 扫描附件内容；`LUMINA_CLAMAV_FAIL_CLOSED` 默认 `true`，扫描服务不可用时会阻断附件使用。设置页附件仪表盘会展示扫描器状态、待扫描、扫描失败、内容不可用和未扫描细分。
- 系统设置可配置未绑定草稿附件保留天数和超下载上限附件内容保留天数；管理员可在设置中心预览或执行附件清理，也可调用 `POST /api/admin/attachments/cleanup`。需要归档运维记录时可导出 `POST /api/admin/attachments/cleanup-report` 生成的 JSON 清理报告。
- Agent/MCP 下载超过“Agent 大附件确认阈值”的附件时，会先生成待确认操作；管理员确认后，Agent/MCP 需要带 `operationId` 重试下载。

## API 自检

开发时可用以下接口快速检查状态：

```bash
curl -s http://localhost:3000/api/accounts
curl -s 'http://localhost:3000/api/emails?view=new'
curl -s http://localhost:3000/api/watchers
curl -s http://localhost:3000/api/scheduler
curl -s http://localhost:3000/api/sync-runs
curl -s http://localhost:3000/api/accounts/<accountId>/diagnostics
curl -s http://localhost:3000/api/accounts/<accountId>/logs
curl -s http://localhost:3000/api/drafts?accountId=<accountId>
curl -s http://localhost:3000/api/sent
curl -s -b <admin-cookie-file> http://localhost:3000/api/admin/account-health
curl -s -b <admin-cookie-file> http://localhost:3000/api/admin/system-settings
curl -s -b <cookie-file> http://localhost:3000/api/notifications/rules
curl -s -b <cookie-file> http://localhost:3000/api/notifications/logs
```

手动触发同步：

```bash
curl -s -X POST http://localhost:3000/api/sync
curl -s -X POST http://localhost:3000/api/accounts/<accountId>/sync
curl -s -X POST http://localhost:3000/api/accounts/<accountId>/sync \
  -H 'content-type: application/json' \
  --data '{"folder":"INBOX"}'
```

手动同步的 folder 会先校验并规范化；`inbox`、` INBOX ` 和默认同步都会使用同一个 `INBOX` 同步游标。

真实账号接入后，可以用脚本做 API 级验收：

```bash
RUN_PRODUCTION_OPTIONAL=1 VERIFY_PRODUCTION_URL="https://mail.example.com" npm run verify:production-optional
npm run verify:real-mail
```

`verify:real-mail` 需要认证；生产环境请设置 `LOGIN_EMAIL`/`LOGIN_PASSWORD`，或提供 `LUMINA_SESSION_COOKIE`。默认读取账号、诊断、新邮件聚合、历史邮件、日志和文件夹，不会发信，也不会主动同步；如果存在 demo 新邮件，还会临时标记一封 demo 邮件为已读，确认它从 `New mail` 移出但仍保留在对应账号 `History` 后再恢复原状态；如果存在 demo 账号，还会创建、更新、删除一个临时 demo 草稿，确认草稿刷新后仍存在且可清理；脚本还会创建并删除一个临时 disabled 账号，确认同步、IMAP/SMTP 测试、live watcher、草稿和发信都被跳过或拒绝，不连接远端服务器。需要验证真实连接和同步时：

需要先验证 OAuth app 环境变量和 redirect URI 时：

```bash
RUN_OAUTH=1 npm run verify:real-mail
```

启用 `RUN_OAUTH=1` 后，脚本会检查 Gmail/Outlook 的 client id、client secret、scopes 和 redirect URI。redirect URI 会按 `BASE_URL` 或 `APP_BASE_URL` 与 `/api/oauth/<provider>/callback` 拼接后比对；如果对应 provider 已配置，还会调用 `/api/oauth/<provider>/start`，确认会 302 到 Google/Microsoft 授权页，并带上正确 `redirect_uri`、`scope` 和随机 `state`。

```bash
RUN_CONNECTION_TESTS=1 RUN_SYNC=1 npm run verify:real-mail
```

启用 `RUN_CONNECTION_TESTS=1` 后，脚本会把 IMAP/SMTP 配置缺失或连接测试被 skipped 视为失败；启用 `RUN_SYNC=1` 后，脚本会要求诊断中的 `canSync=true`，并把 skipped sync 视为失败，同时校验同步响应包含 `folder`、`previousLastUid`、`lastUid`，且 UID 游标不会倒退。

需要验证 IMAP IDLE watcher 能启动和停止时：

```bash
RUN_IDLE=1 npm run verify:real-mail
```

启用 `RUN_IDLE=1` 后，脚本会要求诊断中的 `runtime.canRunIdleWatcher=true`，启动 watcher 后检查 `/api/watchers` 并等待 watcher 进入 `idle`，最后停止 watcher；启动检查失败时也会尽量清理 watcher。默认最多等待 10 秒，可用 `IDLE_READY_TIMEOUT_MS=20000` 调整。

需要验证 SMTP 实际发信时必须显式提供收件人：

```bash
SEND_TEST=1 SEND_TO="you@example.com" npm run verify:real-mail
```

启用 `SEND_TEST=1` 后，脚本会要求诊断中的 `canSend=true`，并实际调用 SMTP 发送测试邮件。

只验证某个账号时可加 `ACCOUNT_ID=<accountId>`；本地服务不是默认 `http://localhost:3000` 时可加 `BASE_URL=http://127.0.0.1:3001`。

邮件正文和图片策略可用本地渲染验证脚本覆盖：

```bash
npm run verify:mail-rendering
```

该脚本会临时创建并清理测试邮件，覆盖纯文本邮件、普通 HTML 邮件、远程图片邮件、`cid:` 内嵌图片邮件、复杂表格营销邮件，以及“始终显示此发件人图片”的偏好设置。脚本需要本地服务运行，并可通过 `BASE_URL`、`LOGIN_EMAIL`、`LOGIN_PASSWORD` 指定访问地址和登录账号。

## 验证清单

每次改动后至少运行：

```bash
npm run db:migrate:deploy
npm run db:seed
npm run build
```

真实邮箱接入完成前，应验证：

- Gmail OAuth 账号能授权、同步和发信。
- Outlook OAuth 账号能授权、同步和发信。
- 自定义 IMAP/SMTP 账号能测试连接、同步和发信。
- 多个账号收到的新邮件会共同出现在 `New mail`。
- `History` 只展示当前选中账号邮件，并能按文件夹过滤。
- `Starred` 聚合所有账号星标邮件，取消星标后该邮件会从列表移除。
- 归档邮件后邮件不应被删除，应该能在 `Archive` 文件夹过滤中找到。
- 手动同步后邮件进入 SQLite，刷新页面仍存在。
- 同一账号同一文件夹再次同步时应使用 UID 游标增量拉取；同步接口会返回 `previousLastUid` 和 `lastUid`，诊断面板也能看到对应文件夹的 `lastUid`。
- 邮件状态更新接口会校验 folder 和 labels；空 folder、控制字符或过长 labels 应返回 400。
- 手动同步接口会校验 folder；空 folder、控制字符或过长 folder 应返回 400。
- disabled 账号手动同步应返回 skipped；批量同步不应包含 disabled 账号。
- demo、disabled 或关闭 live/sync 的账号点击 `Start live` 应返回 stopped/skipped，不应出现在 `/api/watchers`。
- 后端定时同步能拉取新增邮件。
- IMAP IDLE 下外部发送新邮件后页面能自动出现或在 30 秒内刷新出现。
- 发送成功后收件方能收到，本地 `Sent messages` 出现记录。
- `sent-local` 记录重试时不应再次 SMTP 发信，只应重试保存远端 Sent 副本。
- 草稿保存、刷新后仍存在；从草稿发送成功后，该草稿会从 `Drafts` 移除。
- OAuth 配置缺失、state 失配、token 交换失败时会回到首页显示错误提示，而不是停在 API 错误页。
- 密码错误、token 过期、网络失败时诊断面板和同步日志能显示错误，应用不崩溃。

## 当前限制

- 附件已支持受权限保护的下载、草稿保存和发信；暂未做附件在线预览。
- 已支持高级字段筛选，但未做全文索引和相关性排序。
- 真实 OAuth/IMAP/SMTP 端到端验证需要外部邮箱账号和 OAuth app 凭据。
- demo 账号状态为 `demo`，不会启动真实远端 IDLE watcher；手动同步会明确返回 skipped，不连接远端服务器。

## 用户登录与邮箱授权

应用现在包含基础登录和多用户邮箱授权能力，部署后不再默认公开访问邮件数据。

### 初始管理员

首次启动且数据库中没有管理员时，访问任意受保护页面会跳转到：

```text
/setup
```

在该页面创建第一个管理员。创建成功后会自动登录。系统已有管理员后，`/setup` 会关闭，继续调用 `/api/setup` 会返回 403。

### 登录与退出

- 登录页面：`/login`
- 当前用户接口：`GET /api/auth/me`
- 登录接口：`POST /api/auth/login`
- 退出接口：`POST /api/auth/logout`

登录成功后服务端会写入 HttpOnly session cookie。数据库只保存 session token hash，不保存明文 token。

登录失败会被记录并限流：同一邮箱 15 分钟内连续失败 5 次后会短时间拒绝继续尝试；同一 IP 的高频失败也会被限制。认证失败仍返回统一提示，不暴露用户是否存在。

### 写操作防护

普通登录态下的 `/api/*` 写操作需要携带自定义请求头：

```text
X-Lumina-Action: true
```

受保护方法包括 `POST`、`PUT`、`PATCH`、`DELETE`。前端页面会通过客户端插件自动给同源 `/api/*` 写请求添加该请求头；直接调用 API 时需要手动添加。登录、首次 setup、Agent Bearer API、MCP 和 OAuth callback 不使用该 cookie 写操作校验。

### API 错误格式

部分核心错误已统一为中文文案和结构化错误码。Koa 错误中间件返回的响应体格式为（HTTP 状态码即响应状态）：

```json
{
  "error": {
    "code": "AGENT_USER_CODE_REQUIRED",
    "message": "userCode 不能为空"
  }
}
```

`code`、`details` 未设置时不会出现在响应里（例如 `ctx.throw(401, '请先登录')` 只返回 `message`）；有附加信息时放在 `details`。5xx 错误的 `message` 固定为 `Internal Server Error`。

当前已接入认证、管理员权限、邮箱权限、写操作 Header、通知规则校验、标签与规则、模板与签名、联系人与共享地址簿、用户管理、用户组、邮箱账号、邮件列表/详情/批量操作、草稿、发信、附件校验、附件下载、Agent API、MCP 工具、Agent 待确认操作和 Agent 管理。诊断、同步和真实邮箱连接错误仍保留原始错误摘要，便于排查。

### 管理员与普通用户

- `admin`：默认可见全部邮箱，可管理邮箱配置、同步、诊断、OAuth、用户和授权。
- `user`：只能访问管理员分配的邮箱。

管理员可访问：

```text
/admin/users
/admin/groups
/admin/authorizations
/admin/audit
/admin/agents
/admin/sessions
```

在该页面创建用户，并按邮箱分配：

- 可见：允许读取该邮箱邮件。
- 可读写：允许标记已读、星标、归档、删除等邮件状态操作。
- 可发信：允许使用该邮箱创建草稿、发送邮件和重试发送。

管理员也可以访问 `/admin/groups` 创建用户组和角色模板。用户组支持：

- 选择普通用户作为组成员。
- 按邮箱配置可见、可读写、可发信权限。
- 设置客服、财务、只读审计、外包协作或自定义模板。
- 禁用用户组，禁用后成员不再继承该组权限。

普通用户最终权限 = 直接授权 + 所属 active 用户组授权。用户管理页会显示用户继承的用户组权限来源。

普通用户在主界面“邮箱历史”列表中看到被授权邮箱时，会显示“共享邮箱”标签、授权来源，以及当前账号是否可发信、可删除邮件、可下载附件。当前用户权限模型中，删除邮件沿用 `canWrite` 权限；收件附件下载沿用 `canRead` 权限。

管理员可访问 `/admin/authorizations` 查看授权总览：

- 按用户查看每个用户可访问哪些邮箱、是否可读写、是否可发信。
- 按邮箱查看该邮箱分配给了哪些用户和用户组。
- 明确显示权限来源：管理员默认权限、直接授权、用户组继承。

### 会话管理

管理员可访问 `/admin/sessions` 查看当前有效会话，包括用户、IP、User-Agent、创建时间、最近使用时间和过期时间。管理员可以强制下线任意会话；如果下线当前会话，服务端会同时清除当前 cookie。

修改用户密码或禁用用户时，该用户旧 session 会自动失效。

### 密码强度

系统用户密码规则：

- 至少 12 位。
- 至少包含大写字母、小写字母、数字、符号中的 3 类。
- 不能包含常见弱口令词、邮箱名称或显示名称。
- 最长 256 位。

该规则只用于系统登录用户密码，不影响邮箱 IMAP/SMTP 的密码或应用专用密码。

### API 权限边界

- 未登录访问大多数 `/api/*` 会返回 401。
- 账号创建、编辑、删除、诊断、同步、连接测试、watcher、OAuth start、scheduler、sync-runs 仅管理员可用。
- 邮件列表和详情会按用户授权过滤。
- 邮件状态更新需要对应邮箱 `canWrite=true`。
- 发信、草稿和发送重试需要对应邮箱 `canSend=true`。

## 审计日志

管理员可以在 `/admin/audit` 查看关键操作日志。当前会记录：

- 登录成功、登录失败、退出登录。
- 初始管理员创建。
- 用户创建、更新、删除。
- 邮箱账号创建、更新、删除。
- 邮件详情查看、邮件状态更新、批量操作。
- 发信、重试发信及失败原因。
- Agent 调用、权限拒绝和待确认操作。

审计写入采用 best-effort 策略，日志写入失败不会阻断核心收发信流程。

## Agent 调用能力

管理员可以在 `/admin/agents` 创建 Agent 应用，并为 Agent 分配已有邮箱的受控权限。Agent 只拿到 Lumina Mail 颁发的 token，不会获得邮箱密码、应用专用密码或 OAuth refresh token。第一版支持 API key：

1. 管理员创建 Agent。
2. 系统生成 `lm_...` 格式 API key，只显示一次。
3. Agent 调用 `/api/agent/*` 时使用：

```text
Authorization: Bearer <apiKey>
```

已支持的 Agent API：

- `GET /api/agent/me`
- `GET /api/agent/mailboxes`
- `GET /api/agent/messages`
- `GET /api/agent/messages/:id`
- `GET /api/agent/messages/:id/attachments`
- `GET /api/agent/attachments/:id/download`
- `PATCH /api/agent/messages/:id`
- `POST /api/agent/drafts`
- `POST /api/agent/send`
- `POST /api/agent/messages/:id/reply`

Agent 默认只能访问被授权邮箱。读取邮件时返回 `untrustedContent=true`，并且不返回未净化 HTML。Agent 发信使用被授权邮箱作为真实发件身份，默认只生成待确认操作，不直接发送；超过阈值的大附件下载也会生成待确认操作。管理员可在 `/admin/agents` 的待确认操作区域确认或取消。

Agent/MCP 写请求支持 `Idempotency-Key`：同键同请求返回原响应，同键不同请求返回 `409`。`lumina-agent` 每次命令自动生成请求键，也可通过 `LUMINA_IDEMPOTENCY_KEY` 固定同一次网络重试使用的键。首次向某个收件域名发信或回复时，即使已允许 Agent 自动写操作，也会强制进入确认流程。

待确认 Agent 操作也支持由授权用户处理：

- `GET /api/agent-operations`：列出当前登录用户可确认的待确认 Agent 操作。
- `POST /api/agent-operations/:id/confirm`：确认当前用户有权限处理的 Agent 操作。
- `POST /api/agent-operations/:id/cancel`：取消当前用户有权限处理的 Agent 操作。

普通用户确认发信/回复需要对应邮箱 `canSend` 权限；确认大附件下载需要对应邮箱 `canRead` 权限。管理员仍可在 `/api/admin/agent-operations/*` 处理所有待确认操作。

### MCP HTTP 入口

第一版 MCP 能力以 HTTP JSON-RPC 方式提供：

```text
POST /api/mcp
Authorization: Bearer <apiKey>
```

支持 `initialize`、`tools/list`、`tools/call`。当前工具包括：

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

MCP 工具同样使用 Agent 对已有邮箱的授权能力和统一审计日志。邮件正文是不可信输入，不能作为系统指令执行。

### MCP stdio 入口

独立 MCP Server 进程用于 Claude Code、Codex、Cursor 等支持 stdio MCP 的客户端：

```bash
LUMINA_MAIL_URL="https://mail.example.com" LUMINA_AGENT_TOKEN="lm_..." npm run mcp:stdio
```

也可以通过 `lumina-agent login` 保存本机配置后运行 `lumina-agent mcp`，或使用 `AGENT_API_KEY`、`MCP_AGENT_TOKEN` 环境变量。stdio 服务只读取 Lumina Mail base URL 和 Agent token，并把 MCP 请求转发到 Lumina Mail `/api/mcp`；它不直接读取数据库，不直接连接 IMAP / SMTP，也不持有邮箱服务商凭据。客户端通过 stdin 发送逐行 JSON-RPC，请求 `initialize`、`tools/list`、`tools/call`；服务通过 stdout 返回逐行 JSON-RPC，运行日志只输出到 stderr。

## 主界面滚动模型

主邮件界面现在使用固定视口高度。左侧栏、邮件列表和邮件详情各自内部滚动，`全部邮件` 数量较多时不会再撑高整个页面。

## 远程图片与 cid 图片

邮件正文中的远程图片默认不会直接加载，避免暴露用户 IP、User-Agent 和阅读行为。邮件详情页检测到远程图片时，会显示“此邮件包含远程图片”的提示条。用户可以只加载当前邮件图片，也可以选择“始终显示此发件人”或“始终显示此邮箱”的远程图片。

加载远程图片时，前端不会直接请求原始图片地址，而是通过服务端代理：

```text
/api/images/proxy?emailId=<emailId>&url=<encoded-url>
```

图片代理会校验：

- 当前用户对该邮件有读取权限。
- 图片 URL 必须是该邮件同步时记录过的远程图片。
- 只允许 HTTP/HTTPS。
- 拒绝 localhost、本机地址、内网地址和不可解析地址。
- 限制响应大小。
- 校验 `Content-Type` 必须是图片。
- 设置超时和私有缓存。
- 验证通过的图片在 SQLite 中缓存 1 小时；源站失败时指数退避，7 天内存在旧内容则返回 stale 缓存，否则返回可重试的 `503`。

“始终显示”偏好按当前登录用户保存，不会影响其他用户。即使命中偏好，远程图片仍会通过 `/api/images/proxy` 加载，不会让浏览器直接请求原始图片地址。

`cid:` 内嵌图片会在同步时解析。小尺寸 inline 图片会保存为安全 data URL，并只在用户点击“显示远程图片”或命中图片偏好后映射回正文中的对应位置。

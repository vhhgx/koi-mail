# Lumina Mail 真实邮箱接入方案

## Summary

当前数据是 SQLite 中的 seed/demo 数据，不是前端硬编码 mock。前端通过 Nuxt API 读取数据库，但邮件来自 `server/utils/mail.ts` 的种子数据。下一步升级为真实多邮箱客户端：支持 Gmail/Outlook OAuth、普通 IMAP/SMTP 账号，支持手动同步、定时同步、IMAP IDLE 实时收信，并支持 SMTP 发信。

## Key Changes

- 账号接入：新增“添加邮箱”流程，支持 OAuth Gmail/Outlook 与自定义 IMAP/SMTP；账号凭据、OAuth token、SMTP 配置加密后存入 SQLite。
- 邮件同步：引入 `imapflow`、`mailparser`、`nodemailer`，实现每账号独立同步；手动同步接口、定时轮询、IMAP IDLE 实时监听三种机制并存。
- 新邮件列表：展示所有账号收到的新邮件。例如 5 个邮箱共收到 10 封新邮件，则新邮件列表展示全部 10 封，并在每封邮件旁标明所属邮箱。
- 历史邮件列表：保持当前交互，通过账号下拉切换查看某个邮箱的历史邮件。
- 数据模型：扩展 `Account`，新增 OAuth/token/同步状态字段；扩展 `Email`，保存 folder、uid、messageId、正文、收件人、状态；新增发送草稿/已发送记录和同步日志表。
- 后端 API：新增账号创建/测试连接/删除、手动同步、发送邮件、文件夹列表、邮件状态同步接口；现有列表/详情接口继续服务统一收件箱。
- 前端：新增账号管理、连接状态、同步按钮、新邮件聚合列表、实时新邮件提示、写邮件弹窗、发件账号选择、发送状态反馈。
- 实时策略：每个启用账号启动 IMAP IDLE watcher，断线后指数退避重连；同时保留 3-5 分钟定时轮询兜底，避免 IDLE 丢事件。

## UI Behavior

- 新邮件视图：默认聚合展示所有账号的新邮件，不按当前账号下拉过滤；每条邮件展示发件人、主题、摘要、时间、所属邮箱。
- 历史邮件视图：保留当前账号下拉切换逻辑，选择某个邮箱后只展示该邮箱历史邮件。
- 邮件详情：点击任意新邮件或历史邮件后，右侧详情区域展示邮件内容，并明确显示所属邮箱。
- 状态变化：新邮件被打开后可标记为已读，并从“新邮件”列表移出，但仍保留在对应邮箱历史列表中。

## Implementation Details

- 密钥：新增 `MAIL_SECRET` 环境变量，用 Node `crypto` AES-GCM 加密密码、refresh token、access token。
- OAuth：Gmail/Outlook 使用 OAuth 授权回调，保存 refresh token；发信和 IMAP/SMTP 登录优先用 XOAUTH2。
- 普通账号：自定义 IMAP/SMTP 使用用户提供的 host、port、TLS、username、password/app password。
- 收信：同步邮件头、snippet、正文 HTML/text；用 `mailparser` 解析 MIME，用安全 HTML 渲染策略继续放在 iframe。
- 发信：用 `nodemailer` 从选中的账号发送；成功后写入本地 Sent 记录，并尽量追加到远端 Sent 文件夹。
- 多账号：所有邮件按 `accountId` 隔离存储；新邮件列表聚合所有账号未读/新到邮件；历史邮件列表按账号筛选。

## Test Plan

- 添加 Gmail OAuth 账号、Outlook OAuth 账号、自定义 IMAP/SMTP 账号各一例。
- 5 个账号收到共 10 封新邮件时，新邮件列表展示全部 10 封，并显示所属邮箱。
- 历史邮件列表通过账号下拉切换，只显示当前选中邮箱邮件。
- 手动同步后邮件能进入 SQLite，刷新页面仍存在。
- 定时同步能拉取新增邮件。
- IMAP IDLE 下外部发送新邮件后页面能及时出现。
- 多账号统一新邮件列表按时间倒序聚合。
- 发送邮件成功后收件方能收到，本地出现 Sent 记录。
- 断网/密码错误/token 过期时账号状态清晰显示，应用不崩溃。
- `npm run db:push`、`npm run db:seed`、`npm run build` 通过。

## Assumptions

- SQLite 继续作为当前 MVP 数据库。
- 第一版不做复杂附件下载和全文索引，只保留附件标记与基础元数据。
- Gmail/Outlook OAuth 需要提供对应 OAuth app 的 client id/secret/redirect URI。
- 自定义邮箱要求用户提供 IMAP/SMTP 配置，Gmail/Outlook 密码方式通常需要应用专用密码或服务商允许 IMAP/SMTP。

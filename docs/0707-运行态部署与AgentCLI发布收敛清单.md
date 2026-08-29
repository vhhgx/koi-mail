# 运行态部署与 Agent CLI 发布收敛清单

文档日期：2026-07-07

依据：`0706-Phase5与Agent邮箱产品化开发计划.md`

## 1. 当前阶段判断

Phase 5、Agent 邮箱产品化第一版、Phase 6 附件管理后台第一版已经进入可验收状态。当前不再优先扩展新邮箱功能，而是进入运行态收敛：

- 确认生产部署参数完整。
- 确认附件扫描器、保留策略、清理报告和审计可运维。
- 确认 `@lumina-mail/agent` npm 发布前检查清单明确。
- 确认 Agent CLI、MCP、Skill 的真实路径验证命令固定下来。
- 确认生产观测项能覆盖邮件同步、发送、附件、Agent 操作和安全扫描。

## 2. 必备部署参数

生产环境至少需要显式配置：

```env
NODE_ENV="production"
PORT="3000"
DATABASE_URL="file:/var/lib/lumina-mail/lumina-mail.db"
MAIL_SECRET="<openssl rand -base64 48>"
APP_BASE_URL="https://mail.example.com"
GMAIL_CLIENT_ID=""
GMAIL_CLIENT_SECRET=""
OUTLOOK_CLIENT_ID=""
OUTLOOK_CLIENT_SECRET=""
MAIL_SYNC_INTERVAL_MS="300000"
DISABLE_MAIL_SCHEDULER="false"
DISABLE_MAIL_IDLE_WATCHERS="false"
LUMINA_ATTACHMENT_SCANNER="local"
LUMINA_CLAMAV_HOST=""
LUMINA_CLAMAV_PORT="3310"
LUMINA_CLAMAV_TIMEOUT_MS="10000"
LUMINA_CLAMAV_FAIL_CLOSED="true"
```

说明：

- `MAIL_SECRET` 不能使用示例值，接入真实邮箱后不能随意更换。
- `APP_BASE_URL` 必须等于用户实际访问域名，否则 OAuth callback、Agent 登录确认 URL、MCP 配置中的 base URL 会不稳定。
- `DATABASE_URL` 建议指向持久化目录，不能放在容器临时层。
- `DISABLE_MAIL_SCHEDULER=false` 和 `DISABLE_MAIL_IDLE_WATCHERS=false` 是默认运行态；排障或维护窗口可以临时关闭。
- `LUMINA_ATTACHMENT_SCANNER=local` 使用本地策略；需要外部病毒扫描时改为 `clamav`。

## 3. ClamAV 接入策略

启用 ClamAV：

```env
LUMINA_ATTACHMENT_SCANNER="clamav"
LUMINA_CLAMAV_HOST="127.0.0.1"
LUMINA_CLAMAV_PORT="3310"
LUMINA_CLAMAV_TIMEOUT_MS="10000"
LUMINA_CLAMAV_FAIL_CLOSED="true"
```

运行态要求：

- ClamAV 必须开启 TCP `INSTREAM` 服务。
- `LUMINA_CLAMAV_FAIL_CLOSED=true` 是生产推荐值，扫描失败时按风险处理并阻断附件使用。
- 如果业务必须保证邮件不中断，可以临时设为 `false`，但被跳过扫描的附件必须在后台仪表盘里批量重扫。
- 设置页附件仪表盘应显示 ClamAV 是否配置、host/port、连接状态、fail-closed 策略和最近扫描细分。
- 外部扫描失败会计入 `failed` / `external_scan_failed`，内容缺失会计入 `contentUnavailable` / `content_unavailable`。

运维操作：

```bash
npm run verify:phase6-attachment-admin
```

后台操作：

- 设置页刷新附件统计。
- 查看 `未扫描记录`、`外部扫描失败`、`内容不可用`。
- 使用“重扫单个附件”或“批量重新扫描”。
- 需要留档时使用“导出清理报告”。

## 4. 附件保留与清理策略

默认系统设置：

- 未绑定草稿附件保留：7 天。
- 超下载上限附件内容保留：30 天。
- 大附件确认阈值：10MB。
- 最大附件下载大小：25MB。

清理入口：

- Web 设置页：预览清理、执行清理、导出清理报告。
- API：`POST /api/admin/attachments/cleanup`
- API：`POST /api/admin/attachments/cleanup-report`

生产建议：

- 每次执行真实清理前先 dry-run。
- 清理报告 JSON 应随当日运维记录归档。
- 清理只删除未绑定草稿附件或释放超下载上限的旧收信附件内容；附件元数据仍用于审计和邮件详情展示。
- 清理、下载、批量重扫都必须写审计。

## 5. Agent CLI npm 发布前检查清单

发布包：`@lumina-mail/agent`

发布前必须确认：

- `packages/agent-cli/package.json` 的 `name` 为 `@lumina-mail/agent`。
- `bin.lumina-agent` 指向 `dist/index.js`。
- `files` 只发布 `dist` 和 `package.json`，不发布 `src`。
- `engines.node` 为 `>=20`。
- 构建产物保留 `#!/usr/bin/env node` shebang。
- 运行时不依赖 `tsx`。
- `prepack` 会执行 `npm run build`。
- `lumina-agent login --url <url>` 能完成设备授权登录。
- `lumina-agent status` 能显示授权邮箱、权限和 token 存储方式。
- `lumina-agent mcp-config --format codex` 与 `--format claude` 能生成配置。
- `lumina-agent mcp` 使用已保存 token 或环境变量启动 stdio MCP。
- direct CLI 邮箱命令可用：邮箱、邮件、附件、草稿、发送、回复、整理。
- 写操作和大附件下载遇到 `requiresConfirmation` 时打印确认 URL 和 `operationId`。
- `token --show` 必须显式传 `--show`。
- keychain 不可用时配置文件权限必须为 `0600`。

发布前命令：

```bash
npm run verify:agent-cli-package
npm run verify:agent-cli-login
npm run verify:agent-cli-mail-commands
npm run verify:agent-mcp-mail-runtime
npm run verify:lumina-mail-agent-skill
cd packages/agent-cli && npm pack --dry-run
```

发布后烟测：

```bash
npm install -g @lumina-mail/agent
lumina-agent login --url https://mail.example.com
lumina-agent status
lumina-agent mailboxes
lumina-agent mcp-config --format codex
```

## 6. 生产观测项

每天至少检查：

- `/api/health` 是否正常。
- 账号健康页是否存在 blocked / warning 邮箱。
- 最近同步日志是否持续成功。
- 发送重试队列是否堆积。
- 附件仪表盘中的 infected、skipped、pending、failed、contentUnavailable、unscanned 是否异常增长。
- 附件下载审计是否存在大量失败或异常 Agent 下载。
- Agent 操作审计是否存在未预期的写操作、批量操作或确认绕过。
- MCP / CLI 写操作是否都有确认或授权证据。
- 数据库备份和 `.env` 备份是否成功。

建议固定验证：

```bash
npm run verify:release-readiness
```

该命令会串联：

```bash
npm run build
npm run verify:production-static
npm run verify:browser-operational
npm run verify:phase5-agent-final
npm run verify:phase6-attachment-admin
npm run verify:operational-readiness
npm run verify:completion-audit
npm run verify:agent-cli-package
```

真实邮箱环境可追加：

```bash
RUN_PRODUCTION_OPTIONAL=1 VERIFY_PRODUCTION_URL="https://mail.example.com" npm run verify:production-optional
npm run verify:real-mail
RUN_CONNECTION_TESTS=1 RUN_SYNC=1 npm run verify:real-mail
```

`verify:production-optional` 默认只验证生产/真实邮箱检查入口是否完整，不会访问外部服务。显式设置 `RUN_PRODUCTION_OPTIONAL=1` 后，它会检查目标 `/api/health`；再设置 `RUN_REAL_MAIL=1`、`LOGIN_EMAIL`/`LOGIN_PASSWORD` 或 `LUMINA_SESSION_COOKIE` 后，会继续调用 `verify:real-mail`。

## 7. 回滚与事故处理

如果 Agent CLI 发布后发现问题：

- npm 侧先 deprecate 问题版本。
- Web 后台撤销对应 Agent credential。
- 用户本机执行 `lumina-agent logout --revoke` 或 `lumina-agent logout`。
- 必要时在设置页关闭“允许 Agent 自动执行写操作”。

如果 ClamAV 不可用：

- 保持 `LUMINA_CLAMAV_FAIL_CLOSED=true` 时，附件会被阻断或标记为风险，优先恢复扫描服务。
- 临时改为 `false` 后，必须记录维护窗口，并在恢复后使用批量重新扫描处理 skipped/pending 附件。

如果附件清理误执行：

- 停止应用写入。
- 使用最近 SQLite 备份恢复。
- 确认 `MAIL_SECRET` 与备份匹配。
- 重新运行 `npm run db:push` 和 `npm run build`。

## 8. 本阶段完成标准

- 根目录存在本收敛清单。
- README 指向本清单。
- 部署文档包含 ClamAV、附件清理报告、Agent CLI 发布前验证入口。
- `verify:operational-readiness` 能验证文档、环境变量、CLI 发布检查和 Phase 5/6 验证入口存在。
- `verify:browser-operational` 能用真实浏览器覆盖登录、附件后台 summary/清理报告同源请求和 Agent 授权页确认。
- `verify:production-optional` 能在默认模式下验证生产/真实邮箱检查入口，在显式开启后验证生产 `/api/health` 并可串联 `verify:real-mail`。
- `verify:completion-audit` 能验证 `0707-Phase5-Agent邮箱完成审计.md` 已逐项映射 0706 最终验收标准。
- `npm run verify:release-readiness` 通过。

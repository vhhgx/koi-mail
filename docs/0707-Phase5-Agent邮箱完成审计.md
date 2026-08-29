# Phase 5 与 Agent 邮箱完成审计

文档日期：2026-07-07

依据：`0706-Phase5与Agent邮箱产品化开发计划.md`

## 1. 审计结论

`0706-Phase5与Agent邮箱产品化开发计划.md` 中 Phase 5、Agent CLI npm 化、Skill、Agent 邮箱功能开发、Phase 6 附件管理后台、运行态部署收敛和可选生产验证入口均已落到代码、文档和验证命令。

最终门禁命令：

```bash
npm run verify:release-readiness
npm run verify:production-optional
```

`verify:release-readiness` 是发布前强制门禁；`verify:production-optional` 默认只检查生产/真实邮箱验证入口，显式 `RUN_PRODUCTION_OPTIONAL=1` 后才访问外部生产环境。

## 2. 0706 最终验收标准逐项审计

| 验收标准 | 当前证据 | 验证命令 |
| --- | --- | --- |
| 用户可以通过 npm 安装 `lumina-agent` | `packages/agent-cli/package.json` 使用 `@lumina-mail/agent`，`bin.lumina-agent=dist/index.js`，`files=["dist"]`，`prepack` 构建产物；`npm pack --dry-run` 不包含 `src`。 | `npm run verify:agent-cli-package` |
| 用户可以用 `lumina-agent login` 完成浏览器授权 | CLI 设备授权发起、轮询、token 落盘、Web 会话确认授权和 `status/token` 已有真实 Koa API + 临时数据库验证。 | `npm run verify:agent-cli-login` |
| 授权时可以选择邮箱和权限 | Web Agent 授权页支持按邮箱选择读、写、发信、删除、附件下载和默认发件邮箱；浏览器验证覆盖授权页确认。 | `npm run verify:browser-operational` |
| CLI 能显示授权邮箱、默认发件邮箱和权限状态 | CLI `status` 输出授权邮箱数、邮箱地址、`defaultSender=true` 和权限状态。 | `npm run verify:agent-cli-login` |
| CLI 能生成 Codex/Claude MCP 配置 | `mcp-config --format codex/claude` 由 CLI 包验证和 final 验证覆盖。 | `npm run verify:agent-cli-package`; `npm run verify:phase5-agent-final` |
| Agent 能通过 MCP 或 CLI 搜索、读取、分析邮件 | MCP 和 direct CLI 覆盖 `list/search/read/analyze/read_thread`。 | `npm run verify:agent-mcp-mail-runtime`; `npm run verify:agent-cli-mail-commands` |
| Agent 能创建草稿、发送邮件、回复邮件 | MCP 和 CLI 覆盖草稿创建、发送、回复，以及 `requiresConfirmation` 重试路径。 | `npm run verify:agent-mail-e2e`; `npm run verify:agent-cli-mail-commands` |
| Agent 能列出和下载附件 | MCP 和 CLI 覆盖附件列表、下载、下载确认；Phase 5 下载运行时覆盖下载失败和审计。 | `npm run verify:agent-mail-e2e`; `npm run verify:attachment-download-runtime` |
| 高风险操作必须进入确认流程 | 发信、回复、删除、批量操作、大附件下载均保留 `requiresConfirmation`、`confirmationUrl`、`operationId`。 | `npm run verify:phase5-agent-final`; `npm run verify:agent-mcp-mail-runtime` |
| Skill 能教 Agent 正确使用 CLI/MCP，并遵守安全规则 | `skills/lumina-mail-agent` 包含 CLI、MCP、safety references，说明确认流程和邮件/附件不可信。 | `npm run verify:lumina-mail-agent-skill` |
| 所有 Agent 操作都有权限检查和审计记录 | Koa 和共享 MCP 工具保留权限断言、Agent audit、pending confirmation audit；Agent 附件上传和下载写审计。 | `npm run verify:phase5-agent-final`; `npm run verify:phase6-attachment-admin` |

## 3. Phase 5 审计

已完成：

- 站内 PDF 预览保留在邮件详情对话框，不扩展独立预览页。
- 单附件受控下载。
- 风险下载确认。
- 下载全部 zip 和 manifest。
- 下载成功、部分跳过、失败审计。
- 真实运行时验证覆盖单附件成功、不可用失败、感染拦截、下载全部和失败审计。

验证：

```bash
npm run verify:mail-attachment-preview
npm run verify:attachment-download-runtime
```

## 4. Agent 邮箱产品化审计

已完成：

- `@lumina-mail/agent` npm 包结构。
- `lumina-agent login/status/logout/token/mcp-config/mcp`。
- direct CLI 邮箱命令。
- Agent 附件上传和 `--attachment-id` 发信/草稿/回复链路。
- MCP 邮件工具增强。
- `lumina-mail-agent` Skill。

验证：

```bash
npm run verify:agent-cli-package
npm run verify:agent-cli-login
npm run verify:agent-cli-mail-commands
npm run verify:agent-mcp-mail-runtime
npm run verify:lumina-mail-agent-skill
npm run verify:phase5-agent-final
```

## 5. Phase 6 与运行态审计

已完成：

- Koa 与 H3/Nitro 附件 summary 对齐。
- ClamAV/local policy 状态展示。
- 扫描失败、内容不可用、未扫描、按状态/结论聚合。
- 手动/批量重新扫描。
- 附件清理 dry-run、执行和 JSON 清理报告导出。
- 生产部署与 Agent CLI 发布收敛清单。
- 真实浏览器操作验证。
- 发布前流水线。
- 生产/真实邮箱可选验证入口。

验证：

```bash
npm run verify:phase6-attachment-admin
npm run verify:operational-readiness
npm run verify:browser-operational
npm run verify:release-readiness
npm run verify:production-optional
```

## 6. 剩余事项

无阻塞开发项。

可选事项不阻塞当前计划完成：

- 真实生产环境执行：`RUN_PRODUCTION_OPTIONAL=1 VERIFY_PRODUCTION_URL="https://mail.example.com" npm run verify:production-optional`
- 真实邮箱执行：`RUN_PRODUCTION_OPTIONAL=1 RUN_REAL_MAIL=1 VERIFY_PRODUCTION_URL="https://mail.example.com" LOGIN_EMAIL="admin@example.com" LOGIN_PASSWORD="..." npm run verify:production-optional`
- 后续如出现批注、页内搜索、跨邮件连续预览或大 PDF 长时间阅读需求，再扩展独立 PDF 预览页。

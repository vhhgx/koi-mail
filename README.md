# Koi Mail

自托管的多邮箱客户端与 Agent/MCP 邮件平台，基于 **Vue 3 + Vite + Tailwind CSS + Koa + Prisma + SQLite** 构建。

兼顾桌面端高效处理、移动端原生感阅读体验，以及面向 AI Agent（Claude / Cursor / Codex 等）的标准化 **MCP（Model Context Protocol）** 与 CLI 接入能力。

---

## 功能全景

### 1. 多邮箱聚合与实时同步
- **主流邮箱一键接入**：内置 QQ、Foxmail、网易 163 / 126 / yeah、Gmail、Outlook、腾讯企业邮、阿里企业邮及任意标准 IMAP/SMTP 预设；内置常见邮箱授权码获取步骤引导面板，支持 Gmail / Outlook OAuth 接入。
- **个性化识别与文件夹管理**：支持自定义邮箱备注名、标识颜色与服务商图标；支持多文件夹同步策略（本地缓存文件夹列表并支持按需刷新）。
- **实时推送与可靠同步**：支持 **IMAP IDLE 实时推送**（断线自动重连、瞬态错误容错、自动恢复在线状态与并发连接数上限）+ 定时兜底同步 + 手动/下拉刷新；支持已读/星标/归档/删除状态双向同步回远端服务器，以及失败发信/同步任务的**自动重试队列**。

### 2. 「此刻」工作台、聚合视图与效率中心
- **「此刻」页（Today）**：汇总新邮件、今日全部、星标待关注与到期提醒；内置**近 1 小时验证码本地规则自动提取**（支持一键复制 / 复制并删除，邮件详情页同步提供快捷复制条）；内置**持久化 AI 工作回顾简报**（支持按今日/本周/本月生成要点、行动清单与风险提示，支持一键导入待办或转为邮件草稿）。
- **「事项与日程」独立页**：集中管理从邮件提取的待办事项与会议日程，提供**待办清单**（勾选完成、截止时间、回跳原邮件）与**日程时间轴**双视图，支持一键导出 `.ics` 日历文件。
- **稍后提醒（Snooze）与等待回复追踪（Follow-up）**：暂缓处理的邮件可按 3 小时后 / 明天 9:00 / 下周一 9:00 / 自定义时间重新浮现至「此刻」页；发信/回复可勾选未回复追踪（自定义等待时长，超时自动提醒跟进）。
- **多维度视图与自动收纳**：提供自定义标签、多条件高级筛选、**发件人聚合视图**，以及**自定义折叠收纳规则（Rollup Rules）**，将告警/通知/订阅类邮件自动折叠为顶部内联分组卡片并支持一键全部已读。
- **全部附件中心**：支持网格卡片 / 列表双视图切换、时间正倒序与邮箱/类型筛选、图片缩略图预览与破图兜底、PDF 页数解析、**发票/账单/表格自动分类识别**，以及单文件安全预览、下载与财务/整封邮件 ZIP 打包下载。
- **联系人中心**：自动沉淀往来联系人，支持自定义头像（Emoji / 色板）、别名、备注、分组、首选语言与联系人级 AI 策略配置；支持**合并联系人、屏蔽、CSV/VCF 导入导出与操作撤销栈（`⌘Z`）**。
- **沉浸式安全阅读与性能优化**：邮件正文基于 Shadow DOM 隔离渲染，支持裸 URL 自动链接化、远程图片安全代理与按需加载、回复引用自动折叠；支持**追踪像素拦截提示（Tracker Blocker）**、**伪造发件人 / 钓鱼风险预警**（解析 SPF/DKIM/DMARC 与 `From`/`Reply-To` 域名不一致）与**营销邮件一键退订（`List-Unsubscribe`）联动屏蔽/归档**；内置 **D-DIN、阿里巴巴普惠体 3.0 与 JetBrains Mono** 字体（配合强缓存、核心字体预加载与首屏阅读偏好同步恢复）、7 档全局字号缩放及列表密度切换。

### 3. 撰写、草稿、定时发信与模板
- **富文本编辑器（TipTap）**：支持标题、列表、引用、链接、对齐、颜色等常用排版，支持 HTML / 纯文本预览切换、粘贴内容白名单过滤，以及**写信卡片全局拖拽上传附件**（拖入高亮蒙层）。
- **草稿与附件流**：支持自动保存、多草稿管理与冲突恢复、附件上传队列与失败重试，以及可复用的**邮件模板与变量替换**。
- **自定义定时发信**：提供快捷时间与自定义日期时间选择面板，完整持久化附件、到点自动重验发件权限并记录审计日志。

### 4. 内置 AI 邮件助手（按用户独立隔离）
- **模型兼容与凭据隔离**：兼容所有 OpenAI 协议接口（OpenAI / DeepSeek / 通义 / 智谱 / Ollama / vLLM / 各类中转站）。**每位用户的 API Key、Base URL、模型、每日自动调用配额与个人背景卡片（称呼、职位、公司、常用落款/会议链接/开票抬头）完全独立隔离**。
- **全链路邮件 AI 能力**：
  - **撰写与润色**：根据要点一键起草、正文润色、英文地道商务表达优化、回复自动回译为对方母语（附中外对照预览，确认后再发）；
  - **发前审核（Pre-send Guard）**：发送前自动扫描敏感信息泄密风险、附件遗漏与语气礼仪问题并给出润色版本；
  - **可拖动 AI 摘要悬浮卡片**：脱离文档流、可自由拖动或收起为小胶囊，一键总结长邮件核心要点并生成不同语气回复建议；
  - **段落式双语对照翻译与持久化**：保留原邮件段落/标题/列表/表格/链接排版，支持**原文与译文逐段对照**、**译文落库持久化**、**按发件人记住默认目标语言与会话自动翻译**，且**搜索支持中文直接命中外文译文**；
  - **待办/日程提取与多邮件整理**：自动或手动从邮件抽取待办与会议日程，支持多封邮件交叉提炼要点清单；
  - **附件分析与问答**：支持对邮件附件内容进行摘要、核查与定向问答。

### 5. 桌面端、移动端与 PWA 体验
- 桌面端三栏高效布局，移动端原生感适配：支持列表下拉刷新、移动端折叠卡片优化、详情页上下滑切封（可在设置中开关）、底部快捷操作栏、半屏/完整编辑器无缝切换。
- 邮件正文、设置弹窗与侧边抽屉接入浏览器返回历史栈，支持物理返回键/手势自然返回；提供 Web App Manifest，支持 **PWA 安装到桌面/主屏幕**。

### 6. Agent 与 MCP 平台（Claude / Cursor / Codex）
- 内置标准 **Streamable HTTP MCP**（`/api/mcp`）、配套零依赖 CLI / **stdio MCP** 桥接包（[`packages/agent-cli`](packages/agent-cli)）以及面向 Codex / Agent 的标准 Skill 包（[`skills/koi-mail-agent`](skills/koi-mail-agent)）。
- 支持浏览器设备码授权（Device Flow，授权页默认不勾选邮箱、强制最小权限显式选择）、邮箱级读/写/发信/删除/附件细粒度权限、写操作人工确认队列，以及专用 Agent 邮箱、工单状态分派、转发网关与入站 SMTP 接入。

### 7. 多用户权限、自动化规则与安全合规
- **团队与权限管理**：普通用户可自助管理自己的邮箱、改密、配置个人 AI 与 Agent、查看健康诊断与重试任务；管理员独享用户/用户组管理、全局授权总览、登录会话管理与强制吊销、系统设置与审计日志。
- **自动化与数据迁移**：支持自定义收件规则（自动打标签、归档、标星、分派 Agent）、Webhook 通知（HMAC 签名防重放），以及加密数据导入导出（≥12 位口令 + 异步 `scrypt` 加密）。
- **内置安全基线**：AES-256-GCM 凭据加密、`scrypt`（`N=2^17`）口令哈希、HttpOnly + SameSite 会话、CSRF 防护、全站安全响应头（CSP / HSTS / X-Frame-Options / nosniff）、统一 DNS Pinning 出站 SSRF 防护（图片代理 / AI / 退订共用）、前后端双重 HTML 消毒、IMAP 两阶段大小预检与附件安全扫描（本地规则 + 可选 ClamAV）。

---

## 快速开始

### 方式一：Docker Compose 一键部署（推荐）

```bash
git clone https://github.com/vhhgx/koi-mail.git koi-mail
cd koi-mail
cp .env.example .env
```

编辑 `.env`，至少修改以下 3 项（生产环境务必替换为强随机密钥与真实域名）：

```env
MAIL_SECRET="请替换为至少32字节随机字符串，例如用 openssl rand -hex 32 生成"
APP_BASE_URL="http://localhost:3000"
CORS_ALLOWED_ORIGINS="http://localhost:3000"
```

启动容器：

```bash
docker compose up -d --build
```

打开浏览器访问 `http://localhost:3000`，首次启动会自动进入 `/setup` 页面引导创建管理员账号。

### 方式二：本地源码开发（Windows / macOS / Linux 通用）

环境要求：Node.js `>= 20`。

```bash
git clone https://github.com/vhhgx/koi-mail.git koi-mail
cd koi-mail
npm install
cp .env.example .env
npm run dev
```

默认开发地址：
- 前端（Vite）：`http://localhost:5173`（已默认绑定 `0.0.0.0`，支持局域网手机直接访问）
- 后端（Koa API）：`http://localhost:4000`

如需写入演示账号和示例邮件：

```bash
npm run db:seed
```

---

## 环境变量说明

完整模板见 [`.env.example`](.env.example)。

### 必填项

| 变量名 | 说明 |
| --- | --- |
| `MAIL_SECRET` | 用于 AES-GCM 加密邮箱密码、OAuth Token、AI API Key。**生产环境必须设置强随机值并妥善备份**，丢失后已加密凭据无法恢复。 |
| `APP_BASE_URL` | 服务对外访问基地址（如 `https://mail.your-domain.com`），用于 OAuth 回调与设备码授权链接。 |
| `CORS_ALLOWED_ORIGINS` | 允许携带 Cookie 访问 API 的前端来源，多个地址用逗号分隔。 |

### 常用可选项

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `DATABASE_URL` | `file:./dev.db` | SQLite 数据库路径（Docker 中默认为 `file:/data/koi.db`）。 |
| `TRUST_PROXY` | `false` | 位于 Nginx / Caddy 等反向代理后时设为 `true`，以正确识别客户端 IP 与 HTTPS 协议。 |
| `ATTACHMENT_STORAGE_DIR` | `prisma/attachments` | 附件本地存储目录。 |
| `MAIL_SYNC_INTERVAL_MS` | `300000` | 定时同步间隔（毫秒），默认 5 分钟。 |
| `DISABLE_MAIL_SCHEDULER` | `false` | 设为 `true` 关闭后台定时同步。 |
| `DISABLE_MAIL_IDLE_WATCHERS` | `false` | 设为 `true` 关闭 IMAP IDLE 实时推送监听。 |
| `GMAIL_CLIENT_ID` / `GMAIL_CLIENT_SECRET` | 空 | 可选，用于 Gmail OAuth 接入（回调地址：`${APP_BASE_URL}/api/oauth/gmail/callback`）。 |
| `OUTLOOK_CLIENT_ID` / `OUTLOOK_CLIENT_SECRET` | 空 | 可选，用于 Outlook OAuth 接入（回调地址：`${APP_BASE_URL}/api/oauth/outlook/callback`）。 |
| `KOI_ATTACHMENT_SCANNER` | `local` | 附件安全扫描模式，可选 `local` 或 `clamav`。 |
| `KOI_MAX_IDLE_WATCHERS` | `50` | IMAP IDLE 并发长连接上限，超出上限的账户自动回退到定时轮询同步。 |
| `REMOTE_IMAGE_CACHE_MAX_BYTES` | `268435456` | 远程图片缓存总容量上限（默认 256MB），超出后按时间从旧到新自动淘汰。 |

---

## MCP 与 CLI 接入及自定义打包指南

Koi Mail 的 Agent 能力由三部分组成：
1. **服务端 Streamable HTTP MCP**：内置于后端 `/api/mcp`，无需额外部署。
2. **CLI + stdio MCP 桥接包**：位于 [`packages/agent-cli`](packages/agent-cli)，**零第三方运行时依赖**（仅依赖 Node.js `>= 20`），同一可执行命令既提供命令行操作邮件，也通过 `koi-agent mcp` 提供标准 stdio MCP 桥接。
3. **Agent Skill 文档包**：位于 [`skills/koi-mail-agent`](skills/koi-mail-agent)，可直接安装到 Codex / Claude Code 等支持 Skill 的 Agent 中。

### 方式 A：直接接入远程 HTTP MCP（免打包）

适合已支持远程 Streamable HTTP MCP 的客户端：

1. 登录你的 Koi Mail（`https://mail.your-domain.com`），打开 **偏好设置 → Agent 与 MCP**。
2. 新建一个 Agent，勾选要授权的邮箱与权限（读 / 改状态 / 发信 / 删除 / 附件），保存并复制一次性显示的 **API Key**。
3. 在客户端填入：
   - **Endpoint**：`https://mail.your-domain.com/api/mcp`
   - **Header**：`Authorization: Bearer <你的 API Key>`

### 方式 B：本地构建使用 CLI 与 stdio MCP 桥接（个人使用推荐）

1. **构建并全局链接**：

   ```bash
   npm run build:agent-cli
   cd packages/agent-cli
   npm link   # 全局安装 koi-agent 命令（卸载可用 npm unlink -g @koi-mail/agent）
   ```

2. **通过浏览器设备码登录到你的域名**：

   ```bash
   koi-agent login --url https://mail.your-domain.com
   ```

   命令会输出授权链接与短码，在浏览器确认授权后：
   - macOS（`security`）/ Linux（`secret-tool`）优先将 Token 存入系统钥匙串；
   - 其他环境（含 Windows）自动写入本地配置文件（权限 `0600`），路径默认如下：
     - Windows：`%APPDATA%\koi-agent\config.json`
     - macOS / Linux：`~/.config/koi-agent/config.json`（可通过 `KOI_AGENT_CONFIG` 环境变量覆盖）

3. **生成并粘贴客户端 MCP 配置**：

   ```bash
   # Claude Desktop / Cursor / Windsurf（mcpServers JSON）
   koi-agent mcp-config --format claude

   # OpenAI Codex（mcp_servers）
   koi-agent mcp-config --format codex

   # 通用格式
   koi-agent mcp-config --format generic
   ```

   典型配置示例（Claude Desktop / Cursor）：

   ```json
   {
     "mcpServers": {
       "koi-mail": {
         "command": "koi-agent",
         "args": ["mcp"],
         "env": {
           "KOI_AGENT_CONFIG": "/path/to/koi-agent/config.json",
           "KOI_MAIL_URL": "https://mail.your-domain.com"
         }
       }
     }
   }
   ```

4. **常用 CLI 命令速览**：

   ```bash
   koi-agent status                                # 查看当前登录状态与授权邮箱
   koi-agent reauthorize                           # 重新授权/调整邮箱权限
   koi-agent mailboxes                             # 列出已授权邮箱
   koi-agent messages list --limit 20              # 查看邮件列表
   koi-agent messages search "发票"                # 搜索邮件
   koi-agent messages read <messageId>             # 阅读邮件详情
   koi-agent attachments upload ./invoice.pdf      # 上传附件获取 attachmentId
   koi-agent drafts create --to a@b.com --subject "主题" --text "正文"
   koi-agent send --to a@b.com --subject "主题" --text "正文"
   koi-agent reply <messageId> --text "收到"
   koi-agent token --show                          # 查看当前 Token（排障用）
   koi-agent logout                                # 清除本地凭证
   koi-agent mcp                                   # 以 stdio 模式启动 MCP 桥接服务
   ```

### 方式 C：打包并分发你自己的专属 CLI + MCP（团队 / 私有化定制）

如果你想把**自己的域名、品牌名、命令名**打包成一个独立的 npm 包（或离线 `.tgz` 包），让团队成员安装后直接运行 `your-mail-agent login` 即可接入，按以下 4 步定制打包：

#### 第 1 步：修改包名与 CLI 命令名

编辑 [`packages/agent-cli/package.json`](packages/agent-cli/package.json)：

```json
{
  "name": "@your-org/mail-agent",
  "version": "1.0.0",
  "description": "Your Org Mail Agent CLI and MCP stdio bridge",
  "type": "module",
  "bin": {
    "your-mail-agent": "dist/index.js"
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "prepack": "npm run build"
  },
  "engines": {
    "node": ">=20"
  }
}
```

#### 第 2 步：绑定默认域名与默认 MCP 配置

编辑 [`packages/agent-cli/src/config.ts`](packages/agent-cli/src/config.ts)，按需调整以下 4 处：

1. **默认服务地址**（`resolveBaseUrl`）：
   ```ts
   export function resolveBaseUrl(config = readKoiAgentConfig()) {
     return normalizeBaseUrl(env.KOI_MAIL_URL || config.baseUrl || 'https://mail.your-domain.com')
   }
   ```
2. **生成的 MCP 默认启动命令与服务名**（`buildDefaultMcpServerConfig`、`buildMcpClientConfigSnippet`）：
   - 将 `'koi-agent'` 改为 `'your-mail-agent'`
   - 将默认 `serverName` 从 `'koi-mail'` 改为 `'your-mail'`
3. **（可选）独立配置目录与系统钥匙串服务名**（`getConfigPath`、`buildKeychainRef`）：
   - 若同一台机器需要同时连接多套实例，可将 `'koi-agent'` 改为 `'your-mail-agent'`，避免配置文件与钥匙串键冲突。

> 提示：如果不改源码，也可以通过环境变量 `KOI_MAIL_URL`、`KOI_AGENT_CONFIG`、`KOI_AGENT_TOKEN` 在运行时动态切换不同实例。

#### 第 3 步：编译、自检与打包

```bash
# 1. 在仓库根目录执行类型检查与编译
npm run typecheck:agent-cli
npm run build:agent-cli

# 2. 进入包目录
cd packages/agent-cli

# 3. 方式 3-1：打包为离线 .tgz（适合内网/IM/文档直接分发）
npm pack
# 产物示例：your-org-mail-agent-1.0.0.tgz

# 3. 方式 3-2：发布到公共 npm 或企业私有源（Verdaccio / GitHub Packages / Nexus）
npm publish --access public
# 或指定私有源：
# npm publish --registry https://npm.your-company.com
```

#### 第 4 步：终端用户安装与接入

```bash
# 从离线包安装
npm install -g ./your-org-mail-agent-1.0.0.tgz

# 或从 npm / 私有源安装
npm install -g @your-org/mail-agent

# 一键浏览器授权登录（已内置默认域名，无需再传 --url）
your-mail-agent login

# 检查授权状态并导出 MCP 配置
your-mail-agent status
your-mail-agent mcp-config --format claude   # 或 --format codex
```

#### 附：同步打包 Agent Skill（给 Codex / Claude Code 等使用）

如果你同时希望 AI Agent 自动掌握完整工具用法与安全边界（例如如何处理 `requiresConfirmation` 人工确认、不可信邮件正文隔离），可以直接复制 [`skills/koi-mail-agent`](skills/koi-mail-agent) 目录：
- 将其中 `SKILL.md`、`agents/openai.yaml`、`references/cli.md`、`references/mcp-tools.md` 中的包名 `@koi-mail/agent` 与命令名 `koi-agent` 替换为你的自定义名称；
- 分发到用户的 Agent Skills 目录（如 `~/.codex/skills/` 或 `~/.agents/skills/`）即可生效。

---

## 生产部署与备份建议

### Nginx 反向代理

仓库已提供脱敏后的 Nginx 模板 [`deploy/nginx/koi-mail.conf`](deploy/nginx/koi-mail.conf)，关键点：
- 附件上传会以 Base64 编码随请求体传输，建议 `client_max_body_size 280m;` 且 `proxy_request_buffering off;`；
- 透传 `Host`、`X-Forwarded-For`、`X-Forwarded-Proto` 与 `Upgrade/Connection`；
- 在 `.env` 中启用 `TRUST_PROXY="true"`，并配置 HTTPS 证书。

### 数据备份

核心持久化数据位于以下三处（Docker 下数据库与附件均挂载在 `/data` 卷）：
1. SQLite 数据库文件（`koi.db`）
2. 附件目录（`ATTACHMENT_STORAGE_DIR`）
3. 环境变量中的 **`MAIL_SECRET`**（必须独立妥善保管，否则恢复数据库后无法解密已保存的邮箱密码与 API Key）

---

## 项目结构

```text
.
├── apps/
│   ├── api/                 # Koa API 服务端入口、路由与 /api/mcp 端点
│   └── web/                 # Vue 3 + Vite + Tailwind 前端应用
├── server/utils/            # IMAP/SMTP、AI 服务、附件、安全消毒与数据导入导出
├── packages/agent-cli/      # @koi-mail/agent CLI 与 MCP stdio 桥接包（零运行时依赖）
├── skills/koi-mail-agent/   # 面向 Codex / Agent 的标准 Skill 与参考文档
├── prisma/                  # Prisma Schema、SQLite 迁移与种子脚本
├── deploy/nginx/            # Nginx 反向代理配置示例
├── tests/                   # Vitest 单元与安全回归测试
├── scripts/                 # 开发启动、生产入口、转发网关与端到端验收脚本
├── ROADMAP.md               # 产品需求演进与功能清单
├── AUDIT.md                 # 安全与工程审计记录
├── Dockerfile               # 多阶段生产构建镜像
└── docker-compose.yml       # Docker Compose 编排文件
```

---

## 常用脚本

```bash
npm run dev                  # 同时启动前端与后端开发服务（可用 VITE_PORT 指定前端端口）
npm run typecheck            # 全量类型检查（web + api + agent-cli）
npm test                     # 运行 Vitest 单元与安全测试套件
npm run build                # 生产构建（前端静态产物 + 后端编译产物）
npm run build:agent-cli      # 编译 Agent CLI / MCP stdio 包
npm run start                # 启动生产单端口服务（默认 NODE_ENV=production，监听 3000）
```

---

## 字体与开源协议

- 本项目源码采用 [MIT License](LICENSE) 开源。
- 仓库内附带的字体遵循各自原始开源/免费商用许可：
  - **D-DIN**：SIL Open Font License 1.1（见 `apps/web/public/fonts/din/OFL-1.1.txt`）
  - **JetBrains Mono**：SIL Open Font License 1.1（见 `apps/web/public/fonts/jetbrains-mono/OFL.txt`）
  - **阿里巴巴普惠体 3.0**：免费商用许可（见 `apps/web/public/fonts/puhuiti/LICENSE.txt`）
- 安全漏洞报告请参阅 [SECURITY.md](SECURITY.md)。

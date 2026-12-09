# Lumina Mail

自托管的多邮箱客户端与 Agent/MCP 邮件平台，基于 **Vue 3 + Vite + Tailwind CSS + Koa + Prisma + SQLite** 构建。

兼顾桌面端高效处理、移动端原生感阅读体验，以及面向 AI Agent（Claude / Cursor / Codex 等）的标准化 **MCP（Model Context Protocol）** 与 CLI 接入能力。

---

## 核心特性

- **多邮箱统一聚合**：内置 QQ、网易 163 / 126 / yeah、Gmail、Outlook、腾讯企业邮、阿里企业邮及任意标准 IMAP/SMTP 预设，支持自定义邮箱备注名、标识颜色与真实服务商图标。
- **实时推送与双向同步**：支持 IMAP IDLE 实时推送 + 定时兜底同步 + 手动/下拉刷新；支持分页加载、一键全部已读并同步回远端邮箱服务器、归档视图、星标与高级筛选。
- **内置 AI 邮件助手（按用户隔离）**：兼容所有 OpenAI 协议接口（OpenAI / DeepSeek / 通义 / 智谱 / Ollama / 中转站），提供邮件撰写、润色、翻译、总结、智能回复、多邮件整理与附件分析；**每位用户的 API Key、Base URL 与模型配置完全独立隔离**。
- **桌面与移动端双端体验**：
  - 移动端支持列表下拉刷新、详情页上下滑切封（可在设置中开关）、底部操作栏、半屏/完整编辑器无缝切换；
  - 内置 D-DIN、阿里巴巴普惠体 3.0 与 JetBrains Mono 字体及 7 档全局字号缩放。
- **多用户与权限隔离**：
  - 普通用户可自助添加/管理自己的邮箱、修改登录密码、配置个人 AI 与个人 Agent、查看自己邮箱的健康状态与重试任务；
  - 管理员独享团队与权限管理（用户、用户组、授权总览、登录会话）、系统设置、审计日志与部署概览。
- **内置 Agent 与 MCP 平台**：支持浏览器设备码授权（Device Flow）、细粒度邮箱读写/发信/删除/附件权限、写操作人工确认队列，以及 HTTP MCP 与 stdio MCP 两种接入方式。

---

## 快速开始

### 方式一：Docker Compose 一键部署（推荐）

```bash
git clone https://github.com/vhhgx/email.git lumina-mail
cd lumina-mail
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
git clone https://github.com/vhhgx/email.git lumina-mail
cd lumina-mail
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
| `DATABASE_URL` | `file:./dev.db` | SQLite 数据库路径（Docker 中默认为 `file:/data/lumina.db`）。 |
| `TRUST_PROXY` | `false` | 位于 Nginx / Caddy 等反向代理后时设为 `true`，以正确识别客户端 IP 与 HTTPS 协议。 |
| `ATTACHMENT_STORAGE_DIR` | `prisma/attachments` | 附件本地存储目录。 |
| `MAIL_SYNC_INTERVAL_MS` | `300000` | 定时同步间隔（毫秒），默认 5 分钟。 |
| `DISABLE_MAIL_SCHEDULER` | `false` | 设为 `true` 关闭后台定时同步。 |
| `DISABLE_MAIL_IDLE_WATCHERS` | `false` | 设为 `true` 关闭 IMAP IDLE 实时推送监听。 |
| `GMAIL_CLIENT_ID` / `GMAIL_CLIENT_SECRET` | 空 | 可选，用于 Gmail OAuth 接入（回调地址：`${APP_BASE_URL}/api/oauth/gmail/callback`）。 |
| `OUTLOOK_CLIENT_ID` / `OUTLOOK_CLIENT_SECRET` | 空 | 可选，用于 Outlook OAuth 接入（回调地址：`${APP_BASE_URL}/api/oauth/outlook/callback`）。 |
| `LUMINA_ATTACHMENT_SCANNER` | `local` | 附件安全扫描模式，可选 `local` 或 `clamav`。 |

---

## 自建域名 MCP 接入与打包指南

Lumina Mail 内置了完整的 MCP 服务端（`/api/mcp`）以及配套的 CLI / MCP stdio 桥接包 [`packages/agent-cli`](packages/agent-cli)。无论你部署在 `https://mail.your-domain.com` 还是内网地址，都可以按以下两种方式接入。

### 方式 A：直接接入远程 HTTP MCP（无需打包）

1. 登录你的 Lumina Mail（`https://mail.your-domain.com`），打开 **偏好设置 → Agent 与 MCP**。
2. 新建一个 Agent，勾选要授权给它的邮箱与权限（读 / 改状态 / 发信 / 删除 / 附件），保存并复制一次性显示的 **API Key**。
3. 在支持远程 Streamable HTTP MCP 的客户端中直接填入：
   - **Endpoint**：`https://mail.your-domain.com/api/mcp`
   - **Header**：`Authorization: Bearer <你的 API Key>`

### 方式 B：使用 CLI 登录并生成 stdio MCP 配置（推荐）

先在本地或服务端构建 `packages/agent-cli`：

```bash
npm run build:agent-cli
cd packages/agent-cli
npm link   # 本地全局安装 lumina-agent 命令
```

通过浏览器设备码一键授权连接到你自己的域名：

```bash
lumina-agent login --url https://mail.your-domain.com
```

命令会打印授权链接与短码，在浏览器确认授权后，Token 会自动写入系统钥匙串或本地配置文件（权限 `0600`）。

接着生成对应客户端的 MCP 配置片段：

```bash
# Claude Desktop / Cursor / Windsurf（通用 JSON）
lumina-agent mcp-config --format claude

# OpenAI Codex
lumina-agent mcp-config --format codex

# 通用格式
lumina-agent mcp-config --format generic
```

典型配置示例（Claude Desktop / Cursor）：

```json
{
  "mcpServers": {
    "lumina-mail": {
      "command": "lumina-agent",
      "args": ["mcp"],
      "env": {
        "LUMINA_MAIL_URL": "https://mail.your-domain.com"
      }
    }
  }
}
```

### 方式 C：打包成绑定自己域名的专属 npm 包（团队分发）

如果你想把默认域名写死到自己的私有/公开 npm 包里，让团队成员安装后直接运行 `your-mail-agent login` 而无需每次传 `--url`：

1. **修改默认服务域名**：打开 [`packages/agent-cli/src/config.ts`](packages/agent-cli/src/config.ts)，修改 `resolveBaseUrl` 中的默认地址：

   ```ts
   export function resolveBaseUrl(config = readLuminaAgentConfig()) {
     return normalizeBaseUrl(env.LUMINA_MAIL_URL || config.baseUrl || 'https://mail.your-domain.com')
   }
   ```

2. **修改包名与命令名**：打开 [`packages/agent-cli/package.json`](packages/agent-cli/package.json)，修改 `name`、`version` 和 `bin`：

   ```json
   {
     "name": "@your-org/mail-agent",
     "version": "1.0.0",
     "bin": {
       "your-mail-agent": "dist/index.js"
     }
   }
   ```

   （如需同步修改生成配置里的默认 command 名，可将 `packages/agent-cli/src/config.ts` 中 `buildDefaultMcpServerConfig` 里的 `'lumina-agent'` 一并改为 `'your-mail-agent'`。）

3. **构建并打包 / 发布**：

   ```bash
   # 在仓库根目录构建
   npm run build:agent-cli

   # 进入包目录打包为 .tgz（适合内网分发）
   cd packages/agent-cli
   npm pack

   # 或直接发布到 npm / 私有仓库（如 Verdaccio / GitHub Packages）
   npm publish --access public
   ```

4. **团队成员使用**：

   ```bash
   npm install -g @your-org/mail-agent
   your-mail-agent login
   your-mail-agent mcp-config --format claude
   ```

---

## 生产部署与备份建议

### Nginx 反向代理

仓库已提供脱敏后的 Nginx 模板 [`deploy/nginx/lumina-mail.conf`](deploy/nginx/lumina-mail.conf)，关键点：
- 附件上传会以 Base64 编码随请求体传输，建议 `client_max_body_size 280m;` 且 `proxy_request_buffering off;`；
- 透传 `Host`、`X-Forwarded-For`、`X-Forwarded-Proto` 与 `Upgrade/Connection`；
- 在 `.env` 中启用 `TRUST_PROXY="true"`，并配置 HTTPS 证书。

### 数据备份

核心持久化数据位于以下两处（Docker 下均挂载在 `/data` 卷）：
1. SQLite 数据库文件（`lumina.db`）
2. 附件目录（`ATTACHMENT_STORAGE_DIR`）
3. 环境变量中的 **`MAIL_SECRET`**（必须独立妥善保管，否则恢复数据库后无法解密已保存的邮箱密码与 API Key）

---

## 项目结构

```text
.
├── apps/
│   ├── api/                 # Koa API 服务端入口与路由
│   └── web/                 # Vue 3 + Vite + Tailwind 前端应用
├── server/utils/            # IMAP/SMTP、AI 服务、附件、数据导入导出等核心模块
├── packages/agent-cli/      # @lumina-mail/agent CLI 与 MCP stdio 桥接包
├── prisma/                  # Prisma Schema、SQLite 迁移与种子脚本
├── deploy/nginx/            # Nginx 反向代理配置示例
├── scripts/                 # 开发启动与端到端验收脚本
├── Dockerfile               # 多阶段生产构建镜像
└── docker-compose.yml       # Docker Compose 编排文件
```

---

## 常用脚本

```bash
npm run dev                  # 同时启动前端与后端开发服务
npm run typecheck            # 全量类型检查（web + api + agent-cli）
npm run build                # 生产构建（前端静态产物 + 后端编译产物）
npm run build:agent-cli      # 编译 Agent CLI / MCP stdio 包
npm run start                # 启动生产单端口服务（默认 http://localhost:3000）
```

---

## 字体与开源协议

- 本项目源码采用 [MIT License](LICENSE) 开源。
- 仓库内附带的字体遵循各自原始开源/免费商用许可：
  - **D-DIN**：SIL Open Font License 1.1（见 `apps/web/public/fonts/din/OFL-1.1.txt`）
  - **JetBrains Mono**：SIL Open Font License 1.1（见 `apps/web/public/fonts/jetbrains-mono/OFL.txt`）
  - **阿里巴巴普惠体 3.0**：免费商用许可（见 `apps/web/public/fonts/puhuiti/LICENSE.txt`）
- 安全漏洞报告请参阅 [SECURITY.md](SECURITY.md)。

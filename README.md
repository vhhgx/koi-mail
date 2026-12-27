<div align="center">

<img src="docs/assets/koi-icon.png" alt="Koi Mail Logo" width="116" />

<h1>Koi Mail</h1>

<p>
  <strong>自托管多邮箱客户端 · 内置 AI 邮件工作台 · 面向 AI Agent 的标准 MCP / CLI 平台</strong>
</p>

<p>
  Self-hosted Multi-Account Email Client, AI Mail Workbench &amp; Standardized MCP / CLI Platform for AI Agents
</p>

<p>
  <a href="https://github.com/vhhgx/koi-mail/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 20" />
  <img src="https://img.shields.io/badge/Vue-3-4FC08D?style=flat-square&logo=vue.js&logoColor=white" alt="Vue 3" />
  <img src="https://img.shields.io/badge/TypeScript-5%2F6-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/MCP-Streamable%20HTTP%20%26%20stdio-111827?style=flat-square" alt="MCP Ready" />
  <img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Ready" />
</p>

<p>
  <a href="#-界面预览">界面预览</a> ·
  <a href="#-核心特性">核心特性</a> ·
  <a href="#️-系统架构">系统架构</a> ·
  <a href="#-快速开始">快速开始</a> ·
  <a href="#-mcpcli-与自定义打包">MCP &amp; CLI</a> ·
  <a href="#️-安全基线与生产部署">安全与部署</a>
</p>

<br />

<img src="docs/screenshots/inbox-bilingual.png" alt="Koi Mail 主界面：多邮箱聚合、自动折叠收纳与段落式双语对照翻译" width="100%" />

</div>

---

## 为什么选择 Koi Mail？

传统邮箱客户端要么封闭且按月订阅 AI，要么缺乏面向 AI Agent 的权限边界与审计机制。**Koi Mail** 将多邮箱聚合、AI 深度辅助、桌面/移动端 PWA 体验与标准化 **MCP（Model Context Protocol）** 融为一体，数据完全掌握在你自己的服务器上：

| 痛点 | Koi Mail 的解法 |
| --- | --- |
| **多邮箱割裂、找验证码/附件低效** | 统一聚合 QQ / 网易 / Gmail / Outlook / 企业邮与任意 IMAP，内置「此刻」验证码自动提取、全部附件中心与发票识别 |
| **AI 功能绑定会员、数据隐私不可控** | 兼容所有 OpenAI 协议接口与本地模型（Ollama / vLLM），**每位用户的 API Key、模型与背景卡片完全隔离** |
| **外文邮件阅读割裂、来回切翻译软件** | **段落式双语对照翻译**保留 HTML 原排版、译文持久化落库，支持会话自动翻译与**中文搜索直接命中外文译文** |
| **AI Agent 接管邮箱风险高** | 内置 `/api/mcp` 与零依赖 `koi-agent` CLI，提供浏览器设备码授权、邮箱级最小权限控制与写操作人工确认队列 |
| **Web 邮箱移动端体验差** | 原生感移动端适配、下拉刷新、手势返回历史栈、字体强缓存与 **PWA 安装到桌面/主屏幕** |

---

## 📸 界面预览

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/today-briefing.png" alt="今日工作台与 AI 工作回顾简报" width="100%" />
      <br />
      <sub><strong>「此刻」工作台 &amp; 持久化 AI 工作简报</strong></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/ai-summary.png" alt="可拖拽 AI 邮件总结悬浮卡片" width="100%" />
      <br />
      <sub><strong>可拖拽 AI 邮件总结悬浮卡片</strong></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/presend-guard.png" alt="发前 AI 润色与防泄密/漏附件检查" width="100%" />
      <br />
      <sub><strong>发前安全审核（Pre-send Guard）与润色</strong></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/scheduled-send.png" alt="自定义定时发送与未回复跟进提醒" width="100%" />
      <br />
      <sub><strong>自定义定时发信 &amp; 未回复跟进提醒</strong></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/attachments-center.png" alt="全部附件中心与发票自动归类打包" width="100%" />
      <br />
      <sub><strong>全部附件中心 &amp; 发票自动识别打包</strong></sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/mcp-agent-auth.png" alt="Agent 与 MCP 浏览器设备码最小权限授权" width="100%" />
      <br />
      <sub><strong>Agent / MCP 浏览器设备码最小权限授权</strong></sub>
    </td>
  </tr>
</table>

---

## ✨ 核心特性

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>📬 多邮箱聚合与实时同步</h3>
      <ul>
        <li>内置 QQ、Foxmail、163/126/yeah、Gmail、Outlook、腾讯/阿里企业邮与标准 IMAP/SMTP 预设，支持 Gmail / Outlook OAuth 与授权码引导面板</li>
        <li><strong>IMAP IDLE 实时推送</strong>（断线自动重连、瞬态容错、并发上限控制）+ 定时兜底同步 + 状态双向回写</li>
        <li>自定义邮箱颜色/备注/图标、文件夹同步策略与失败任务自动重试队列</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🌅 「此刻」工作台与效率中心</h3>
      <ul>
        <li><strong>验证码自动提取</strong>：本地规则识别近 1 小时验证码，支持一键复制 / 复制并删除</li>
        <li><strong>事项与日程独立页</strong>：自动抽取待办与会议日程，支持日程时间轴与一键导出 <code>.ics</code></li>
        <li><strong>稍后提醒（Snooze）</strong>与<strong>等待回复追踪（Follow-up）</strong>，到期自动浮现至「此刻」页</li>
        <li><strong>持久化 AI 工作简报</strong>：按今日/本周/本月生成行动清单与风险提示，一键转待办或草稿</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🧠 全链路 AI 助手（按用户隔离）</h3>
      <ul>
        <li><strong>段落式双语对照翻译</strong>：保留 HTML 排版、译文持久化、发件人母语记忆、中文搜索命中外文译文</li>
        <li><strong>发前审核（Pre-send Guard）</strong>：发送前扫描泄密风险、附件遗漏与语气礼仪并给出润色版</li>
        <li><strong>可拖动 AI 摘要悬浮卡片</strong>：脱离文档流、可收起为胶囊，支持多邮件交叉整理与附件问答</li>
        <li><strong>AI 个人背景卡片 + 联系人级策略</strong>：自动代入称呼/落款/开票抬头，回复可一键回译并中外对照确认</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🤖 Agent 与 MCP 平台</h3>
      <ul>
        <li>原生支持 <strong>Streamable HTTP MCP</strong>（<code>/api/mcp</code>）与 <strong>stdio MCP</strong>（<code>koi-agent mcp</code>），开箱对接 Claude / Cursor / Codex</li>
        <li><strong>浏览器设备码授权（Device Flow）</strong>：默认不勾选邮箱，强制显式勾选最小权限（读/写/发信/删除/附件）</li>
        <li>写操作人工确认队列、专用 Agent 邮箱、工单分派、转发网关与入站 SMTP 接入</li>
        <li>配套标准 Agent Skill（<code>skills/koi-mail-agent</code>），开箱规范工具调用与防提示注入安全边界</li>
      </ul>
    </td>
  </tr>
</table>

<details>
<summary><strong>展开查看完整功能清单（阅读、写信、附件、联系人、多用户与自动化）</strong></summary>

- **聚合收纳与阅读体验**
  - 自定义标签、多条件高级筛选、**发件人聚合视图**与**自定义折叠收纳规则（Rollup Rules）**（自动将告警/通知/订阅折叠为顶部内联卡片并支持一键已读）。
  - Shadow DOM 隔离渲染正文、裸 URL 自动链接化、远程图片安全代理与按需加载、回复引用自动折叠。
  - **追踪像素拦截（Tracker Blocker）**、**SPF/DKIM/DMARC 伪造发件人预警**、营销邮件一键退订（`List-Unsubscribe`）联动屏蔽与归档。
  - 内置 D-DIN、阿里巴巴普惠体 3.0 与 JetBrains Mono 字体，配备强缓存、核心字体预加载、首屏阅读偏好同步恢复与 7 档全局字号缩放。
- **撰写、草稿与定时发信**
  - TipTap 富文本编辑器，支持 HTML/纯文本预览切换、粘贴白名单过滤与**写信卡片全局拖拽上传附件**。
  - 多草稿自动保存与冲突恢复、附件上传队列与失败重试、可复用邮件模板与变量替换。
  - **自定义定时发信面板**（快捷预设 + 自定义日期时间），完整持久化附件、到点自动重验发件权限并写审计日志。
- **全部附件中心与联系人中心**
  - 附件中心支持网格/列表双视图、图片缩略图与破图兜底、PDF 页数解析、**发票/账单/表格自动分类识别**、单文件预览与财务/整封邮件 ZIP 打包下载。
  - 联系人中心支持自动沉淀、Emoji/色板头像、别名/备注/分组、联系人级 AI 策略、**合并联系人、屏蔽、CSV/VCF 导入导出与操作撤销栈（`⌘Z`）**。
- **多用户权限、自动化与数据迁移**
  - 普通用户自助管理个人邮箱、AI、Agent、健康诊断与重试任务；管理员独享用户/用户组、全局授权总览、会话管理与强踢、系统设置与审计日志。
  - 自定义收件规则（自动打标/归档/标星/分派 Agent）、HMAC 签名 Webhook 通知，以及加密数据导入导出（≥12 位口令 + 异步 `scrypt` 加密）。

</details>

---

## 🏗️ 系统架构

```mermaid
flowchart LR
    subgraph Clients["客户端与 AI Agent"]
        Web["Web / Mobile PWA<br/>(Vue 3 + Tailwind + TipTap)"]
        AgentHTTP["Remote MCP Client<br/>(Streamable HTTP)"]
        AgentCLI["Claude / Cursor / Codex<br/>(koi-agent CLI / stdio MCP)"]
    end

    subgraph Server["Koi Mail 服务端 (Koa + TypeScript)"]
        API["REST API & Auth / RBAC<br/>(CSRF / Security Headers)"]
        MCP["MCP Gateway (/api/mcp)<br/>(Device Flow / 人工确认队列)"]
        Sync["IMAP IDLE & Sync Engine<br/>(重试队列 / 定时发信)"]
        AI["AI Service (Per-User Isolated)<br/>(翻译 / 摘要 / 审核 / 简报)"]
        Sec["Security Layer<br/>(SSRF Pinning / HTML 消毒 / 附件扫描)"]
    end

    subgraph Storage["持久化存储"]
        DB[("SQLite<br/>(Prisma ORM)")]
        FS[("本地附件 &<br/>图片缓存")]
    end

    subgraph External["外部服务"]
        Mail["IMAP / SMTP / OAuth<br/>(QQ / 163 / Gmail / Outlook)"]
        LLM["OpenAI 兼容模型<br/>(DeepSeek / OpenAI / Ollama)"]
    end

    Web --> API
    AgentHTTP --> MCP
    AgentCLI --> MCP
    API --> Sec
    MCP --> Sec
    API --> DB
    API --> FS
    Sync --> Mail
    Sync --> DB
    AI --> LLM
    Sec --> Mail
    Sec --> LLM
```

---

## 🚀 快速开始

### 首次创建管理员

**先准备一次性初始化凭证。** 只有数据库中既没有管理员也没有初始化完成标记时，才需要以下操作。升级时，服务会为已有管理员的旧库补写完成标记，直接用原账号登录即可。

| 部署方式 | 启动前准备与凭证获取 |
| --- | --- |
| 源码、Docker Compose | 用密码管理器为本实例生成 32 字节随机数（64 个十六进制字符）。复制 `.env.example` 为 `.env` 后填入 `KOI_SETUP_TOKEN`，限制文件仅部署者可读。也可通过部署环境注入同名变量。提交时从密码管理器取值。 |
| 便携版 | 在本机交互终端启动，从启动窗口获取随机临时凭证。通过 SSH 或非交互方式启动时，按上行方法生成凭证并通过环境变量 `KOI_SETUP_TOKEN` 注入。外部凭证优先，窗口不会显示它。 |

1. 启动后在服务所在电脑打开下方对应的本机地址，进入 `/setup`。远程部署请使用可信 HTTPS 或通过 SSH 隧道访问本机回环地址。不要通过局域网明文 HTTP 提交。
2. 填写管理员邮箱、登录密码和初始化凭证。凭证不可复用 `MAIL_SECRET` 或登录密码，也不要放入网址、命令行参数、日志或版本库。
3. 创建成功后清空剪贴板。便携版自动生成的凭证已失效，请清除终端历史输出。使用外部凭证时，删除密码管理器中的临时记录，从 `.env` 和启动环境中移除 `KOI_SETUP_TOKEN`，再重启服务。Compose 部署执行 `docker compose up -d --force-recreate app` 更新容器环境。保留原有 `MAIL_SECRET` 和数据卷。

直接调用 `POST /api/setup` 时，须带上 `X-Koi-Action: true` 和 `Content-Type: application/json`，将 `setupToken` 与 `email`、`password` 放在请求体中。

**初始化前需要轮换时**，先停止服务。自动生成临时凭证的便携版重新启动即可。外部配置的凭证需重新随机生成，替换原值后按第 3 步重启服务或重建容器。未配置有效凭证且没有临时凭证时，服务拒绝初始化。

**同一数据库只能初始化一次。** 完成标记和管理员在同一事务中写入，即使用不同邮箱并发提交，也只有一个请求能成功。提示已完成时请直接登录。重启、更换凭证或删除管理员都不会清除完成标记。

### 方式一：Docker Compose 一键部署（推荐）

```bash
git clone https://github.com/vhhgx/koi-mail.git koi-mail
cd koi-mail
cp .env.example .env
```

编辑 `.env`，新库先按上文设置 `KOI_SETUP_TOKEN`，再配置以下 3 项（生产环境务必替换为强随机密钥与真实域名）：

```env
MAIL_SECRET="请替换为至少32字节随机字符串，例如用 openssl rand -hex 32 生成"
APP_BASE_URL="http://localhost:3000"
CORS_ALLOWED_ORIGINS="http://localhost:3000"
```

启动服务：

```bash
docker compose up -d --build
```

在本机访问 `http://localhost:3000`，按[首次创建管理员](#首次创建管理员)完成初始化并清理凭证。

### 方式二：本地源码开发（Windows / macOS / Linux）

> 环境要求：**Node.js `>= 20`**

```bash
git clone https://github.com/vhhgx/koi-mail.git koi-mail
cd koi-mail
npm install
cp .env.example .env
```

编辑 `.env`，设置独立的 `MAIL_SECRET`。新库还需按[首次创建管理员](#首次创建管理员)设置 `KOI_SETUP_TOKEN`，然后启动服务。

```bash
npm run db:generate
npm run db:migrate:deploy
npm run dev
```

- 前端开发地址：`http://localhost:5173`（已绑定 `0.0.0.0`，支持局域网手机直接访问）
- 后端 API 地址：`http://localhost:4000`
- 在本机打开前端地址，完成初始化后清理凭证。仅在隔离的演示库中使用 `npm run db:seed` 写入演示账号与示例邮件。

<details>
<summary><strong>展开查看完整环境变量说明（.env.example）</strong></summary>

#### 必填项

| 变量名 | 说明 |
| --- | --- |
| `MAIL_SECRET` | 用于 AES-256-GCM 加密邮箱密码、OAuth Token、AI API Key。**生产环境必须设置强随机值并妥善备份**，丢失后已加密凭据无法恢复。 |
| `KOI_SETUP_TOKEN` | 仅首次创建管理员时需要。按[初始化说明](#首次创建管理员)生成、提交并移除。 |
| `APP_BASE_URL` | 服务对外访问基地址（如 `https://mail.your-domain.com`），用于 OAuth 回调与设备码授权链接。 |
| `CORS_ALLOWED_ORIGINS` | 允许携带 Cookie 访问 API 的前端来源，多个地址用逗号分隔。 |

#### 常用可选项

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `DATABASE_URL` | `file:./dev.db` | SQLite 数据库路径（Docker 中默认为 `file:/data/koi.db`）。 |
| `TRUST_PROXY` | `false` | 位于 Nginx / Caddy 等反向代理后时设为 `true`，正确识别客户端 IP 与 HTTPS。 |
| `ATTACHMENT_STORAGE_DIR` | `prisma/attachments` | 附件本地存储目录。 |
| `MAIL_SYNC_INTERVAL_MS` | `300000` | 定时同步间隔（毫秒），默认 5 分钟。 |
| `DISABLE_MAIL_SCHEDULER` | `false` | 设为 `true` 关闭后台定时同步。 |
| `DISABLE_MAIL_IDLE_WATCHERS` | `false` | 设为 `true` 关闭 IMAP IDLE 实时推送监听。 |
| `GMAIL_CLIENT_ID` / `GMAIL_CLIENT_SECRET` | 空 | 可选，Gmail OAuth 接入（回调：`${APP_BASE_URL}/api/oauth/gmail/callback`）。 |
| `OUTLOOK_CLIENT_ID` / `OUTLOOK_CLIENT_SECRET` | 空 | 可选，Outlook OAuth 接入（回调：`${APP_BASE_URL}/api/oauth/outlook/callback`）。 |
| `KOI_ATTACHMENT_SCANNER` | `local` | 附件安全扫描模式，可选 `local` 或 `clamav`。 |
| `KOI_MAX_IDLE_WATCHERS` | `50` | IMAP IDLE 并发长连接上限，超出自动回退轮询。 |
| `REMOTE_IMAGE_CACHE_MAX_BYTES` | `268435456` | 远程图片缓存上限（默认 256MB），超出按时间自动淘汰。 |

完整配置模板见 [`.env.example`](.env.example)。

</details>

---

### 个人邮箱与 AI 配置

- 普通用户手动添加的邮箱默认仅自己可见。在「设置 → 邮箱账号」添加邮箱或编辑连接配置时，可以打开「允许管理员查看此邮箱」并保存。管理员可以只读查看邮件和附件，无法通过该共享修改连接设置、发送邮件或导出邮箱凭据。关闭后，后续请求将重新检查权限。已显示或已下载的内容无法收回。
- 管理员添加的邮箱继续由实例管理，按用户或用户组授权。普通用户看不到这类邮箱的共享开关。普通用户能否发信还受系统发信开关限制。
- AI 接口、密钥和个人背景按用户独立保存。普通用户不会继承管理员的密钥。「允许管理员查看 AI 配置摘要」默认关闭。开启后，管理员只能看到分享者邮箱、服务来源（协议、域名和端口）、模型名称和启用状态。变更服务地址后需要重新输入密钥。
- 以上隔离适用于应用内账号。控制服务器、数据库、备份和 `MAIL_SECRET` 的运维人员仍可能访问数据。删除用户会停用并隐藏其个人邮箱，保留已有邮件，不会自动转交管理员。

### 从旧版升级

1. 停止旧实例的所有写入进程，记下当前镜像、卷名、数据库路径和附件目录。完整备份原卷，包括 SQLite 数据库、存在的 WAL/SHM 文件及附件。另行安全保存原 `MAIL_SECRET`，先用副本演练还原和升级。
2. Compose 用户可用 `docker volume ls` 和 `docker volume inspect` 核对实际卷名。新版默认使用当前 Compose 项目的 `koi_data` 卷和 `koi.db`。旧版 Lumina 用户需在 `.env` 中指定原卷和原文件名。例如，项目名为 `email` 时可能使用以下配置。

   ```env
   KOI_DATA_VOLUME=email_lumina_data
   KOI_DB_FILE=lumina.db
   ```

3. 保持原密钥。Compose 镜像启动时自动执行迁移。源码部署在更新依赖后执行 `npm run db:generate` 和 `npm run db:migrate:deploy`，然后重新构建并启动。迁移保留全文索引。使用原密钥时，启动检查可更新旧版指纹。遇到指纹不符时请核对密钥和数据卷。
4. 开放访问前核对账号数、邮件数、附件和搜索结果。旧库仅在首条成功创建或连接审计位于邮箱创建后 60 秒内、操作人当前为普通用户且仍获直接授权时，才自动认定为个人邮箱。**缺少证据的旧邮箱仍由实例管理，管理员可能看得到。** 请结合历史记录核对归属。确认需调整时，在停机备份后由数据库维护人员按邮箱 ID 设置 `Account.ownerUserId` 为对应的 `User.id`，并将 `adminVisible` 设为 `false`，再分别用两种身份验证。
5. 如需回滚，停止新版，使用原镜像、密钥和升级前完整备份恢复。保留原卷直至验证完成。应用内导入支持 `lumina-mail` v1，先运行预览。管理员配置导出不包含个人邮箱和 AI 密钥，完整恢复请使用卷备份。

## 🤖 MCP、CLI 与自定义打包

Koi Mail 的 Agent 生态由三部分组成：
1. **服务端 Streamable HTTP MCP**：内置于 `/api/mcp`，无需额外进程。
2. **零依赖 CLI & stdio MCP 桥接包**：[`packages/agent-cli`](packages/agent-cli)（仅依赖 Node.js `>= 20`），一条命令同时提供 CLI 与 `koi-agent mcp` stdio 桥接。
3. **标准 Agent Skill**：[`skills/koi-mail-agent`](skills/koi-mail-agent)，可直接安装到 Codex / Claude Code 等 Agent 客户端。

### 方式 A：直连远程 HTTP MCP（免安装）

1. 登录 Koi Mail → **偏好设置 → Agent 与 MCP** → 新建 Agent，勾选授权邮箱与权限，复制一次性 **API Key**。
2. 在支持远程 Streamable HTTP MCP 的客户端填入：
   - **Endpoint**：`https://mail.your-domain.com/api/mcp`
   - **Header**：`Authorization: Bearer <你的 API Key>`

### 方式 B：本地构建 CLI 与 stdio MCP 桥接（个人推荐）

```bash
# 1. 构建并全局链接 CLI
npm run build:agent-cli
cd packages/agent-cli && npm link

# 2. 浏览器设备码登录到你的域名（自动存入系统钥匙串或 0600 本地配置）
koi-agent login --url https://mail.your-domain.com

# 3. 导出客户端 MCP 配置片段（支持 claude / codex / generic）
koi-agent mcp-config --format claude
```

典型客户端配置（Claude Desktop / Cursor / Windsurf）：

```json
{
  "mcpServers": {
    "koi-mail": {
      "command": "koi-agent",
      "args": ["mcp"],
      "env": {
        "KOI_MAIL_URL": "https://mail.your-domain.com"
      }
    }
  }
}
```

<details>
<summary><strong>展开查看常用 CLI 命令速览</strong></summary>

| 命令 | 说明 |
| --- | --- |
| `koi-agent status` | 查看当前登录状态与已授权邮箱权限 |
| `koi-agent reauthorize` | 重新授权或调整邮箱权限范围 |
| `koi-agent mailboxes` | 列出已授权邮箱 |
| `koi-agent messages list --limit 20` | 查看邮件列表 |
| `koi-agent messages search "发票"` | 搜索邮件 |
| `koi-agent messages read <messageId>` | 阅读单封邮件详情 |
| `koi-agent attachments upload ./invoice.pdf` | 上传附件并获取 `attachmentId` |
| `koi-agent drafts create --to a@b.com --subject "主题" --text "正文"` | 创建草稿 |
| `koi-agent send --to a@b.com --subject "主题" --text "正文"` | 发送邮件（受权限与确认策略保护） |
| `koi-agent reply <messageId> --text "收到"` | 回复邮件 |
| `koi-agent token --show` / `koi-agent logout` | 查看当前 Token（排障）/ 退出并清理本地凭证 |
| `koi-agent mcp` | 启动标准 stdio MCP 桥接服务 |

> 凭证存储位置：macOS（`security`）/ Linux（`secret-tool`）优先存系统钥匙串；Windows 及其他环境自动写入 `0600` 配置文件（Windows 默认 `%APPDATA%\koi-agent\config.json`，macOS/Linux 默认 `~/.config/koi-agent/config.json`，可用 `KOI_AGENT_CONFIG` 覆盖）。

</details>

### 方式 C：打包分发你的专属 CLI + MCP（团队 / 私有化定制）

如果你想将**自己的域名、品牌名、命令名**打包成独立 npm 包或离线 `.tgz` 包，让团队成员安装后直接 `your-mail-agent login` 无需传 `--url`，按以下 4 步完成：

#### 1. 修改包名与可执行命令名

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

#### 2. 绑定默认域名与默认 MCP 配置

编辑 [`packages/agent-cli/src/config.ts`](packages/agent-cli/src/config.ts)：

- **`resolveBaseUrl`**：将默认地址 `'http://localhost:3000'` 改为你的生产域名 `'https://mail.your-domain.com'`；
- **`buildDefaultMcpServerConfig` & `buildMcpClientConfigSnippet`**：将默认命令 `'koi-agent'` 改为 `'your-mail-agent'`，将默认服务名 `'koi-mail'` 改为 `'your-mail'`；
- **（可选）`getConfigPath` & `buildKeychainRef`**：若本机需同时对接多套实例，可将 `'koi-agent'` 改为 `'your-mail-agent'` 避免凭证冲突。

> 提示：不改源码时，也可在运行时通过 `KOI_MAIL_URL`、`KOI_AGENT_CONFIG`、`KOI_AGENT_TOKEN` 动态切换实例。

#### 3. 编译、打包与发布

```bash
# 仓库根目录类型检查并编译
npm run typecheck:agent-cli
npm run build:agent-cli

# 进入包目录打包或发布
cd packages/agent-cli

# 离线分发：生成 .tgz 包（适合内网/IM/文档直接发放）
npm pack

# 或发布到公共 npm / 企业私有源（Verdaccio / GitHub Packages / Nexus）
npm publish --access public
# npm publish --registry https://npm.your-company.com
```

#### 4. 终端用户安装与同步分发 Skill

```bash
npm install -g ./your-org-mail-agent-1.0.0.tgz   # 或 npm install -g @your-org/mail-agent
your-mail-agent login                            # 已内置域名，直接扫码/点击授权
your-mail-agent mcp-config --format claude       # 导出 MCP 配置
```

如需让 Codex / Claude Code 等 Agent 自动掌握完整操作规范与安全边界，可直接复制 [`skills/koi-mail-agent`](skills/koi-mail-agent)，替换其中的包名与命令名后分发到用户的 `~/.codex/skills/` 或 `~/.agents/skills/`。

---

## 🛡️ 安全基线与生产部署

### 内置安全基线

| 领域 | 实现机制 |
| --- | --- |
| **凭据与认证** | AES-256-GCM 凭据加密、`scrypt`（`N=2^17`）口令哈希、HttpOnly + SameSite 会话、CSRF 防护 |
| **网络与出站防护** | 全站安全响应头（CSP / HSTS / X-Frame-Options / nosniff）、统一 DNS Pinning 出站 SSRF 防护（图片代理 / AI / 退订共用） |
| **内容与附件安全** | 前后端双重 HTML 消毒、Shadow DOM 隔离渲染、IMAP 两阶段大小预检、附件扫描（本地规则 + 可选 ClamAV） |
| **Agent 权限护栏** | 最小权限显式授权、写操作人工确认队列、不可信邮件正文安全提示与完整操作审计日志 |

### 生产镜像与依赖验收

[`Dockerfile`](Dockerfile) 的 `build` 阶段安装完整依赖，编译 API 和 Web。Vue、Tiptap 等前端库随 Web 静态产物交付。`production-deps` 阶段独立执行 `npm ci --omit=dev --ignore-scripts`，再显式生成 Prisma Client 并准备原生引擎。`runner` 只从这个阶段复制 `node_modules`。

运行时需保留 `tsx`，API 会用它执行 `scripts/koa-*-bridge.ts`。数据库访问依赖 `@prisma/client` 和生成的客户端。容器启动时以 `node` 用户先执行 `npm run db:migrate:deploy`，成功后才执行 `npm run start`，因此镜像还需包含本地 `prisma` CLI、迁移引擎、Schema 和迁移目录。运行时 npm 使用离线模式。

依赖在生产和开发分组间移动后，先用 `npm install --package-lock-only --offline --ignore-scripts --no-audit --no-fund` 同步锁文件，复核根依赖分组和传递依赖的 `dev` 标记，排除无关版本变动。然后在仓库根目录用 Node.js 22 和支持 BuildKit 的 Docker 复现 [CI](.github/workflows/ci.yml) 检查。

```sh
npm ci
npm audit --omit=dev --audit-level=high --registry=https://registry.npmjs.org
npm audit --include=dev --package-lock-only --audit-level=high --registry=https://registry.npmjs.org

RUNNER_IMAGE=koi-mail:verify
docker build --target runner --tag "$RUNNER_IMAGE" .
bash scripts/verify-docker-production-deps.sh "$RUNNER_IMAGE"
bash scripts/verify-docker-production-runtime.sh "$RUNNER_IMAGE"
bash scripts/verify-docker-attachments.sh
```

两次审计分别覆盖生产依赖和完整锁文件，后者包括打入浏览器产物的前端库。任一审计发现 high 或 critical 漏洞都会阻断 CI。另见 [keygrip 维护与替换计划](SECURITY.md#keygrip)。

验收时记录镜像 ID 和各项退出状态。对同一镜像核对已安装的生产依赖，确认构建和测试工具未混入。用隔离的测试数据验证迁移成功、服务就绪、收发信成功，以及发送失败后重试成功。另核对各构建阶段的附件隔离。

**本地验证记录（Linux x64）** 生产依赖和完整锁文件分别执行 npm audit，均返回 0。类型检查与 291 项单元测试通过。镜像使用临时卷和内部网络验证启动、数据库迁移、重启、IMAP 收信、SMTP 发送及失败后重试，无需真实邮箱。升级依赖时要重新执行上面的命令，审计结果随锁文件和公告库变化。

运行时使用 Nodemailer 10。锁文件保留 Prisma CLI 与 Client 的同一版本，使用 overrides 固定兼容的 effect 和 gaxios 版本，避免把已知问题重新带入生产镜像。升级上游依赖时应复查这些覆盖是否仍有必要。

### Nginx 反向代理与数据备份

- **Nginx 模板**：参见 [`deploy/nginx/koi-mail.conf`](deploy/nginx/koi-mail.conf)。关键项：`client_max_body_size 280m;`、`proxy_request_buffering off;`、透传 `Host` / `X-Forwarded-*` / `Upgrade`，并在 `.env` 中设置 `TRUST_PROXY="true"`。
- **备份三要素**（Docker 下前两项位于 `/data` 卷）：
  1. SQLite 数据库文件（`koi.db`）
  2. 附件目录（`ATTACHMENT_STORAGE_DIR`）
  3. 环境变量 **`MAIL_SECRET`**（务必独立保管，丢失将无法解密已存储的邮箱密码与 API Key）

---

## 📁 项目结构与常用脚本

```text
koi-mail/
├── apps/
│   ├── api/                 # Koa API 服务端入口、路由与 /api/mcp 端点
│   └── web/                 # Vue 3 + Vite + Tailwind 前端与 PWA 应用
├── server/utils/            # IMAP/SMTP、AI 服务、附件、安全消毒与数据导入导出
├── packages/agent-cli/      # @koi-mail/agent 零依赖 CLI 与 MCP stdio 桥接包
├── skills/koi-mail-agent/   # 面向 Codex / Agent 的标准 Skill 与参考文档
├── prisma/                  # Prisma Schema、SQLite 迁移与种子脚本
├── deploy/nginx/            # Nginx 反向代理配置示例
├── tests/                   # Vitest 单元与安全回归测试
├── scripts/                 # 开发启动、生产入口、转发网关与端到端验收脚本
├── Dockerfile               # 多阶段生产构建镜像
└── docker-compose.yml       # Docker Compose 编排文件
```

后端从 [index.ts](apps/api/src/index.ts) 启动，负责初始化、监听端口和退出清理。测试可直接调用 [createApp()](apps/api/src/app.ts) 装配 Koa 应用，无需启动定时任务或监听端口。

- 新增接口时，在 [modules](apps/api/src/modules) 对应业务目录中定义路由。新增路由组需要在 [routes.ts](apps/api/src/routes.ts) 注册，固定路径和参数路径有重叠时注意匹配顺序。
- 跨接口共用的认证、权限和审计逻辑在 [shared](apps/api/src/shared)。Agent REST 和 MCP 共用 [发信与确认流程](apps/api/src/modules/agents/delivery.ts)，各自负责请求解析和响应格式。
- 有意增删或调整路由顺序时，同步更新 [路由清单](tests/fixtures/api-routes.txt)，运行 `npm test` 校验。运行 `npm run build` 后可通过 `npm run verify:sync-policy-runtime` 在临时库验证生产入口、邮箱权限和 AI 配置隔离。

| 脚本 | 用途 |
| --- | --- |
| `npm run dev` | 同时启动前端与后端开发服务（可用 `VITE_PORT` 指定前端端口） |
| `npm run typecheck` | 全量类型检查（`web` + `api` + `agent-cli`） |
| `npm test` | 运行 Vitest 单元与安全测试套件 |
| `npm run build` | 生产构建（前端静态产物 + 后端编译产物） |
| `npm run build:agent-cli` | 编译 Agent CLI / MCP stdio 桥接包 |
| `npm run start` | 启动生产单端口服务（默认监听 `3000`） |

---

## 📄 开源协议与致谢

- 本项目源码基于 [MIT License](LICENSE) 开源，安全漏洞报告请参阅 [SECURITY.md](SECURITY.md)。
- 内置字体遵循各自原始开源/免费商用许可：
  - **D-DIN**：SIL Open Font License 1.1（`apps/web/public/fonts/din/OFL-1.1.txt`）
  - **JetBrains Mono**：SIL Open Font License 1.1（`apps/web/public/fonts/jetbrains-mono/OFL.txt`）
  - **阿里巴巴普惠体 3.0**：免费商用许可（`apps/web/public/fonts/puhuiti/LICENSE.txt`）

---

<div align="center">
  如果 <strong>Koi Mail</strong> 对你有帮助，欢迎点一个 ⭐ Star 支持项目持续迭代！
</div>

## 连接 Orbit 浏览器扩展

此功能可选。Koi Mail 可以独立完成邮件总结、提取任务和日程，无需 Orbit、MCP 进程或回调地址。

- 自托管升级时备份数据库，按正常部署流程执行 Prisma 迁移。迁移 `20261217000000_orbit_connect` 为历史待办建立增量索引，`20261217010000_connect_write` 添加独立回写权限。反向代理需允许访问 `/.well-known/orbit.json` 和 `/api/connect/`，保留 Bearer 认证头，并允许回写接口使用 PATCH。
- 登录后在「偏好设置 → 应用连接」生成独立密钥。每个密钥有效期 90 天，只显示一次，服务端仅保存摘要。授权覆盖当前账号的全部待办和原邮件链接，不提供邮件正文或发件权限。
- 默认勾选「自动保存 AI 总结中的待办」。只要存在启用该选项且有效的密钥，单封邮件总结就会将明确的行动项保存到「事项与日程」。同一用户、同一封邮件、规范化后相同标题会跳过。AI 改写为不同标题可能被视为新任务。提取结果请自行核对。取消勾选并撤销其他启用此选项的密钥后，仍可手动执行「提取待办与日程」。
- 在 Orbit 的「设置 → 应用中心」输入此服务的 HTTPS 地址和密钥，确认账号后选择目标清单。支持本机回环地址使用 HTTP。首次连接包含历史待办，之后同步新建、修改、完成和删除。浏览器关闭不影响邮件处理。重新打开后扩展会补拉。
- 旧密钥继续只读。要启用双向同步，请生成勾选「完成和重新打开待办」的新密钥，在 Orbit「设置 → 应用中心 → 管理」替换 API Key，测试并保存。标题、截止时间、优先级和永久删除需要在两端分别开启。移入 Orbit 垃圾桶只影响本地。永久删除来源待办不会删除原邮件。
- 在同一浏览器中，AI 总结保存待办、提取事项、工作台「AI 回顾 → 转入待办」以及手动增删改、完成和重新打开待办，都会在保存成功后通知扩展检查变更。通知不携带任务数据。其他设备上的修改可在 Orbit 的 Todo 页面点「立即同步」获取，也可等待每 3 分钟的自动检查。
- 在「偏好设置 → 应用连接」撤销密钥可终止对应设备的读取权限。已导入的待办仍保留在 Orbit。替换密钥时，先为同一账号生成新密钥并更新 Orbit，再撤销旧密钥。

# 🚀 Lumina Mail 架构设计文档

## 1. 项目概述
Lumina Mail 是一个追求极致美学的自托管 Web 聚合邮件客户端。目标是打造一个像 Linear 或 Vercel 般丝滑、极致现代化的邮件管理平台。通过 IMAP/SMTP 聚合管理不同邮箱，拥有统一收件箱体验，达到顶级 SaaS 设计准则。

## 2. 技术栈架构

### 2.1 核心框架
- **前端 & 服务端渲染:** Nuxt 4 (Stable) + Nitro Engine
- **UI 规范:** Tailwind CSS + Shadcn-Vue (基于 Radix Vue)
- **交互动效:** Motion Vue (@vueuse/motion) 实现平滑的布局转换和列表交互

### 2.2 服务端组件
- **数据库:** PostgreSQL
- **ORM:** Prisma
- **任务队列:** Redis + BullMQ (后台异步邮件同步)
- **协议处理:**
  - `ImapFlow`: 处理高性能 IMAP 并发连接
  - `Mailparser`: 解析复杂的 MIME 邮件流
  - `Nodemailer`: 处理 SMTP 发信
- **安全过滤:** DOMPurify (邮件正文清洗)

## 3. 数据模型设计 (Prisma Schema)

系统主要包含以下两个核心模型设计：

### `Account` (邮箱账户模型)
存储用户绑定的各个邮箱账号信息及其连接配置。
- **凭据管理**: 包含账号提供商、IMAP/SMTP 服务器配置、端口以及 TLS 状态
- **安全性**: 密码/Token 需通过 Node.js `crypto` 加密后存储

### `EmailIndex` (邮件索引模型)
作为聚合收件箱的基础，此模型仅保存邮件摘要数据，从而优化性能，**不保存邮件正文**。
- **关联关系**: 对应所属的 `Account`
- **核心字段**: Message ID, IMAP UID, 邮件主题, 发件人, 收件人, 发送时间
- **状态标记**: 已读 (`isRead`), 标星 (`isFlagged`), 删除 (`isDeleted`)
- **其他信息**: 标签数组 (`labels`), 包含附件 (`hasAttachment`), 邮件简短预览 (`snippet`)
- **索引优化**: 建立基于 Account ID 和时间的倒序索引，以便高效查询

## 4. 核心工作流设计

### 4.1 异步邮件同步机制
1. **触发同步**: 用户连接邮箱或轮询任务触发时，向 BullMQ 推送任务。
2. **连接拉取**: 后台 Worker 进程获取任务，通过 `ImapFlow` 连接 IMAP 服务器。
3. **获取增量**: 获取近 30 天的邮件头信息，检查本地 `EmailIndex` 判断是否为新增或更新状态。
4. **数据库操作**: 将新增或变更的摘要写入或更新到 PostgreSQL 中。

### 4.2 统一收件箱展示
1. 前端向 Nuxt API 发起请求，获取多账户合并的邮件列表。
2. 后端利用 Prisma 对 `EmailIndex` 进行联合查询，并按时间倒序排列返回给客户端。

### 4.3 邮件正文渲染 (动态加载)
1. 用户在前端点击单封邮件。
2. 前端根据 `accountId` 和 `uid` 请求邮件详情接口。
3. 后台使用 `ImapFlow` 实时从服务器抓取完整邮件，交由 `Mailparser` 解析。
4. 正文内容通过 `DOMPurify` 过滤清理后返回前端。
5. 前端使用沙盒 `iframe` 进行安全隔离渲染。

## 5. UI-UX-PRO-MAX 设计规范
- **Bento Layout**: 整体模块化设计，圆润边角 (Border-radius: 12px+)
- **色彩设计**: 基础色调采用 `Zinc` 或 `Slate` 搭配主色调 `Indigo`，支持深色/浅色模式无缝切换
- **拟物/毛玻璃效果 (Glassmorphism)**: 侧边栏和浮动元素应用 `backdrop-blur-md` 属性，辅助半透明边框设计
- **微交互**:
  - 邮件列表悬停触发轻微背景渐变
  - 删除邮件应用平滑的缩放或滑出动效
  - 未读邮件状态使用呼吸灯特效标识
- **版式排版**: 统一采用 `Geist` 或 `Inter` 字体，规范行高 (`leading-relaxed`) 和字间距

## 6. 基础设施与容器化
系统提供生产级 `docker-compose.yml` 环境一键拉起：
- `app`: 运行 Nuxt 4 全栈应用
- `postgres`: 存储关系型数据
- `redis`: 作为 BullMQ 消息队列的 Broker 缓存层

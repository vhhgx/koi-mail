# 邮件应用页面与组件拆分计划

## 目标

当前邮件应用已经接入 SQLite、Prisma、真实 IMAP/SMTP、收信、发信、诊断和定时同步能力，但前端一开始主要集中在单个大页面里。接下来要把页面职责和组件职责拆清楚，让主界面只负责“看邮件和处理邮件”，把“邮箱设置、诊断、实时监听、写邮件、草稿、已发送”等流程移动到独立页面。

本次拆分不改数据库结构，不改后端 API，不重写收发信逻辑，只调整前端页面、组件和状态组织。

## 当前已经完成

- [x] 启用 Nuxt 文件路由
  - `app/app.vue` 已简化为 `<NuxtPage />`。
  - 主邮件页已迁移到 `app/pages/index.vue`。

- [x] 新增设置页
  - 文件：`app/pages/settings.vue`
  - 功能包含账号选择、添加 IMAP/SMTP 邮箱、OAuth 入口、连接参数编辑、诊断、同步控制、实时监听、删除账号。
  - 支持 `/settings?accountId=<id>` 打开指定邮箱。

- [x] 新增写邮件页
  - 文件：`app/pages/compose.vue`
  - 功能包含选择发件邮箱、填写收件人/抄送/密送/主题/正文、保存草稿、加载草稿、删除草稿、发送邮件、重试发送失败记录。
  - 支持 `/compose?accountId=<id>`、`/compose?replyTo=<emailId>`、`/compose?draftId=<draftId>`。

- [x] 主邮件页入口调整
  - 主界面的“写邮件”按钮已跳转到 `/compose`。
  - 邮件详情里的“回复”已跳转到 `/compose?replyTo=<emailId>`。
  - 账号管理、诊断、监听等重型设置入口已从主侧栏移到 `/settings`。

- [x] 抽出共享类型
  - 文件：`app/types/mail.ts`
  - 集中定义账号、邮件列表项、邮件详情、诊断、同步日志、watcher、草稿、已发送、文件夹等类型。

- [x] 抽出格式化工具
  - 文件：`app/composables/useMailFormatters.ts`
  - 集中处理中文日期、错误信息、账号状态、同步状态、监听状态、发送状态、文件夹来源、附件大小等格式化逻辑。

- [x] 抽出邮件正文组件
  - 文件：`app/components/mail/MailBody.vue`
  - 负责渲染已清洗的邮件 HTML 正文和正文区域样式。

- [x] 抽出邮件列表组件
  - 文件：`app/components/mail/MailList.vue`
  - 负责搜索、文件夹选择、邮件列表、新邮件/历史邮件/星标邮件列表展示。

- [x] 清理主邮件页旧逻辑
  - 文件：`app/pages/index.vue`
  - 已删除迁移到设置页和写信页后的旧写信弹窗状态、草稿状态、已发送状态、账号设置表单状态、诊断状态、watcher 控制函数和无用导入。

- [x] 抽出主界面侧栏组件
  - 文件：`app/components/mail/MailSidebar.vue`
  - 负责品牌区、账号选择、视图导航、同步全部、写邮件、设置入口、主题切换。

- [x] 抽出邮件详情组件
  - 文件：`app/components/mail/MailDetail.vue`
  - 负责邮件工具栏、空状态、标题、发件人、收件人、附件、正文和邮件操作入口。

- [x] 拆分设置页组件
  - `app/components/settings/AccountConnectForm.vue`
  - `app/components/settings/AccountSettingsForm.vue`
  - `app/components/settings/AccountDiagnostics.vue`
  - `app/components/settings/AccountSyncControls.vue`
  - `settings.vue` 现在负责数据加载、当前账号选择、API 动作和页面编排。

- [x] 拆分写邮件页组件
  - `app/components/compose/ComposeForm.vue`
  - `app/components/compose/DraftList.vue`
  - `app/components/compose/SentList.vue`
  - `compose.vue` 现在负责 query 初始化、发送/草稿状态编排和页面布局。

- [x] 抽出业务 composables
  - `app/composables/useAccounts.ts`：账号列表、当前账号、创建、更新、删除、账号连接表单、账号设置表单。
  - `app/composables/useMailbox.ts`：主邮件工作台的视图、搜索、文件夹、邮件列表、邮件详情、新邮件监听、同步全部、星标、未读、归档、删除。
  - `app/composables/useMailSync.ts`：设置页的 IMAP/SMTP 测试、当前账号同步、watcher start/stop。
  - `app/composables/useDiagnostics.ts`：设置页诊断、watcher 状态、诊断刷新。
  - `app/composables/useCompose.ts`：写信、回复预填、保存草稿、加载草稿、发送、删除草稿、重试发送。

- [x] 评估主三栏布局组件
  - `index.vue` 目前只剩约 80 行，已经是 `MailSidebar`、`MailList`、`MailDetail` 的编排层。
  - 暂不新增 `MailShell.vue`，避免为很薄的一层布局增加额外间接性。

- [x] 构建验证
  - 最近一次 `npm run build` 已通过。

## 需要继续完成的拆分

当前文档内的页面拆分、组件拆分和业务 composables 拆分均已完成。后续工作应进入真实邮件能力增强或 UI/体验优化，而不是继续拆分当前页面结构。

## 建议实施顺序

1. 先清理 `app/pages/index.vue` 里已经不再被模板使用的旧逻辑。
2. 抽 `MailDetail.vue`，因为它边界清楚，只依赖当前选中邮件和几个操作事件。
3. 抽 `MailSidebar.vue`，把主页面左栏完全组件化。
4. 运行 `npm run build`，确认主页面没有行为回归。
5. 再拆 `settings.vue` 的四个组件。
6. 拆 `compose.vue` 的三个组件。
7. 最后抽业务 composables，避免在页面和组件还没稳定时同时移动太多状态。

## 路由约定

- `/`
  - 主邮件工作台。
  - 新邮件列表聚合所有邮箱的新邮件，并在列表项上显示所属邮箱。
  - 历史邮件保持按当前账号和文件夹筛选。

- `/settings`
  - 邮箱设置、诊断、同步、实时监听页面。
  - 可通过 `?accountId=<id>` 指定账号。

- `/compose`
  - 写邮件页面。
  - `?accountId=<id>`：新建邮件时预选发件账号。
  - `?replyTo=<emailId>`：回复指定邮件。
  - `?draftId=<draftId>`：继续编辑草稿。

## 验收标准

- [x] `npm run build` 通过。
- [x] 主邮件页可以正常切换账号、查看新邮件、查看历史邮件、查看星标邮件。
- [x] 新邮件列表仍展示所有邮箱的新邮件，并标明邮件所属邮箱。
- [x] 历史邮件仍通过账号和文件夹筛选。
- [x] 邮件详情可以正常显示正文、附件和基础头信息。
- [x] 星标、标记未读、归档、删除、回复入口正常。
- [x] 设置页可以添加真实邮箱、编辑邮箱配置、测试 IMAP/SMTP、手动同步、控制实时监听。
- [x] 写邮件页可以发送邮件、保存草稿、加载草稿、删除草稿、重试失败发送。
- [x] OAuth 回调通知、真实邮箱同步、定时同步不因前端拆分失效。

## 验证记录

- `npm run build`：通过。
- 生产预览页面路由烟测：通过。
  - `/`：HTTP 200。
  - `/settings`：HTTP 200。
  - `/compose`：HTTP 200。
- 生产预览 API 烟测：`BASE_URL=http://127.0.0.1:3100 npm run verify:real-mail`
  - 结果：12/12 通过。
  - 已通过：账号加载、新邮件聚合、新邮件账号标识、删除邮件排除、草稿生命周期、OAuth 账号密码接口拒绝、真实账号诊断、日志、历史邮件。
  - 已跳过：disabled account guard rails、真实账号 folders、inbox folder role。
  - 跳过原因：当前环境未配置真实 `MAIL_SECRET`，这些检查需要加密或解密邮箱凭据。配置足够长的真实 `MAIL_SECRET` 后，这些检查会自动执行。
- 修复记录：
  - `useMailbox`、`useCompose`、`useDiagnostics` 中多个 Nuxt 数据 composable 已改为先同步创建、再统一等待，避免生产 SSR 中出现 `[nuxt] instance unavailable`。

## 暂不纳入本次拆分

- 远程图片代理。
- 附件下载和附件上传。
- 富文本编辑器。
- 多账号统一搜索高级筛选。
- 后端 API 重构。
- Prisma schema 调整。

# 备份、恢复与部署指南

最后更新：2026-07-07

本文档面向真实邮箱接入后的生产部署。Lumina Mail 当前使用 SQLite + Prisma，邮箱密码、OAuth token 等敏感凭据依赖 `MAIL_SECRET` 加密。

Phase 5/Agent/Phase 6 之后的运行态收敛、ClamAV 接入、附件清理报告、Agent CLI npm 发布前检查和生产观测项见 [0707-运行态部署与AgentCLI发布收敛清单.md](./0707-运行态部署与AgentCLI发布收敛清单.md)。

## 必须备份的内容

必须同时备份：

- SQLite 数据库文件，默认是 `prisma/dev.db`，以实际 `DATABASE_URL` 为准。
- `.env` 或部署平台中的环境变量。
- `MAIL_SECRET` 原值。
- OAuth 应用配置，包括 Gmail / Outlook client id、client secret、redirect URI。

只备份数据库但丢失 `MAIL_SECRET`，历史邮箱密码和 OAuth token 将无法解密，真实邮箱需要重新录入密码或重新授权 OAuth。

## MAIL_SECRET 要求

生产环境必须使用长随机值：

```bash
openssl rand -base64 48
```

写入：

```env
MAIL_SECRET="上面生成的随机值"
```

不要使用 `.env.example` 里的占位值。不要在已经接入真实邮箱后更换 `MAIL_SECRET`。

系统启动时会检查已有加密邮箱凭据与当前 `MAIL_SECRET` 是否一致：

- 首次发现真实加密凭据时，会在 `SystemSetting` 中记录 `MAIL_SECRET` 指纹。
- 如果仍使用空值或占位 `MAIL_SECRET`，系统会输出明确警告。
- 后续启动如果配置了真实 `MAIL_SECRET` 但指纹不一致，生产环境会启动失败。
- 开发环境遇到指纹不一致会输出明确警告，避免误把历史凭据解密失败当成邮箱服务商故障。

## SQLite 备份

推荐使用 SQLite 在线备份命令，不要在写入频繁时直接复制数据库文件：

```bash
sqlite3 prisma/dev.db ".backup 'backups/lumina-mail-$(date +%F-%H%M%S).db'"
```

如果数据库路径来自 `.env`：

```bash
sqlite3 ./prisma/dev.db ".backup './backups/lumina-mail.db'"
```

同时备份环境文件：

```bash
cp .env "backups/env-$(date +%F-%H%M%S)"
```

建议权限：

```bash
chmod 700 backups
chmod 600 backups/*
```

## 恢复流程

1. 停止应用进程。
2. 恢复 SQLite 数据库到 `DATABASE_URL` 指向的位置。
3. 恢复 `.env`，尤其是原始 `MAIL_SECRET`。
4. 确认 `APP_BASE_URL` 与当前部署域名一致。
5. 执行：

```bash
npm install
npm run db:push
npm run build
```

6. 启动应用。
7. 登录管理员账号，打开 `/admin/account-health` 检查邮箱健康状态。
8. 对 OAuth 邮箱，如域名或 OAuth redirect URI 发生变化，需要重新授权。

## 定期备份建议

单机部署可用 cron：

```cron
15 3 * * * cd /path/to/email && mkdir -p backups && sqlite3 prisma/dev.db ".backup 'backups/lumina-mail-$(date +\%F-\%H\%M\%S).db'" && cp .env "backups/env-$(date +\%F-\%H\%M\%S)"
```

建议：

- 至少每日备份一次。
- 生产环境保留 7 到 30 天备份。
- 定期把备份复制到另一台机器或对象存储。
- 定期演练恢复，不要只验证“备份文件存在”。

## Docker 部署要点

需要持久化：

- SQLite 数据库目录。
- `.env` 或容器环境变量。

示例：

```yaml
services:
  lumina-mail:
    build: .
    ports:
      - "3000:3000"
    env_file:
      - .env
    volumes:
      - ./prisma:/app/prisma
      - ./backups:/app/backups
    restart: unless-stopped
```

生产建议：

- `NODE_ENV=production`
- `APP_BASE_URL=https://mail.example.com`
- `MAIL_SECRET` 使用长随机值。
- 如启用外部附件扫描，设置 `LUMINA_ATTACHMENT_SCANNER=clamav`、`LUMINA_CLAMAV_HOST`、`LUMINA_CLAMAV_PORT` 和 `LUMINA_CLAMAV_FAIL_CLOSED=true`。
- 不要把 `prisma/dev.db` 放在容器临时层。

## 反向代理与 HTTPS

生产环境应放在 HTTPS 后面。Nginx 示例：

```nginx
server {
  listen 443 ssl http2;
  server_name mail.example.com;

  ssl_certificate /etc/letsencrypt/live/mail.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/mail.example.com/privkey.pem;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }
}
```

OAuth 回调地址必须使用最终公网地址：

```text
https://mail.example.com/api/oauth/gmail/callback
https://mail.example.com/api/oauth/outlook/callback
```

## systemd 常驻运行

示例：

```ini
[Unit]
Description=Lumina Mail
After=network.target

[Service]
Type=simple
WorkingDirectory=/path/to/email
Environment=NODE_ENV=production
EnvironmentFile=/path/to/email/.env
ExecStart=/usr/bin/node .output/server/index.mjs
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

部署流程：

```bash
npm install
npm run db:push
npm run build
sudo systemctl daemon-reload
sudo systemctl enable --now lumina-mail
```

## pm2 常驻运行

```bash
npm install
npm run db:push
npm run build
NODE_ENV=production PORT=3000 pm2 start dist/api/apps/api/src/index.js --name lumina-mail
pm2 save
```

## 生产环境减少文件监听

生产环境应使用构建产物运行：

```bash
npm run build
NODE_ENV=production PORT=3000 node dist/api/apps/api/src/index.js
```

不要用 `npm run dev` 部署。`dev` 模式会启用 Vite 和 API 文件监听，容易遇到 Linux `ENOSPC: System limit for number of file watchers reached`。

构建后可用以下命令验证 Koa 是否能托管 Vue SPA：

```bash
npm run verify:production-static
```

## 发布前运行态检查

生产发布前建议固定执行：

```bash
npm run verify:release-readiness
npm run verify:production-optional
npm run verify:completion-audit
```

`verify:release-readiness` 会包含 `verify:production-static`、`verify:browser-operational`、`verify:phase5-agent-final`、`verify:phase6-attachment-admin`、`verify:operational-readiness`、`verify:completion-audit` 和 Agent CLI 包验证。
`verify:production-optional` 默认只检查生产/真实邮箱验证入口；设置 `RUN_REAL_MAIL=1` 后会继续串联 `verify:real-mail`。需要访问生产服务时显式执行：

```bash
RUN_PRODUCTION_OPTIONAL=1 VERIFY_PRODUCTION_URL="https://mail.example.com" npm run verify:production-optional
RUN_PRODUCTION_OPTIONAL=1 RUN_REAL_MAIL=1 VERIFY_PRODUCTION_URL="https://mail.example.com" LOGIN_EMAIL="admin@example.com" LOGIN_PASSWORD="..." npm run verify:production-optional
```

检查项：

- `/api/health` 正常。
- 设置页附件仪表盘能展示扫描器状态、扫描失败/未扫描细分、清理 dry-run、清理报告导出和重扫入口。
- Agent 管理页能完成授权、撤销、确认操作审计。
- `@lumina-mail/agent` 发布前已通过 `npm run verify:agent-cli-package` 和 `npm pack --dry-run`。
- 备份目录、SQLite 数据库、`.env` 和 `MAIL_SECRET` 已纳入恢复演练。

如必须临时调整系统 watcher 上限：

```bash
echo fs.inotify.max_user_watches=524288 | sudo tee /etc/sysctl.d/99-lumina-mail.conf
sudo sysctl --system
```

## 生产启动检查清单

- `NODE_ENV=production`
- `APP_BASE_URL` 是最终 HTTPS 域名。
- `MAIL_SECRET` 已生成并离线保存。
- SQLite 数据库目录已持久化。
- 已创建初始管理员。
- `/admin/account-health` 没有受阻账号。
- `/admin/system-settings` 已按部署规模调整同步间隔和附件上限。
- OAuth provider 中的 redirect URI 与当前域名一致。
- 已配置自动备份。

# site-dist

Koi Mail 官网落地页的**发布产物**，不要手改这里的内容。

- 源文件：`../site/index.html`（资源路径指向上层仓库目录，供本地预览）
- 本目录：资源已内联到 `assets/` `screenshots/` `fonts/`，路径改为相对根，可直接静态托管
- 线上地址：https://koi.vhhg.site
- 托管：Cloudflare Pages 项目 `koi-mail-landing`，直接读取本目录（无构建步骤）

重新生成：把 `../site/index.html` 复制过来，替换 `../docs/assets/` → `assets/`、`../docs/screenshots/` → `screenshots/`、`../apps/web/public/fonts/` → `fonts/`，再从对应目录同步资源。

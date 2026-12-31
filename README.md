# 文件快传

上传文件，得到一个分享链接，发给别人就能下载。普通 Node.js 版，可直接部署到 Simafri（Free Secured App Hosting，技术类型选 Node.js）。

## 能做什么

- 上传文件（单个不超过 10MB），自动生成 6 位分享码
- 打开 `https://你的域名/f/分享码` 就能下载原文件，下载次数会 +1
- 首页能看到全部文件：名字、大小、下载次数、分享链接，还能复制链接、删除文件
- 顶部显示已用存储 / 2GB

## 部署到 Simafri

1. 在 Simafri 新建 Free Secured App Hosting 应用，技术类型选 **Node.js**，绑定域名并按提示配 DNS。
2. 在控制台开通 **PostgreSQL** 数据库（会注入 `DATABASE_URL` 环境变量）。
3. 连接本仓库（分支 `main`），点 Publish。无需构建命令、无需发布后命令、无需额外环境变量。

入口是 `app.js`（`npm start`），监听 `process.env.PORT`，唯一依赖是 `pg`。文件内容存在 Postgres 的 `BYTEA` 字段里，总容量上限 2GB，不适合传大文件。

## 本地运行

```bash
npm install
DATABASE_URL=postgres://用户:密码@localhost:5432/库名 npm start
```

外部 Postgres 需要 SSL 时再加 `DATABASE_SSL=1`。

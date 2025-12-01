# Cloudflare Email Manager

一个基于 **Cloudflare Workers** + **D1 Database** + **Email Routing** 构建的无服务器（Serverless）域名邮箱管理系统。

它允许你使用自己的域名接收邮件、通过 Web 界面查看邮件、管理多用户，并支持通过 API 发送邮件。前端采用 Vue.js 构建，单文件部署，轻量且响应式。

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-orange?logo=cloudflare)
![Vue.js](https://img.shields.io/badge/Frontend-Vue.js-green?logo=vue.js)

## ✨ 功能特性

* 📨 **邮件接收**：利用 Cloudflare Email Routing 自动捕获邮件并存储至 D1 数据库。
* 📤 **邮件发送**：集成 **Resend API**，支持以自定义域名发送邮件。
* 👥 **用户系统**：
    * 支持注册（仅限邀请码）和登录。
    * **角色权限**：区分普通用户和管理员。
    * **状态管理**：管理员可封禁/解封用户（支持实时踢下线）。
* 🛡️ **域名控制**：管理员可动态添加/删除允许注册的邮箱后缀。
* 🔑 **邀请码机制**：管理员生成邀请码，可指定使用次数和赋予的角色（用户/管理员）。
* 📱 **响应式 UI**：完美适配 PC 和移动端，支持暗色模式风格。
* ⚡️ **高性能**：完全运行在 Cloudflare 边缘网络，无冷启动，速度极快。

## 🛠️ 技术栈

* **Runtime**: Cloudflare Workers (Node.js Compatibility Mode)
* **Database**: Cloudflare D1 (SQL)
* **Language**: TypeScript (Backend) / HTML + Vue.js 3 (Frontend)
* **Email Provider**: Cloudflare Email Routing (Inbound) / Resend (Outbound)

## 🚀 部署指南

### 前置要求

1.  一个托管在 Cloudflare 上的域名。
2.  本地安装了 Node.js 和 npm。
3.  Cloudflare 账号及 API 权限。
4.  [Resend](https://resend.com) 账号（用于发送邮件）。

### 1. 初始化项目

```bash
# 克隆仓库
git clone [https://github.com/wunamor/cloudflare-email-manager.git](https://github.com/wunamor/cloudflare-email-manager.git)
cd cloudflare-email-manager

# 安装依赖
npm install
```

### 2. 创建数据库

在 Cloudflare 创建一个 D1 数据库：

```bash
npx wrangler d1 create email-db
```

复制终端输出的 `database_id`，填入 `wrangler.jsonc` 文件中的 `database_id` 字段。

### 3. 配置 Resend (发送邮件)（没验证）

1.  在 Resend 后台添加你的域名并完成 DNS 验证（SPF/DKIM/DMARC）。
2.  获取 Resend API Key。
3.  将 API Key 设置为 Worker 的机密变量：

```bash
npx wrangler secret put RESEND_API_KEY
# 按提示输入你的 Resend API Key
```

### 4. 初始化数据库表结构

编辑 schema.sql 这个文件，将 “@wunamor.edu.pl” 变为你拥有的域名
 **注意**：“@” 不能省略

将表结构和初始数据同步到远程数据库：

```bash
npx wrangler d1 execute email-db --remote --file=./schema.sql
```

> **注意**：`schema.sql` 中包含了一个初始化的管理员注册码 `admin_init_888`，你可以稍后在数据库中修改或删除。

### 5. 部署

```bash
npx wrangler deploy
```

部署成功后，你会获得一个 Workers 的访问地址（例如 `https://your-project.workers.dev`，但默认已关闭），当然推荐绑定自定义域名。

### 6. 配置 Cloudflare Email Routing (关键)

为了让 Worker 能收到邮件，必须配置路由规则：

1.  登录 Cloudflare Dashboard -> 点击你的域名 -> **Email** -> **Routing Rules**。
2.  启用 Email Routing（如果自定义路由未启用，按提示添加 DNS 记录）。
3.  点击 **Create rule**：
    * **Custom address**: 选择 `Catch-all` (接收所有邮件) 或指定地址。
    * **Action**: 选择 `Send to a Worker`。
    * **Destination**: 选择刚才部署的 `my-email-box` Worker。
4.  保存。

## 📖 使用说明

### 首次登录与管理员设置

1.  打开你的网站地址。
2.  点击 **"申请注册"**。
3.  输入你的邮箱前缀。
4.  **注册邀请码**：输入 `admin_init_888`（这是初始化 SQL 中预设的超级管理员码）。
5.  注册成功后登录。

### 管理员功能

登录后，侧边栏会出现 "Console" 区域：

* **用户管理**：查看所有注册用户，可以封禁违规账号。
* **注册码管理**：生成新的邀请码。
    * 可以指定生成 **普通用户码** 或 **管理员码**。
    * 可以设置最大使用次数。
* **域名管理**：添加允许注册的邮箱后缀（例如 `@yourdomain.com`, `@vip.com`）。
* **发送邮件**：填写收件人、主题和正文，通过 Resend 发送邮件。

### 普通用户功能

* 查看收件箱（支持每10秒静默自动刷新）。
* 修改账户密码。

## 📂 项目结构

```Plaintext
├── public/
│   ├── index.html      # 前端单页应用代码
│   └── favicon.svg     # 网站图标
├── src/
│   └── index.ts        # 后端 Worker 逻辑 (API + 静态资源托管)
├── schema.sql          # 数据库表结构
├── wrangler.jsonc      # Cloudflare 配置文件
└── package.json
```

## ⚠️ 注意事项

1.  **DMARC 配置**：建议在 Cloudflare DNS 中添加 `_dmarc` TXT 记录（值为 `v=DMARC1; p=none;`），以提高邮件送达率。
2.  **安全性**：项目代码中包含 JWT 签名密钥，建议在生产环境中修改 `src/index.ts` 中的 `JWT_SECRET` 为复杂的随机字符串，或使用环境变量管理。
3.  **日志调试**：如果收不到邮件，可以使用 `npx wrangler tail` 查看实时日志排查错误。

## 🤝 贡献

欢迎提交 Issue 或 Pull Request 来改进这个项目！

## 📄 开源协议

[MIT](LICENSE)

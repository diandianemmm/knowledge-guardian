# DOWNLOAD-CENTER-3.2.1 · 下载中心

> 指令依据：3.2.1 MAX 第五部分「下载中心必须真正可用」。核心区分：**网页版 ≠ 完整源码**。

## 1. 三个入口

| 入口 | 含义 | 数据来源 | 未配置时 |
| --- | --- | --- | --- |
| 网页版 · 在线体验 | 部署方已经跑起来的服务，浏览器直接访问 | `NEXT_PUBLIC_WEB_APP_URL` | 「尚未配置在线体验 · 需设置 NEXT_PUBLIC_WEB_APP_URL」+ 本机登录入口 |
| 完整项目源码 | 自己部署用的工程；优先取发布包，其次克隆仓库 | `NEXT_PUBLIC_GITHUB_RELEASES_URL` / `NEXT_PUBLIC_GITHUB_REPO_URL` | 分别显示「发布页未配置」「正式发布包尚未发布」与「仓库未配置（这是源码入口，不是已验证的发布包）」 |
| 本机直接体验 | 当前机器已在跑服务时，直接登录 | 无（站内 `/login`） | 不适用 |

页面顶部明确写出「网页版是已部署好的服务，完整源码是自己部署的工程，两者不是同一个下载」。

## 2. 版本卡片字段

| 字段 | 来源 | 缺失时 |
| --- | --- | --- |
| 版本号 | `SITE_RELEASES`（与 `CHANGELOG.md` 一致） | — |
| 发布日期 | 同上 | — |
| 版本说明 / 更新点 | 同上 | — |
| 是否最新 | 与 `siteConfig.version` 比较 | — |
| 文件名 | `NEXT_PUBLIC_RELEASE_FILE` | 「未提供」 |
| 文件大小 | 未接自动统计 | 「未提供」 |
| SHA-256 | `NEXT_PUBLIC_RELEASE_SHA256` | 「未提供」 |
| 下载地址 | GitHub Releases（未配置时不给按钮） | 不生成 |

**不伪造版本记录**：没有 Release 就显示「正式发布包尚未发布，请前往 GitHub 查看源码」。

## 3. 从源码运行（可复制）

`npm install` → `cp .env.example .env` → `npm run db:migrate` → `npm run build && npm run start -- -p 3100`。
每条命令都有复制按钮：写入剪贴板成功显示「已复制」，失败显示「复制失败」，不会假成功。

## 4. 安全说明

- 发布包排除 `prisma/dev.db`、`.env`、`storage`、`test-results`；`scripts/pack-release.mjs` 打包后回读校验（required 齐全、无泄露）。
- 建议核对 SHA-256 后再运行；不从第三方镜像下载。
- 首次运行需迁移建库；沿用既有数据时先备份。

## 5. 验收

| 检查 | 结果 |
| --- | --- |
| 三个入口文案与未配置态 | `verify-site-max` 断言通过（含变量名出现、发布包未发布提示、两类下载区分） |
| 复制按钮真实反馈 | 状态从 `idle` 变为 `ok`/`fail` 且文案变化 |
| 5 档视口无横向溢出 | `/downloads` 在 1440/1024/768/390/360 全部通过 |
| axe | `/downloads` critical=0 serious=0 |

## 6. 未完成

- 文件大小与 SHA-256 未接入自动统计（需发布流水线写入 `release-check.json` 并同步到环境变量）。
- 历史版本只有当前三条记录，未与 GitHub Releases 自动同步。
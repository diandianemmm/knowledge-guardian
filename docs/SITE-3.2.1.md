# SITE-3.2.1 · 官网与下载中心（A2）

> 范围：产品官网、功能展示、下载中心、文档入口、FAQ、更新日志；配置化外链与「未配置态」降级。不含 MAX 视觉专项（A3）与在线体验托管。

## 1. 页面与路由

| 路由 | 内容 | 数据来源 |
| --- | --- | --- |
| `/site` | 首页：定位、六项核心能力、三张真实截图、在线体验/下载入口 | `siteConfig` + 静态内容 |
| `/site/features` | 八组功能细节（知识资产、检索、图谱、记忆、AI、安全、链接、效率）+ 当前边界 | 静态内容（与实现一致的描述） |
| `/site/downloads` | Windows 安装包 / 源码包 / 本机体验三入口、从源码运行四步、系统要求、数据与升级 | `siteConfig` |
| `/site/docs` | 文档分组索引（上手 / 设计与实现 / 质量与审计），指向工程内 `docs/` | 静态内容 |
| `/site/faq` | 八个可验证问答，含许可证未配置说明 | `siteConfig` |
| `/site/changelog` | 3.2.1 / 3.2.0 / 3.1.0 三个版本的真实变更 | 静态内容 |

## 2. 配置（唯一来源 `src/lib/site-config.ts`）

| 环境变量 | 用途 | 未配置时 |
| --- | --- | --- |
| `NEXT_PUBLIC_WEB_APP_URL` | 在线体验地址 | 显示「未配置」+ 变量名，不给外链 |
| `NEXT_PUBLIC_GITHUB_REPO_URL` | 源码仓库 | 同上 |
| `NEXT_PUBLIC_GITHUB_RELEASES_URL` | 安装包发布页 | 同上 |
| `NEXT_PUBLIC_DOCS_URL` | 在线文档站 | 同上，提示查看工程内 `docs/` |
| `NEXT_PUBLIC_PRODUCT_VERSION` | 展示版本 | 回退 `APP_VERSION`（3.2.1） |
| `NEXT_PUBLIC_LICENSE` | 许可证名称 | FAQ 中说明「尚未确定」 |

未配置时**不生成任何外部链接**（验证脚本断言 `a[href^=http]` 数量为 0），避免占位链接与死链。

## 3. 内容原则

- 只写能被工程验证的功能与数字：9 类知识、FTS5 + 向量双路、14 种桌宠动作、本地 SQLite。
- 边界直接写在页面上：PostgreSQL 未实测、ANN 未接入（`vectorTruncated` 标记）、队列为进程内单并发、安装包未签名。
- 截图取自仓库回归矩阵 `docs/screenshots-3.2/shots`（1440 视口），复制到 `public/screens/` 供站点引用，共 5 张。

## 4. 实测（`scripts/verify-site.mjs`）

- 六个页面 200、标题含品牌名、导航 6 项：6/6
- 首页/下载页/文档页未配置态写明环境变量名，且外链数为 0：3/3
- 站内导航 7 个链接无死链：1/1
- 5 张截图全部 200：1/1
- 1440 与 390 视口首页 `scrollWidth` 不超过视口：2/2

**合计 14 / 14 通过。**

## 5. 未做（如实）

- **SEO 资产**：未生成 `sitemap.xml`、`robots.txt`、OG 图片；当前只有 `metadata` 的 title/description/openGraph 基础字段。
- **在线体验托管**：本站不做托管，需部署方提供公开地址；本地只有 `/login` 入口。
- **截图覆盖**：站点只用 5 张 1440 截图，未做浅色主题与 390 移动端截图展示。
- **A3 MAX 视觉**：官网遵循现有设计令牌做克制排版，未纳入 MAX 视觉专项验收。
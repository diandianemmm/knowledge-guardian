# PRODUCT-WEBSITE-3.2.1 · 产品官网（MAX）

> 指令依据：`这次我建议直接把它提升为一个完整的产品官(1).txt`（1595 行，3.2.1 MAX）。
> 结论：官网从 `/site` 六页升级为**根级多页站点**（首页 / 功能总览 + 7 个详情页 / 下载中心 / 文档中心 / FAQ / 更新日志 / 关于），
> 与应用共用同一套设计令牌，所有外部地址统一走 `src/lib/site-config.ts`，未配置即如实降级。

## 1. 信息架构

| 路由 | 页面 | 说明 |
| --- | --- | --- |
| `/` | 首页 | Hero + 产品预览切换 + 三个核心价值 + 六项能力 + RAG 流程演示 + 在线体验/下载入口 + 当前边界 |
| `/features` | 功能总览 | 七个模块卡片，每张卡片链到详情 |
| `/features/[slug]` | 功能详情 ×7 | knowledge-base / ai-assistant / rag-search / knowledge-graph / ai-memory / notifications / security |
| `/downloads` | 下载中心 | 网页版 / 完整源码 / 本机体验三入口；版本卡片；从源码运行（可复制命令）；安全说明 |
| `/docs` | 文档中心 | 快速开始 / 本地安装 / Docker / 环境变量 / 备份恢复 / 故障排查，命令可复制 |
| `/faq` | 常见问题 | 8 条，折叠展开；许可证状态如实显示 |
| `/changelog` | 更新日志 | 3.2.1 / 3.2.0 / 3.1.0 |
| `/about` | 关于项目 | 定位、技术栈、开源许可状态、当前边界 |
| `/site/*` | 兼容重定向 | 307 → 对应的根级路由（旧链接与旧脚本不失效） |

## 2. 组件与数据

| 文件 | 职责 |
| --- | --- |
| `src/lib/site-config.ts` | 站点名称、版本、`NEXT_PUBLIC_*` 地址读取与「未配置」状态计算（唯一来源） |
| `src/lib/site-content.ts` | 功能数据、能力卡片、FAQ、文档分节、版本记录、当前边界 |
| `src/components/site/site-shell.tsx` | 顶栏（含移动端菜单）、页脚、回到顶部（rAF 驱动）、跳转到主要内容 |
| `src/components/site/hero-preview.tsx` | 首屏产品截图切换（5 个 tab，真实截图） |
| `src/components/site/rag-demo.tsx` | RAG 五步流程演示（明确标注「演示流程」） |
| `src/components/site/copy-command.tsx` | 命令复制，成功/失败都有真实反馈 |
| `src/components/site/feature-icon.tsx` | 图标注册表，数据层只存名字 |
| `src/app/(site)/**` | 根级站点页面；`site.css` 仅作用于站点（`overflow-wrap` 防长变量名撑破窄屏） |

## 3. 配置与降级

| 环境变量 | 用途 | 未配置时 |
| --- | --- | --- |
| `NEXT_PUBLIC_WEB_APP_URL` | 网页版在线体验 | 显示「尚未配置在线体验 · 需设置 NEXT_PUBLIC_WEB_APP_URL」，并提供本机登录入口 |
| `NEXT_PUBLIC_GITHUB_REPO_URL` | 源码仓库 | 显示未配置与变量名；不生成按钮 |
| `NEXT_PUBLIC_GITHUB_RELEASES_URL` | 完整项目下载 | 显示「发布页未配置」「正式发布包尚未发布」 |
| `NEXT_PUBLIC_DOCS_URL` | 外部文档站 | 显示未配置，指向工程内 `docs/` |
| `NEXT_PUBLIC_PRODUCT_VERSION` | 版本号 | 回退 `APP_VERSION` |
| `NEXT_PUBLIC_SITE_URL` | sitemap / robots 的 base | 回退 `http://localhost:3100` |
| `NEXT_PUBLIC_RELEASE_FILE` / `NEXT_PUBLIC_RELEASE_SHA256` | 版本卡的文件名与校验值 | 显示「未提供」 |

不做的事：不编造 GitHub 地址、不生成假下载按钮、不伪造在线演示、不写用户数/访问量/准确率。

## 4. SEO

- `src/app/sitemap.ts`：14 条站点路由（含 7 个功能详情）
- `src/app/robots.ts`：放行站点页，禁止 `/api/` 与需登录的应用页
- `(site)/layout.tsx`：title 模板、description、keywords、Open Graph、Twitter Card（封面用 `/screens/dashboard.png`）
- 每页独立 `metadata`（功能详情用 `generateMetadata`）

## 5. 验收（实测）

| 检查 | 结果 |
| --- | --- |
| `verify-site-max`（新增） | **73 / 73**：14 条路由 200、旧 `/site` 307、sitemap/robots、Hero 切换、RAG 五步、复制反馈、FAQ 折叠、移动菜单跳转、回到顶部、5 档视口 × 8 路由无横向溢出、内部链接无 4xx/5xx |
| `verify-axe`（扩容到 18 页） | **37 / 37**，critical=0 serious=0 |
| `verify-site-a11y` | **16 / 16**（六页 axe + 200% 缩放 + 浅色截图） |
| `verify-site` | 14 / 14 |
| `smoke-test` | 60 / 60（官网变更未破坏应用） |

## 6. 本轮修掉的真实缺陷

1. **768 视口横向溢出 43px**：页脚「GitHub 未配置（NEXT_PUBLIC_GITHUB_REPO_URL）」长串不换行 → `site.css` 给站点内 `p/span/li` 加 `overflow-wrap: anywhere`。
2. **回到顶部停在半途（900→450）**：原生 `scrollTo({behavior:"smooth"})` 被滚动事件引起的重渲染打断 → 改为 rAF 驱动缓动，并尊重 `prefers-reduced-motion`。
3. **正文链接对比度不足**：`--accent #5b5ee0` 在站点暗底 3.86:1，且只靠颜色区分 → 站点级 `--site-link #8ea2ff` + 常驻下划线（axe `link-in-text-block` 同时通过）。
4. **Next 15 动态路由类型**：`params` 为 Promise，同步取值导致构建失败 → 改 async + `await params`。

## 7. 未完成（如实）

- 在线体验/仓库/发布页地址仍需发布方配置真实值；当前全部显示未配置态。
- 官网只有中文；英文版目录结构未建。
- 未接入 GitHub API（Star/Release 实时信息），避免网络依赖与限流处理复杂度。
- 许可证未确定（未建 `LICENSE`，等发布方确认）。
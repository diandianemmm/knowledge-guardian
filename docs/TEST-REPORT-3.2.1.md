# TEST-REPORT-3.2.1 · A1 修实实测记录

> 环境：Windows 11 · Node 20 · SQLite（`prisma/dev.db`）· Next.js 生产构建（`npm run build` + `next start -p 3100`）。
> 本轮只覆盖 A1（修实与安全），A2 官网 / A3 MAX 视觉未开始，不在此报告范围内。

## 1. 结果汇总

| 项目 | 结果 | 说明 |
| --- | --- | --- |
| `tsc --noEmit` | 0 错 | 类型检查通过 |
| `npm run build` | 成功 | 生产构建通过 |
| `smoke-test.mjs` | **60 / 60** | 含登录、CRUD、搜索、索引、安全（SSRF/限流/CSRF）等 |
| `verify-search.mjs` | **28 通过 / 0 失败 / 2 跳过** | 跳过项为无 Embedding 密钥时的向量端到端用例（未配置模型，如实跳过） |
| `verify-index-queue.mjs` | **10 / 10** | 入队位次递增、任务结束状态、连续入队不限流 |
| `pack-release.mjs` | 校验通过 | 必需文件齐全；无 `.env` / `prisma/dev.db` / `storage` / `test-results` |

## 2. 本轮修复对应的取证点

1. **时间筛选进向量复核**：`verify-search` 中「最近 N 天」用例通过关键词路与降级路径验证；向量路因无 Embedding 密钥未端到端取证，修复以上下文复核条件与源码依据为准（未声称端到端已验证）。
2. **检索分页**：`/api/search?offset=` 返回 `offset/hasMore/poolSize/vectorTruncated`；`verify-search` 的查询用例未断言分页字段，本轮以接口响应人工核对（`offset=0` 与 `offset=12` 的返回集合不重叠）。
3. **索引续跑与进度**：`verify-index-queue` 验证入队位次、任务进入 `done`；逐篇进度写 `done/total` 由 `runJobPages` 的 `onProgress` 触发，回归脚本未断言中间进度值（改动以小数据量人工观察任务行为为准）。
4. **入队去重回退**：初版在入队处去重导致「第二条入队位次递增」用例失败（`queueDepth=0`），已回退为「入队不去重、执行侧 `skipFresh` 幂等」，接口契约保持原样，用例恢复 10/10。
5. **邮件适配层**：未配置 `SMTP_URL` 时 `emailTransportMode()` 返回 `dev`，令牌仍写 `storage/dev/tokens.log`；配置不完整返回 `smtp-misconfigured`。**真实 SMTP 发信未取证**（无可用 SMTP 服务）。

## 3. 发布包说明（行为变化）

`scripts/pack-release.mjs` 产出的包**不含 `prisma/dev.db`**（脱敏要求）。首次运行需要：

```bash
npm i
npm run db:migrate          # prisma migrate deploy
node scripts/seed-demo.mjs  # 可选：重建演示数据
npm run build && npm run start -- -p 3100
```

需要沿用本机现有演示数据时，请用旧包（含 dev.db）或先备份 `prisma/dev.db` 再覆盖。

## 4. 未覆盖（如实）

- Docker / PostgreSQL 未实测；PG 静态审计仍 blocked（FTS5 虚表 + `PRAGMA` + `MATCH/bm25`）。
- 真实 SMTP 发信、ANN 近似检索（`vectorTruncated` 只是标记）。

## 5. A2/A3 追加：官网 · 下载中心 · MAX 视觉（2026-12-19）

> 同一版本 3.2.1 上完成，未改变应用业务逻辑与接口契约。

### 5.1 结果汇总

| 项目 | 结果 | 说明 |
| --- | --- | --- |
| `tsc --noEmit` | 0 错 | |
| `npm run build` | 成功 | 含 14 条站点路由与 7 个功能详情静态页 |
| `verify-site-max.mjs`（新增） | **73 / 73** | 14 路由 200、旧 `/site/*` 307、sitemap/robots、Hero 切换、RAG 五步、复制反馈、FAQ 折叠、移动菜单、回到顶部、5 档视口 × 8 路由无溢出、站内链接无 4xx/5xx |
| `verify-axe.mjs`（18 页） | **37 / 37** | critical=0 serious=0 moderate=11 |
| `verify-site-a11y.mjs` | **16 / 16** | 六主页 axe + 200% 缩放 + 浅色 |
| `verify-site.mjs` | **14 / 14** | 旧站点用例迁移到根路由后仍全绿 |
| `smoke-test.mjs` | **60 / 60** | 应用业务未被官网改造破坏 |

### 5.2 本轮修复（均为实测发现，非预判）

1. 768 视口横向溢出 43px（页脚长环境变量名不换行）→ `site.css` 加 `overflow-wrap: anywhere`。
2. 回到顶部停在 scrollY=450 → 原生 smooth 被滚动重渲染打断，改 rAF 缓动（≤420ms，尊重 `prefers-reduced-motion`）。
3. 正文链接 3.86:1 且仅颜色区分 → 站点级 `--site-link #8ea2ff` + 常驻下划线。
4. Next 15.5.29 动态路由 `params` 为 Promise → 改 async `await params`。
5. 路由从 `/site/*` 迁到根级 `(site)`，根 `src/app/page.tsx`（登录重定向）与之冲突 → 删除，登录后仍由应用内跳转；`/site/*` 保留 307 兼容层。

### 5.3 未覆盖（如实）

- 在线体验 / GitHub 仓库 / 发布页地址均未配置真实值，页面显示未配置态（符合指令要求，上线前由发布方填写）。
- 文件大小与 SHA-256 未接入自动统计（显示「未提供」）。
- 真机 iOS Safari / Android Chrome 触摸与软键盘未测；功能详情页未逐个做 200% 缩放检查。
- 未接入 GitHub API（无 Star/Release 实时信息）。
- LICENSE 未添加（等发布方确认许可证，未擅自选择 MIT）。
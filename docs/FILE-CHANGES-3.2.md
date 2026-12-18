# FILE-CHANGES-3.2 · 文件变更清单（按期）

> 基线：`knowledge-guardian-3.1.0.zip` → 目标 `knowledge-guardian-3.2.0.zip`。只列新增/实质修改，样式微调不逐条。迁移全部 additive，前置均 `db:backup`。

## P10.0 证据补洞

| 文件 | 变更 |
| --- | --- |
| `src/app/globals.css` | 浅色 token（`--text-3` 等）、侧栏激活/`.md-cite`/`.category-chip`/Badge 覆盖 |
| `src/app/p10-fault/page.tsx` | 真实错误页取证入口（`?boom=1`） |
| `scripts/verify-p10-evidence.mjs` | 新增，18 项 |
| `docs/P10.0-EVIDENCE-3.2.md` | 新增 |

## P10.1 数据生命周期

| 文件 | 变更 |
| --- | --- |
| `prisma/schema.prisma` + `migrations/20261217190000_account_deletion` | `AccountDeletion` 表 |
| `src/lib/storage-cleanup.ts`、`src/lib/text-diff.ts` | 附件清理（越界拒绝）、LCS 差异 |
| `src/app/api/knowledge/[id]/versions/[version]/restore/route.ts` | 版本回滚 |
| `src/app/api/knowledge/[id]/purge/route.ts`、`/api/knowledge/purge/route.ts`、`[id]/purge-impact/route.ts` | 物理删除 + 影响清单 |
| `src/app/api/export/bundle/route.ts` | 完整数据包（JSZip、SHA-256、Range 206） |
| `src/app/api/account/route.ts` | 注销（三道校验 + 脱敏记录） |
| 回收站/编辑器/设置页组件 | 永久删除、版本对比/恢复、数据包入口、危险区 |
| `scripts/verify-data-lifecycle.mjs` | 41 项 |
| `docs/P10.1-DATA-LIFECYCLE-3.2.md` | 新增 |

## P10.2 账户完整性

| 文件 | 变更 |
| --- | --- |
| `prisma/schema.prisma` + `migrations/20261217193000_account_integrity` | User 邮箱/密码令牌/TOTP 字段、Session `twoFactorPending` |
| `src/lib/totp.ts` | 自实现 RFC 6238（SHA1/30s/6 位/±1） |
| `src/lib/auth.ts` | `assertEmailVerified`（导出/注销 403） |
| `src/app/api/auth/email/*`、`password/*`、`login/2fa` | 验证/找回/挑战 |
| `src/app/(auth)/forgot-password`、`reset-password` 页 | 新增 |
| 设置页「账户安全」组件 | 邮箱状态、2FA setup/enable/disable、恢复码 |
| `middleware.ts` | CSRF 豁免 4 条无会话入口 |
| `scripts/verify-account.mjs` | 39 项 |
| `docs/P10.2-ACCOUNT-3.2.md` | 新增 |

## P10.3 规模与性能

| 文件 | 变更 |
| --- | --- |
| `src/app/(app)/graph/page.tsx`、`graph-canvas` | `take 500`、簇折叠、增量渲染、`nodeById` 索引 |
| `src/app/(app)/knowledge/page.tsx` | cursor 键集分页（`updatedAt,id`） |
| `src/lib/dashboard.ts` | 30s 缓存 + `invalidateDashboardCache`，失效挂 `recordAudit` |
| `src/lib/search.ts` | LIKE 1.5s 闸门 + `annSearchAdapter` 预留 |
| `src/app/globals.css` | `--danger-text` 双主题 |
| `scripts/verify-scale.mjs`、`scripts/perf-seed.mjs` | 33 项 + 1 万条造数 |
| `docs/P10.3-SCALE-3.2.md` | 新增 |

## P10.4 AI 深化

| 文件 | 变更 |
| --- | --- |
| `src/lib/ai.ts` | `generateOutline` / `translateKnowledge` / `suggestTags` |
| `src/app/api/ai/enrich/route.ts` | 三类动作 + 并发闸门 + 审计 + 502/504 |
| 编辑页 | 三入口 + 候选区（勾选/确认前不写回） |
| `scripts/verify-ai-enrich.mjs` | 26 项 |
| `docs/P10.4-AI-ENRICH-3.2.md` | 新增 |

## P10.5 生产化

| 文件 | 变更 |
| --- | --- |
| `src/lib/rate-store-db.ts` | 数据库原子 UPSERT（`RATE_STORE=database`） |
| `src/lib/chunker.ts` | 重叠前缀容量修复（≤ maxChars） |
| `vitest.config.ts`、`tests/lib/*`（7 文件 87 用例） | 单测与覆盖率 |
| `.github/workflows/ci.yml` | CI（静态 + e2e，未远程实跑） |
| `scripts/db-backup.mjs` | `--keep N`（每日备份） |
| `scripts/pg-compat-audit.mjs` | PG 静态结论 blocked |
| `docs/P10.5-PROD-3.2.md` | 新增 |

## P10.6 体验与兼容

| 文件 | 变更 |
| --- | --- |
| `prisma/schema.prisma` + `migrations/20261217200000_notification` | `Notification` 模型 |
| `src/lib/notify.ts`、`src/app/api/notifications/route.ts` | 通知写入/列表/已读 |
| `src/components/shell/notification-bell.tsx`、`app-shell.tsx` | 铃铛 + 面板接入 |
| `src/app/api/search/route.ts`、`src/lib/search.ts`、`command-palette.tsx` | `range` 时间筛选与互通 |
| `src/components/bunny.tsx` | `ACTIONS` 表驱动、6 类真实触发、动作菜单 |
| `src/app/globals.css` | `bunnyIdleSlide`（-100%）、`bunnyActionSlide` |
| `public/pets/{style}-{action}-sheet.png`（55 张） | 5 角色 × 11 动作，单帧 480×460 |
| `scripts/verify-bunny-frames.mjs`（42）、`verify-compat.mjs`（22）、`verify-notify.mjs`（28）、`verify-search.mjs`（28） | 取证 |
| `docs/BUNNY-FRAME-SPEC.md`、`docs/P10.6-COMPAT-3.2.md` | 新增 |

## P10.7 终验

| 文件 | 变更 |
| --- | --- |
| `package.json`、`src/components/shell/nav-config.ts` | 版本 3.1.0 → **3.2.0**（双写） |
| `README.md`、`CHANGELOG.md` | 3.2.0 要点与索引 |
| `docs/DESIGN-SYSTEM-3.2.md`、`VISUAL-UPGRADE-3.2.md`、`FILE-CHANGES-3.2.md`、`TEST-REPORT-3.2.md` | 新增 |
| `docs/screenshots-3.2/`、`docs/P10.7-SCREENSHOTS-3.2.md` | 70 张矩阵 + DOM + 报告 |
| `knowledge-guardian-3.2.0.zip` | 终包 |

## 未改动（明确）

- 数据库既有表结构与种子数据：除上述 4 个 additive 迁移外无改动；API 契约未破坏（新增字段/路由为加法）。
- 页面路由与导航分组：除新增 `/forgot-password`、`/reset-password`、`/p10-fault` 外无删改。
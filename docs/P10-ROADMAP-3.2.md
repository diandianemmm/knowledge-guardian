# Knowledge Guardian P10 迭代规划（3.2.0 · Evidence & Completion）

基线：`knowledge-guardian-3.1.0.zip`（449 文件 / 23.09 MB，P0–P9 全部完成）。
规划日期：2026-12-17。本文件只做规划，不代表任何一期已实施。

## 1 基线事实（已核对源码与文档，不沿用过期条目）

| 项 | 3.1.0 现状 | 证据 |
| --- | --- | --- |
| 视觉体系 | token 唯一真源、组件八态、180/220ms 动效、浅色 11 页对比度达标 | `docs/DESIGN-SYSTEM-3.1.md`、`verify-theme` 21/21 |
| 回归 | 20 个脚本全绿（smoke 59/59、axe serious=0、屏读 23/23） | `docs/TEST-REPORT-3.1.md` |
| 截图 | 14 页 × 5 档 70 张，横向溢出 0 | `docs/screenshots-3.1/` |
| 版本回滚 | `KnowledgeVersion` 模型存在，**无恢复接口与 UI** | `prisma/schema.prisma:153`，`src` 无 restore 实现 |
| 附件导出 | JSON/MD/CSV 导出**不含二进制附件** | `src/app/api/export/route.ts` 仅文本 |
| 账号注销 / 物理删除 | 无入口，回收站仍为软删（`deletedAt`） | 无 `deleteAccount`/`purge` 实现 |
| 邮箱验证 / 找回密码 | 未实现，无邮件通道 | 无 verify-email / reset-password 路由 |
| AI 整理 | 仅 `summary` / `keywords` 两种动作 | `src/app/api/ai/enrich/route.ts` |
| 通知中心 | 无独立消息中心（顶栏铃铛跳审计） | 组件无 notification |
| 共享限流存储 | `rate-store-db.ts` 已存在但 `rate-limit.ts` 未接入 | grep 无引用 |
| 图谱规模 | 知识 `take: 90`，≥300 节点降级路径不可达 | `src/app/(app)/graph/page.tsx:15` |
| 3.1 未取证项 | 模型成功延迟、远程 Embedding、45fps、骨架真实出现、error 真实崩溃、浅色边框对比度、CSV 边界 | `docs/TEST-REPORT-3.1.md` §5 |

## 2 P10 目标与非目标

**目标（3.2.0）**：把 3.1 的「已完成」变成「可复现的证据」，并把高价值功能缺口补成真实闭环；不重做视觉，不引入新框架。

三条主线：
1. **证据补全**：3.1 §5 的七项未取证逐项做实，能测的测、不能测的给出可重复的测试装置。
2. **功能补全**：数据生命周期（回滚/物理删除/附件打包/注销）与账户完整性（验证/找回）。
3. **规模化与生产化**：图谱与检索规模、共享限流、CI 与单元测试、Docker/Postgres 实测。

**非目标（明确不做）**：多租户与团队协作、OAuth 第三方登录、对象存储迁移、原生移动端、全量国际化、Bunny 商业化美术采购。

## 3 分期计划

### P10.0 基线冻结与证据补洞（P0，约 1 天）

- 冻结 3.1.0 为唯一基线；建立 `test-results/p10/` 与 `verify-p10-baseline.mjs`（固定当前 20 脚本口径）。
- 补七项证据：本地 OpenAI 兼容 mock 服务（延迟/错误双路径）、本地 fake Embedding 服务（remote 分支）、造数脚本（≥300 节点）+ 45fps 采样、网络节流下骨架截图、`throw` 参数仅在 test 环境触发的 error 页取证、浅色 axe 扫描（含边框/图标对比度）、CSV 5000 行边界。
- 退出条件：七项各有可重复脚本或截图；`docs/TEST-REPORT-3.1` §5 的每一项标记为「已补证 / 不可补证 + 原因」。

### P10.1 数据生命周期（P0，约 2 天）

- 版本回滚：`POST /api/knowledge/:id/versions/:version/restore`（写新版本 + 审计），阅读器右侧「版本历史」 Drawer 内提供恢复与差异预览。
- 回收站物理删除：单条/批量「永久删除」+ 二次确认列出影响（附件、分块、向量、关系），仅本人可操作；审计留痕。
- 附件打包导出：`GET /api/export/bundle?format=zip` 打包 JSON/MD/CSV + 附件，生成清单与 SHA-256，支持断点续传头。
- 账号注销：先强制导出 → 输入密码 + 确认短语 → 级联删除（Session/知识/文件/模型 Key），审计留存最小记录。
- 退出条件：`verify-data-lifecycle.mjs` 覆盖回滚一致性（版本号递增、内容一致）、物理删除后检索/图谱不再命中、zip 包条目与清单一致、注销后登录 401 且数据行数为 0；DB 变更仅 additive 并有备份。

### P10.2 账户完整性（P1，约 1.5 天）

- 邮箱验证：本地 SMTP（或开发环境打印令牌）→ 验证链接一次性令牌（15 分钟）；未验证账户限制导出/注销等敏感操作。
- 找回密码：一次性重置令牌 + 会话全失效；不引入外部邮件服务依赖。
- 可选 TOTP 2FA：`otplib` 风格自实现（避免新依赖可先用 HMAC 方案），恢复码 10 个。
- 退出条件：`verify-account.mjs` 覆盖令牌过期/重放/枚举防护；未接 SMTP 时明确标注「开发模式：令牌写入服务端日志」。

### P10.3 规模与性能（P1，约 2 天）

- 图谱：知识上限 90 → 500 + 聚合折叠（按分类聚簇）、增量渲染与虚拟化；≥300 节点 45fps 实测。
- 列表：offset 分页 → cursor（`updatedAt,id`），深页不退化；搜索分页同步。
- Dashboard：30s 聚合缓存（进程内 + 失效钩子），首屏 P95 目标 < 400ms（1 万条知识基线）。
- 检索：FTS5 已用；补 `LIKE` 兜底的超时保护与 ANN 预留接口（不强行引入向量库）。
- 退出条件：`verify-scale.mjs` 给出 300/1000/5000 节点渲染耗时与交互帧率、深页分页耗时、Dashboard P95，均记录真实数字。

### P10.4 AI 能力深化（P1，约 2 天）

- 新增 enrich 动作：`outline`（大纲）、`translate`（中英互译，保留 Markdown 结构）、`suggest-tags`（批量标签建议，逐条确认）。
- 全部结果先入「候选」区，需用户确认才写回；不自动写入长期记忆（沿用 3.1 约束）。
- 退出条件：`verify-ai-enrich.mjs` 覆盖三类动作的成功/失败/超时与非流式标注；确认前知识内容不变（diff 断言）。

### P10.5 生产化与工程（P1，约 2 天）

- 接入 `rate-store-db.ts`（SQLite 共享计数），多实例脚本验证阈值不放大；Redis 适配器留接口。
- CI：GitHub Actions 跑 `tsc` + `lint` + `smoke` + 4 个核心 verify（不跑 Chrome 重脚本，单独 job）。
- 单元测试：`vitest` 覆盖 `lib/`（ssrf、rate-core、chunker、retrieval 打分、prompt-safety），目标核心模块行覆盖 ≥70%。
- Docker/Postgres 实测：容器内跑迁移 + smoke；Postgres 切换演练脚本。
- 自动备份：每日 `db:backup` + 保留策略，恢复演练纳入脚本。
- 退出条件：CI 绿灯链接、单测报告、Docker 实测日志、备份恢复演练结果。

### P10.6 体验与兼容（P2，约 1.5 天）

- 通知中心：未读计数 + 分类（系统/审计/AI 任务），与审计中心解耦但不重复记录。
- 命令面板：命中高亮（`mark`）+ 类型/时间筛选；与知识库筛选参数互通。
- Bunny：帧动画（CSS steps）+ 甩抛物理；美术资源位预留，仅接入用户提供的正式素材。
- 兼容：Safari / Firefox 实测（Playwright WebKit/Firefox），修复 `backdrop-filter` 与 `color-scheme` 差异。
- 退出条件：`verify-notify.mjs`、`verify-search` 扩展、双浏览器截图、`verify-compat.mjs`。

### P10.7 终验与交付（P0，约 1 天）

- 复刻 3.1 P9 流程：全量回归 + 70 张截图 + 四份文档（DESIGN-SYSTEM / VISUAL-UPGRADE 增量 / FILE-CHANGES / TEST-REPORT 3.2）+ `knowledge-guardian-3.2.0.zip`。
- 退出条件：与 3.1.0 逐项对照无回退；新增能力全部有脚本证据。

## 4 优先级与排期建议

| 优先级 | 期 | 说明 |
| --- | --- | --- |
| P0 | P10.0 → P10.1 → P10.7 | 证据与数据安全是「真实性」底线，必须先做 |
| P1 | P10.2 / P10.3 / P10.4 / P10.5 | 账户完整性、规模、AI 深化、生产化可并行拆分 |
| P2 | P10.6 | 体验与兼容，依赖前序稳定后再做 |

建议节奏：P10.0 与 P10.1 串行（1+2 天），其余按用户优先级插入；每期独立打包 `-p10X-after.zip` 便于回退。

## 5 风险与约束

1. **迁移规则**：只用 `npm run db:migrate`，禁止 `prisma migrate dev`；每次 schema 变更前 `db:backup`。
2. **不删功能**：P10 所有改动 additive；删除类操作（物理删除/注销）必须有二次确认与审计。
3. **真实优先**：任何 AI/索引/性能数字必须来自实跑；mock 服务只能用于「无外部依赖时的取证」，并在报告中标注。
4. **SQLite 并发**：P10.5 的共享限流与自动备份会增加写压力，需在低峰执行并监控 `SQLITE_BUSY`。
5. **范围控制**：不做非目标清单中的事项；如用户追加，先评估对 P10 排期的影响。

## 6 验收口径

- 每期结束：新增 `verify-*` 脚本全绿 + 既有 20 脚本不回退 + 70 张矩阵 0 溢出。
- 3.2.0 终验：`TEST-REPORT-3.2` 逐项列出脚本结果、截图索引、未完成项；未取证项不得标完成。
- 交付物：源码包 + README 更新 + 四份文档 + 70 张截图 + `knowledge-guardian-3.2.0.zip`。
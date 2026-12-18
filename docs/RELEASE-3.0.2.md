# Knowledge Guardian 3.0.2 · 发布说明

发布日期：2026-12-16　基线：3.0.1　定位：**数据可靠性与 AI 知识引擎加固**（P1 阶段四项全部落地）

## 一、本版交付内容

| 编号 | 能力 | 主要改动 | 实测证据 |
| --- | --- | --- | --- |
| P1-1 | 限流存储可共享 | `RateLimitBucket` 表 + `src/lib/rate-store-db.ts`（单条 UPSERT…RETURNING 原子计数）；`RATE_STORE=database` 走共享表，异常回退内存并 `logger.warn` | `verify-rate-store` PHASE1 **5/5**、重启后 PHASE2 **2/2**（同窗口跨进程仍 429，桶 count 连续递增） |
| P1-2 | 备份与恢复界面化 | `Backup` 表 + `src/lib/backup.ts`（`VACUUM INTO`、SHA-256、23 表行数清单、`BACKUP_KEEP` 默认 5）；`/api/backups`、`/api/backups/[id]`；设置页 `#backup` 分区 + `BackupPanel` | `verify-backups` **21/21**（创建/列表/校验/保留策略/删除/拒绝在线 restore 400）、`verify-backup-ui` **6/6** |
| P1-3 | 记忆冲突·合并·过期 | `Memory` 加 `mergedIntoId/archivedAt/archiveReason`；`src/lib/memory-lifecycle.ts`（bigram Jaccard 冲突检测、合并归档来源、180 天未核验归档）；`/api/memories/conflicts·merge·expire`；记忆中心「查冲突」「清理过期」 | `verify-memory-lifecycle` **18/18**（无关内容不误报、自身排除、mergedIntoId、归档退出 active 列表） |
| P1-4 | 索引版本与 stale 提示 | `ChunkEmbedding` 加 `indexVersion/updatedAt`；`indexStatus` 返回当前指纹与 `staleCount`（仅统计参与检索的知识）；AI 工作台 stale 横幅 + 重建按钮 | `verify-embedding-version` **12/12**（历史未标记向量计为 stale、逐篇重建归零、切模型标记、重建写入新指纹） |

回归：默认环境 `smoke-test` **59/59**；`tsc --noEmit` 0 错误；`next build` 成功。版本号同步 `package.json` 与 `navContent APP_VERSION` = 3.0.2。

## 二、数据库迁移（additive，仅 `migrate deploy`）

| 迁移 | 内容 |
| --- | --- |
| `20261216150000_rate_limit_store` | 新建 `RateLimitBucket`（key/count/resetAt + 索引） |
| `20261216160000_backup_records` | 新建 `Backup`（文件名/大小/SHA-256/行数清单/状态/备注）+ 用户索引 |
| `20261216170000_memory_lifecycle` | `Memory` 加 `mergedIntoId/archivedAt/archiveReason` + `userId_status_archivedAt` 索引 |
| `20261216180000_embedding_version` | `ChunkEmbedding` 加 `indexVersion/updatedAt`（SQLite 表重建，数据按 `createdAt` 回填） |

升级步骤：

```bash
# 1) 停服务（避免 DLL 占用与在线库覆盖）
# 2) 备份
npm run db:backup
# 3) 应用迁移（禁用 prisma migrate dev：FTS5 影子表会判 drift）
npm run db:migrate
# 4) 重新生成客户端与构建
npx prisma generate
npm run build
npm run start -- -p 3100
```

> 迁移 `20261216180000_embedding_version` 首版 SQL 曾用字面量写坏 `updatedAt`，已在本包修正；若曾用旧包迁移过，请执行
> `UPDATE "ChunkEmbedding" SET "updatedAt" = "createdAt" WHERE typeof("updatedAt") = 'text';`

## 三、新增环境变量与使用方式

```env
# 限流存储：memory（默认）| database（多实例共享窗口）
RATE_STORE="memory"
# 备份保留份数（1–N，默认 5）
BACKUP_KEEP="5"
```

- 备份文件位于 `storage/backups/`，**恢复不在线执行**：界面只提供复制 `npm run db:restore -- "<file>"`，需停服务后运行。
- 记忆过期归档：`POST /api/memories/expire`（默认 180 天、usageCount<1），可由外部定时任务调用；未内置调度器。
- 索引 stale：切换 Embedding 模型后，AI 工作台会提示「索引版本不一致」并可一键重建（单次上限 20 篇）。

## 四、已知限制（未完成 / 未实测，不冒充通过）

1. **P1-5 Docker / PostgreSQL**：本机无 docker 与 psql，未实测；`RATE_STORE=database` 的 Postgres 路径未验证（当前仅 SQLite 实测）。
2. **P1-6 注入对抗端到端**：真实模型对抗实验受网络限制仍未跑；现有结论仅来自 `prompt-safety` 单测与入口核对。
3. **middleware 限流仍为进程内存**（Edge 不能使用 Prisma）：全局 IP 与写操作两层多实例下不共享，已在审计报告标注。
4. **npm audit 不可用**：npmmirror 未实现 audit 端点（`[NOT_IMPLEMENTED]`），本版未取得依赖漏洞扫描结果。
5. 审计报告中的 **P2（10 项）/ P3（8 项）** 尚未实施，本版只完成 P1 四项。
6. 备份为整库快照（含全部用户数据），多用户共享部署需自行控制访问；无加密、无异地上传、无保留期策略之外的生命周期。
7. 记忆冲突检测为确定性文本规则（bigram Jaccard，剔除数字），不做语义判断；合并不可撤销（来源仅归档保留）。
8. 索引 stale 只统计未删除且未归档的知识；归档知识的旧向量保留在库但不参与检索、不计入 stale。

## 五、验收清单（3.0.2）

| 能力 | 状态 | 证据 |
| --- | --- | --- |
| 限流共享存储 | 已完成 | `verify-rate-store` 5/5 + 2/2 |
| 备份创建/校验/保留/删除 | 已完成 | `verify-backups` 21/21 |
| 备份设置页交互 | 已完成 | `verify-backup-ui` 6/6；截图 `test-results/settings-backup.png` |
| 记忆冲突/合并/过期 | 已完成 | `verify-memory-lifecycle` 18/18 |
| 索引版本与 stale | 已完成 | `verify-embedding-version` 12/12 |
| 全量冒烟回归 | 已完成 | `smoke-test` 59/59 |
| Docker/PostgreSQL | 未完成（环境） | 本机无 docker/psql |
| 真实模型注入对抗 | 未完成（环境） | 网络不可达 |
| 依赖漏洞扫描 | 未完成（源站） | npmmirror 无 audit 端点 |
| P2/P3 审计项 | 未开始 | 见 `docs/AUDIT_REPORT_3.0.2.md` |

## 六、回归与工程化补充（T6 阶段，2026-12-16）

- **lint 接入**：新增 `.eslintrc.json`（`next/core-web-vitals` + `next/typescript`）与 `npm run lint`；当前 **0 error / 13 warning**（未使用导入、Hook 依赖提示）。修掉 `src/lib/outbound.ts` 的 `Function` 类型（改用显式回调签名）。
- **全量回归**（日志在 `test-results/regression-3.0.2/`）：smoke **59/59**（默认环境）、verify-core **12/12**、verify-hardening **10/10**、verify-model-ssrf **4/4**、verify-link-ssrf **7/7（SKIP 2）**、verify-input-menu **17/17**、verify-pet-switch **14/14**、verify-theme **15/15**、verify-context-panel **18/18**、verify-mobile-tabbar **18/18**、verify-graph **33/0**、verify-search **24/0（SKIP 2）**、verify-p8 **22/0（SKIP 1）**、verify-csrf-ui **8/8**、verify-backups **21/0**、verify-backup-ui **6/0**、verify-memory-lifecycle **18/0**、verify-embedding-version **11/0**、verify-rate-store **5/5 + 2/2**；verify-ui-p7 / verify-memory / verify-extract / verify-retrieval 均 **exit 0（脚本断言全通过）**。
- 说明：`ALLOW_RATE_LIMIT_BYPASS=true` 下 smoke 为 57/59（两条 429 断言被绕过），默认环境重跑 59/59，属测试配置差异而非产品缺陷。
- **P2-1**：新增 `scripts/check-migrations.mjs`——11 个迁移全部已应用、0 失败未回滚，并检测到 5 张 FTS5 影子表时提示只能用 `npm run db:migrate`。
- **P2-6**：`scripts/db-backup.mjs` 新增 `--keep N`，只清理 `kg-*.db` 及其 manifest。
- **P2-4**：lint 已落地；未加单元测试与 CI（无外部 CI 环境，如实记录）。
- **P3-6**：`npm audit` 仍因 npmmirror 未实现 audit 端点不可用。
- 仍未开始：P2-2（rerank/阈值可配置）、P2-5（进程内任务队列）、P2-7（PPTX 实测）、P2-10（登录页浅色/底栏/200% 缩放）、P3-1（README 历史重排）等。

## 七、P2/P3 第二批（2026-12-16 晚）

- **P2-2 检索可配置**：新增 `SEARCH_VECTOR_MIN_SCORE`（0–1，默认 0.05，`config.searchVectorMinScore`，搜索/检索两处共用）与 `RERANK_PROVIDER` 预留位；`/api/search` 如实返回 `vectorMinScore` 与 `rerank`（未配置时为 `off`，不伪装已重排）；短于 3 字的查询不走向量路（中文 2 字语义弱，避免 hash 噪声制造 hybrid），实际返回 `mode=like-fallback`。
- **P2-10（部分）登录页浅色**：登录/注册页文案色改用 `--text/--text-2/--text-3` 变量，浅色主题下不再残留深色页面的亮色文字。
- 实测：`verify-search` **25/25**（含 2 字查询降级 like-fallback）、`verify-retrieval` **10/10（hybrid）**；`/api/search` 返回 `vectorMinScore=0.05`、`rerank=off`；Playwright 置 `kg_theme=light` 后登录页 `data-theme=light`、h1 `rgb(15,23,42)`、panel `rgb(255,255,255)`、body `rgb(246,248,251)`。
- 仍未做：P2-5 进程内任务队列、P2-7 PPTX 实测、P2-10 其余（移动底栏补入口、200% 缩放抽查）、P3-1/P3-2 等。

## 八、P2-5 索引队列（2026-12-16 晚）

- 新增 `src/lib/index-queue.ts`：进程内单并发 worker，任务落 `IndexingTask`（queued → running → done/failed），失败重试 1 次仍失败则标记 failed 并写入错误摘要，不伪造成功。
- `/api/ai/index` 新增 `action: "queue"`（入队立即返回 `taskId` 与 `queueDepth`），GET 状态增加 `queueDepth`；入队不占用 ai-chat 并发租约。
- 实测 `verify-index-queue` **10/10**：入队返回 taskId、位次递增、两条任务均 done（1/1 与 2/8 向量）、单篇任务记录 knowledgeId、队列排空、最近任务可查、连续入队 5 次全部 200。
- 边界（如实）：队列仅进程内有效，多实例需外部队列；无取消接口；`IndexingTask` 历史不自动清理。

## 九、P2-7 / P3-1 / P2-10（2026-12-17 凌晨）

- **P2-7 PPTX 实测**：最小可解析 PPTX（两页 `<a:t>`）走真实上传（MIME + 文件头签名）→ 抽取 → 分块 → 检索；`verify-pptx` **7/7**（pages=2 / chars=92 / 生成附件知识与 1 分块）。
- **P3-1 README 重排**：2.7.0 长历史移入新建 `docs/HISTORY.md`，README 指向 HISTORY 与 RELEASE；命令清单补齐 lint、check-migrations、verify-backups、verify-memory-lifecycle、verify-embedding-version、verify-index-queue、verify-pptx。
- **P2-10 底栏与缩放**：移动底栏由 4 个页面入口扩为 5 个（新增「链接」，共 6 个控件含「更多」）；`verify-mobile-tabbar` **18/18** 无回归；新增 `verify-zoom-200`（720px ≈ 1440 宽 200% 缩放）**13/13**：5 个页面（驾驶舱/知识/AI/设置/链接）均无横向溢出、底栏 6 入口、链接页高亮正确。
- 仍未做：P3-2 选择器语义化、P3-3~P3-8 其余；单元测试/CI；Docker/PG 与真实模型注入对抗（环境阻塞）。

## 十一、P3-2 扩展：备份行 / 图谱 / 审计页钩子（2026-12-17）

- 新增 `data-testid`：`backup-verify` / `backup-delete` / `backup-copy`（备份行操作）、`graph-shortest` / `graph-fullscreen` / `relation-create`（图谱与关联表单）、`audit-stats` / `audit-top`（审计统计头与高频操作）。
- 脚本同步：`verify-graph` 改用 `graph-shortest` / `relation-create`，`verify-ui-p7` 改用 `audit-stats` / `audit-top` / `graph-fullscreen`；审计时间轴仍用结构选择器 `td[colspan]`（不依赖文案）。
- 实测：`verify-graph` **33/33**、`verify-ui-p7` **13/13**、`verify-backup-ui` **6/6**（首轮因 `relation-create` 与 `graph-fullscreen` 未打钩子而各失败 1 项，补上后复跑全绿，未改断言）。
- 仍未覆盖：knowledge/links/taxonomy 页的部分 role+中文可读名定位；用户可见文案未改。

## 十二、P3-2 扩展：知识与分类页钩子（2026-12-17）

- 新增 `data-testid`：`knowledge-view-card` / `knowledge-view-list`（知识库卡片/列表切换）、`links-view-list` / `links-view-card`（链接页视图切换）、`taxonomy-new-category` / `taxonomy-new-tag`（分类与标签页新建）。
- 脚本：`verify-ui-p7` 的链路视图断言改用 `links-view-list` / `links-view-card`（首轮误用 knowledge 钩子导致定位超时，修正后复跑）。
- 实测：`verify-ui-p7` 全绿、`verify-mobile-tabbar` **18/18**。
- 仍未覆盖：搜索页筛选按钮、部分行内操作；用户可见文案未改。

## 十三、P3-2 补充：搜索筛选与行内操作钩子（2026-12-17）

- 新增 `data-testid`：`search-filter-<type>`（搜索面板 全部/知识/链接/记忆/标签/分类）、`knowledge-edit` / `knowledge-delete` / `knowledge-preview`、`links-edit` / `links-delete`（行内操作；同页多处共用同一钩子，脚本取 `.first()`）。
- 脚本：`verify-search` 的类型筛选改用 `search-filter-knowledge`；`verify-ui-p7` 的预览按钮改用 `knowledge-preview`。
- 实测：`verify-search` **24/0（SKIP 2）**、`verify-ui-p7` **13/13**（断言未改）。
- 调试记录（如实）：搜索面板筛选按钮实际调用 `setFilter` 而非 `setType`，首轮钩子未打上；`verify-ui-p7` 提示语内嵌双引号导致脚本语法错误，修正为单引号后通过。

## 十四、P3-5 基础无障碍审计（2026-12-17）

- 新增 `scripts/verify-a11y.mjs`：检查 lang / main 地标、所有 nav 的 aria-label、按钮与链接可读名、输入控件标签/占位、图片 alt、Tab 焦点可达与可见轮廓、主标题对比度；9 个页面 + 登录页。
- 首轮 **57/66**：每页侧栏 `<nav>` 缺 aria-label（9 处）；补 `aria-label="主导航"` 后复跑 **66/66**，最低对比度 **17.97:1**（/dashboard），Tab 焦点可进入控件且有可见轮廓。
- 未覆盖：完整 WCAG 审计（表单错误播报、屏幕阅读器实测、缩放与动效偏好）与 axe 全规则扫描；现为“基础”审计口径。

## 十五、P3-5 扩展：axe-core 全规则扫描（2026-12-17）

- 引入 `axe-core`（devDependency），新增 `scripts/verify-axe.mjs`：10 个页面注入 axe 全规则扫描；验收线为 **critical / serious = 0**，moderate / minor 如实计数不隐藏。
- 首轮 331 serious：`color-contrast`（大量 `#64748B` 文本、`#8B5CF6` 标签、白字压在 `#6366F1` 主色上）、`label-content-name-mismatch`（品牌链接 aria-label 与可见文案不一致）、`aria-prohibited-attr`（重要度 span 的 aria-label 无 role）。
- 修复：18 个 tsx 的 `text-[#64748B]/[#94A3B8]` 归一为 `--text-3/--text-2` 变量；`--text-3` 由 `#64748b` 调为 `#8b9bb0`；紫标签改 `#A78BFA`；主色 `--accent` 由 `#6366f1` 调为 `#5b5ee0` 且按钮 `bg-[#6366F1]` 改为 `bg-[var(--accent)]`；重要度 span 加 `role="img"`；品牌链接去掉与可见文案不一致的 aria-label。
- 实测：`verify-axe` **21/21**（critical=0、serious=0、moderate=12、minor=0）；moderate 为 region（部分内容不在 landmark）与 landmark-unique，已记录未处理。
- 未覆盖：屏幕阅读器实测、表单错误播报、`prefers-reduced-motion` 行为；对比度调色后未逐页截图复核视觉观感（可后续抽查）。

## 十六、P3-5 补充：屏幕阅读器可达性验证（2026-12-17）

- 新增 `scripts/verify-screen-reader.mjs`：通过 CDP `Accessibility.getFullAXTree` 读取 Chromium 无障碍树（屏读器实际消费的数据源），检查控件可读名、导航地标、标题层级、main 区域、命令面板与预览 Drawer 的 dialog 名称，以及 Esc 后 dialog 移除。
- 首轮 **16/22**：桌面视口下移动底栏本就隐藏（断言写错，非缺陷，改为桌面只校验「主导航」+ 新增 390px 视口校验「移动端底部导航」）；命令面板缺少 `role="dialog"` 与名称；预览 Drawer 缺 dialog 名称。
- 修复：命令面板容器补 `role="dialog" aria-modal="true" aria-label="全局搜索"`；Drawer 补 `aria-label`；脚本按视口拆分导航断言。
- 复跑：`verify-screen-reader` **23/23**；`verify-axe` 仍 **21/21**（critical=0 / serious=0）。
- 边界（如实）：本机无 NVDA/JAWS/VoiceOver，未做真人语音输出实测；本验证覆盖「无障碍树内容」，不覆盖朗读顺序的实际听感与表单错误播报。

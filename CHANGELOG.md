# 更新日志 · Knowledge Guardian

遵循语义化版本；日期为北京时间。

## 3.2.0 — 2026-12-18

Evidence & Completion 八期（P10.0–P10.7），全量回归 23 项通过（详见 `docs/TEST-REPORT-3.2.md`）：

- 证据与数据：P10.0 补洞 7 项（浅色 serious 110→0、mock 延迟 131ms、337 节点降级等）；P10.1 版本回滚/物理删除/完整数据包/注销（`AccountDeletion`）。
- 账户：邮箱验证、找回密码、可选 TOTP 2FA（迁移 `20261217193000_account_integrity`）。
- 规模：图谱 500 节点 + 簇折叠（拖拽 36→241fps）、cursor 分页、驾驶舱缓存 129ms、LIKE 闸门；通知表迁移 `20261217200000_notification`。
- AI 与体验：大纲/翻译/建议标签；通知中心（6 个真实触发点）；命令面板时间筛选；Bunny 5 角色 × 11 动作 55 张图集；Firefox/WebKit 兼容 22/22。
- 工程：共享限流（`RATE_STORE=database`）、vitest 87/87（74.38% lines）、CI 工作流、每日备份、PG 静态审计 blocked。
- 验证：smoke 60/60、a11y 66/66（17.97:1）、axe 21/21（serious=0）、矩阵 70/70 无溢出；打包 `knowledge-guardian-3.2.0.zip`。

## 3.1.0 — 2026-12-17

Visual MAX（P0–P9）：token 唯一真源与八态组件、Shell 220ms/页面 180ms、Dashboard/AI/知识库/图谱/次级页收口、应用级骨架与错误边界、浅色 11 页对比度达标、reduced-motion、裸 hex 254→204；70 张基线截图与四份 3.1 文档。

## 3.0.2 — 2026-12-16

数据可靠性 / AI 知识引擎 P1 四项（全部实测，详见 `docs/RELEASE-3.0.2.md`）：

- **限流可共享**：新增 `RateLimitBucket` 与 `rate-store-db.ts`，`RATE_STORE=database` 时多进程共享窗口；异常回退内存并告警。
- **备份界面化**：新增 `Backup` 模型、`lib/backup.ts`（VACUUM INTO + SHA-256 + 23 表清单 + 保留 5 份）、`/api/backups` 与设置页「备份与恢复」分区；恢复仅提供 CLI 命令，避免在线覆盖库。
- **记忆生命周期补全**：`Memory` 加 `mergedIntoId/archivedAt/archiveReason`；冲突检测（文本相似）、合并归档、180 天过期归档三个接口 + 记忆中心入口。
- **索引版本**：`ChunkEmbedding` 加 `indexVersion/updatedAt`，索引状态返回 `staleCount`，AI 工作台提示并可重建。

- **工程化**：接入 ESLint（0 error / 13 warning）与 `npm run lint`；新增 `scripts/check-migrations.mjs`（迁移状态 + FTS 影子表提示）、`db-backup --keep N`；全量回归 20+ 脚本通过（smoke 59/59，详见 `docs/RELEASE-3.0.2.md`）。

迁移：`20261216150000_rate_limit_store`、`20261216160000_backup_records`、`20261216170000_memory_lifecycle`、`20261216180000_embedding_version`（均 additive，仅 `migrate deploy`）。

验证：`verify-rate-store` 5/5+2/2、`verify-backups` 21/21、`verify-backup-ui` 6/6、`verify-memory-lifecycle` 18/18、`verify-embedding-version` 12/12、smoke 59/59。

未完成：Docker/PostgreSQL、真实模型注入对抗、依赖漏洞扫描（源站不支持 audit）、审计 P2/P3 项。

## 3.0.1（2026-12-16）

- 修复：模型管理、知识保存/删除、链接、记忆、分类/标签等界面写操作仍使用原生 `fetch`，未携带 `X-CSRF-Token`，导致「保存模型」等操作返回「缺少 X-CSRF-Token 请求头」。统一改用 `apiFetch`，由客户端自动附带双提交 token。
- 新增 `scripts/verify-csrf-ui.mjs`（8 项）：真实浏览器创建模型、知识保存，断言无 CSRF 报错且服务端真实写入。

## 3.0.0（2026-12-16）

「AI Personal Knowledge OS」正式版。以 2.0.7 为唯一基线，保留全部页面、模块与业务功能，数据库变更全部为 additive（加表/加列）。

### 新增能力

- **检索升级（P2/P5）**：SQLite FTS5 虚拟表（trigram 支持中文子串 + bm25 加权）与向量路 RRF(k=60) 融合；不足 3 字或 FTS 不可用时如实降级 LIKE；`SearchQuery` 记录真实搜索历史，新增 `/api/search/suggest`、`/api/search/history`；命令面板支持类型筛选、`<mark>` 高亮、检索模式与两路计数展示。
- **记忆生命周期（P3）**：`Memory` 增加 pending/active/archived/rejected 状态与 confidence、lastVerifiedAt、使用记录；AI 提炼候选一律 pending，用户确认后才进入检索。
- **知识关系治理（P4）**：`KnowledgeRelation` 增加 origin（manual/ai/extract）、status、confidence；AI 候选必须待确认，图谱实线/虚线区分，新增路径探索与孤立知识、关系审阅接口。
- **文档抽取（P6）**：PDF/DOCX/TXT/XLSX/PPTX 文本抽取，生成知识条目 + `derived_from` 关系 + 分块向量；图片等无文本层如实报错。
- **基础架构（P1）**：`lib/core`（日志/校验/事务/统一错误）、zod 校验、CSP。
- **UI（P7）**：快速预览 Drawer、链接列表视图、审计统计头、设置锚点、图谱全屏、浅色主题、右侧上下文面板、移动端底部导航、5 种桌宠形象。
- **安全与数据（P8）**：提示词注入隔离（`<untrusted_document>` + 系统策略 + 规则检测）、`db:backup` / `db:restore`（VACUUM INTO + SHA-256 清单 + 行数核对）、旧库迁移演练。
- **性能（P9）**：1 万条知识实测（搜索 P95 47ms → 回归后 43ms）、`KnowledgeTag.knowledgeId` 索引、知识列表 cursor 分页。
- **回归（P10）**：20 个脚本全量回归（见 `docs/3.0-REGRESSION-REPORT.md`），修复向量分支未应用过滤条件的真实缺陷。

### 升级注意

1. 先备份数据库：`npm run db:backup`（或复制 `prisma/dev.db`）。
2. 应用迁移必须用 `npm run db:migrate`（`prisma migrate deploy`）。**不要用 `prisma migrate dev`**：FTS5 影子表会被判定为 drift，可能触发重置。
3. 向量检索需要 Embedding 提供方（OpenAI 兼容 `/embeddings` 或 `EMBEDDING_PROVIDER=hash` 本地哈希）；未配置时搜索如实显示「关键词检索」。
4. `ENCRYPTION_KEY` 不要更换，否则已保存的 API Key 无法解密。

## 2.11.1（2026-12-16）

- 全量回归（P10），修复搜索过滤未作用于向量分支的缺陷。

## 2.11.0（2026-12-16）

- P9 性能：10,000 条知识实测；`KnowledgeTag.knowledgeId` 索引；cursor 分页。

## 2.10.0（2026-12-16）

- P8：提示词注入隔离；备份/恢复脚本与迁移演练。

## 2.9.0（2026-12-16）

- P5：FTS5 + 向量 + RRF 混合搜索、搜索历史/建议/高亮/过滤。

## 2.8.0（2026-12-16）

- P4：知识关系确认态、AI 候选、路径探索、孤立知识。

## 2.7.0（2026-12-16）

- 移动端底部导航；修复桌宠遮挡底栏。

## 2.6.0（2026-12-16）

- 右侧上下文面板（知识详情 + 驾驶舱）。

## 2.5.0（2026-12-16）

- 浅色主题；修复 127.0.0.1 访问时 CSRF 同源误判。

## 2.4.0（2026-12-16）

- P7 收口：快速预览 Drawer、链接列表化、审计统计头、设置锚点、图谱全屏。

## 2.3.0（2026-12-16）

- P6：文档抽取（unpdf / mammoth / SheetJS / JSZip）与 derived_from 关系。

## 2.2.0（2026-12-16）

- P3：记忆生命周期（pending/confidence/使用记录）。

## 2.1.1（2026-12-15）

- P1：core 基础架构（日志/校验/事务/错误）、CSP、zod 接入。

## 2.1.0（2026-12-15）

- P2：分块与索引、Embedding 降级链、向量存储与 RRF 检索。

## 2.0.7（2026-12-15）

- 安全加固：请求体上限、文件签名校验、可信代理 IP 解析。

## 2.0.6（2026-12-15）

- 5 种桌宠形象切换、尺寸与气泡。

## 2.0.5（2026-12-15）

- AI 并发上限 2（租约式信号量）。

## 2.0.4（2026-12-15）

- P2 限流与 CSRF 加固（14 类配额、双提交 token、apiFetch）。

## 2.0.3（2026-12-15）

- 输入框右键菜单、favicon。

## 2.0.2（2026-12-15）

- 链接抓取 SSRF 修复（逐跳重解析 + 固定 IP）。

## 2.0.1（2026-12-15）

- 模型地址 SSRF 修复。

## 2.0.0（2026-12-15）

- UI/UX 全面升级：新色彩体系、字号层级、驾驶舱与记忆中心重写、知识库双视图、`/ai/models`。

## 1.0.0（2026-12-14）

- 首个可运行版本：17 页面 / 23 API / 15 模型（后续扩展至 23 模型）。

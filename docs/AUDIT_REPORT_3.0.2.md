# Knowledge Guardian 3.0.2 · 源码审查报告（Phase 0）

- 审查日期：2026-12-16
- 基线：本地 3.0.1 源码（`knowledge-guardian/`，`APP_VERSION=3.0.1`，`package.json 3.0.1`）
- 输入：`.dumate/inbox/我建议这次不要只写一份普通的升级提示词，.txt`（3.0.2 全面升级总指令）
- 审查方式：完整清点工程结构（页面 / API / 模型 / 库 / 脚本 / 依赖），并对认证、权限、CSRF、SSRF、上传、搜索、Embedding、记忆、备份、限流、索引任务等关键链路做定向代码审查；未逐行通读全部源码，凡未实际验证的能力均在文中标注“未验证”。
- 结论先写明：**未发现会导致数据丢失或权限绕过的 P0 级缺陷**；P1 问题共 6 项，集中在“多实例限流、备份自动化、记忆冲突/过期、Embedding 切换重建、PG/Docker 未实测、注入对抗未端到端”。

## 1. 工程现状清点（可核对）

| 项 | 实测值 | 核对方式 |
| --- | --- | --- |
| 页面（App Router） | 14 个 `page.tsx` | `find src/app -name page.tsx` |
| API 路由 | 38 个 `route.ts` | `find src/app/api -name route.ts` |
| 数据模型 | 23 个 | `grep -c "^model " prisma/schema.prisma` |
| 业务库文件 | 34 个 | `ls src/lib` |
| 脚本（测试/运维/造数） | 26 个 | `ls scripts` |
| 迁移 | 6 个（init → retrieval → memory → extraction → graph → search/fts → perf index） | `ls prisma/migrations` |
| 测试基线 | smoke 59/59；20 个专项脚本 | `docs/3.0-REGRESSION-REPORT.md` |
| CI / ESLint / 单元测试 | **无**（`.github` 不存在，`package.json` 无 lint/test 脚本） | `ls .github`、`package.json` |
| 版本 | 3.0.1 | `src/components/shell/nav-config.ts`、`package.json` |

技术栈与 3.0.0 发布说明一致：Next.js 15 + React 19 + TS + Tailwind 3、Prisma 6 + SQLite（PG 可选未实测）、自建 Session 认证、OpenAI 兼容 Chat/Embedding、FTS5(trigram) + 向量 RRF。

## 2. 已有能力与实现位置（保留清单）

| 模块 | 实现位置 | 状态 |
| --- | --- | --- |
| 登录/注册/会话/改密 | `src/lib/auth.ts`、`src/lib/session.ts`、`src/app/api/auth/*` | 可用；Cookie HttpOnly + SameSite=Lax + 生产 Secure |
| 数据隔离 | 160 处 `userId: user.id` 条件（`grep -rn "userId: user.id" src/app/api`） | 可用；重点路由逐条核查 |
| CSRF 双提交 + 限流 | `src/lib/csrf.ts`、`src/lib/rate-core.ts`、`src/lib/rate-rules.ts`、`src/middleware.ts` | 可用；多实例未解决（见 P1-1） |
| 模型地址 SSRF / 链接抓取 SSRF | `src/lib/outbound.ts`、`src/lib/ip.ts`、`src/lib/ssrf.ts` | 可用（7/7 + 2 SKIP） |
| 上传 MIME+签名+10MB | `src/app/api/files/route.ts`、`src/lib/file-signature.ts` | 可用 |
| 搜索 FTS5 + 向量 + RRF | `src/lib/search.ts`、迁移 `20261216063612_search_fts_history` | 可用；过滤已作用于两路（3.0.1 修复） |
| 分块/索引/Embedding 降级 | `src/lib/chunker.ts`、`src/lib/indexer.ts`、`src/lib/embedding.ts` | 可用；远端 embedding 未实测 |
| 记忆生命周期 | `src/lib/memory-distill.ts`、`src/app/api/memories/*` | pending/confidence/usage 可用；无冲突/合并/过期 |
| 知识关系/图谱 | `src/lib/graph.ts`、`src/app/api/graph/*`、`/graph` | 可用；AI 候选真实生成未跑通（网络） |
| 文档抽取 | `src/lib/extract.ts`、`/api/files/[id]/extract` | docx/txt 实测；xlsx/pdf 库级；pptx 未实测 |
| 备份/恢复 | `scripts/db-backup.mjs`、`db-restore.mjs` | 仅 CLI；无界面/定时（见 P1-2） |
| 提示词注入隔离 | `src/lib/prompt-safety.ts` | 单测 + 5 处入口；模型对抗未跑（见 P1-6） |
| 审计 | `src/app/api/...` 无写接口；`/audit` 只读页 | 符合“审计只读”约束 |

## 3. 问题清单（P0–P3）

> 状态标记：**待修复** / **已存在且文档化** / **环境阻塞**。每条均给出真实位置与验证方式，不编造。

### P0（无）

未发现可导致数据丢失、权限绕过或系统无法启动的 P0 缺陷。依据：20 个脚本全绿、迁移演练 22 表行数一致、CSRF/SSRF/上传用例通过、160 处 `userId` 过滤抽查覆盖知识/链接/记忆/文件/关系/搜索。

### P1（高优先级，6 项）

| 编号 | 模块 | 问题 | 位置 | 影响 | 3.0.2 处理方案 | 验证方式 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P1-1 | 限流 | 限流计数存进程内 `Map`，多实例阈值按实例数放大 | `src/lib/rate-core.ts:1-20`、`rate-rules.ts` 注释 | 多实例/Serverless 下限流失效 | 实现 `RateStore` 抽象：`memory`（默认）/`postgres`（共享窗口，事务自增 + TTL），按 `DATABASE_URL` 自动选；保留 bypass 开关 | 两实例并发打点，429 计数一致；单实例回归 59/59 | 待修复 |
| P1-2 | 备份 | 只有 `db:backup`/`db:restore` CLI；无界面、无 API、无定时、无备份列表/保留策略 | `scripts/db-backup.mjs`、`settings` 页无备份分区 | 不满足“自动/定时/列表/验证/恢复”验收 | 新增 `Backup` 模型 + `/api/backups`（列表/创建/校验/恢复/删除）+ 设置页“备份与恢复”分区 + 可选 cron 说明；恢复仍走 SHA-256 + 行数核对，恢复前自动备份 | `verify-backup`：界面创建→校验→删除列表→恢复临时库行数一致；篡改拒绝 | 待修复 |
| P1-3 | 记忆 | 无冲突识别、合并、过期；`Memory` 缺 `version/mergedInto/expiresAt` | `prisma/schema.prisma` Memory、`memory-distill.ts` | 新旧信息矛盾时两条并存，检索可能引用过期结论 | additive 加列 `version/mergedIntoId/expiresAt`；新增冲突检测（同标题相似度 + 时间新旧）→ 生成“更新建议”待确认；过期按 `expiresAt` 自动 archived（仅标记，不删除）；检索排除 archived | `verify-memory-conflict`：旧记忆 A→新 B 给出更新建议；确认后旧条 archived/mergedInto；过期排除在召回外 | 待修复 |
| P1-4 | Embedding | 切换 Embedding 模型后无“索引版本/更新时间”，也无自动重建提示；`ChunkEmbedding` 仅 `model/dim/vector` | `prisma/schema.prisma` ChunkEmbedding、`indexer.ts` | 旧向量不会混用（按 model 过滤），但用户无法感知“当前索引来自旧模型”，检索可能长期缺失向量路 | 加 `indexVersion`（默认 1）与 `updatedAt`；`/api/ai/index` 状态返回“当前提供方 / 最后索引时间 / 距上次索引的模型变化”；变更提供方时 UI 明示需重建，提供一键重建 | `verify-reindex`：换 provider 后状态标记 stale；重建后 vector 命中恢复 | 待修复 |
| P1-5 | 部署 | Docker / PostgreSQL 均未实测，文档仅保留配置 | `Dockerfile`、`docker-compose.yml`、`docs/部署教程.md` | 对外宣称“可部署”缺乏证据 | 环境无 docker/psql，无法实测：在报告与 README 明确“未实测”，给出最小验证脚本与步骤，不伪造结果 | `docker --version`/`psql --version` 均不存在（已记录） | 环境阻塞 |
| P1-6 | AI 安全 | 注入防护只有规则 + 包裹单测；未做真实模型“服从性”对抗 | `prompt-safety.ts`、`ai.ts` | 无法证明模型确实忽略数据区指令 | 网络不可达（api.deepseek.com ETIMEDOUT），无法执行；补充可复用的对抗样例与本地回放测试（不宣称模型已抵御） | 保持 SKIP 并复测单测 | 环境阻塞 |

### P2（中优先级，10 项）

| 编号 | 模块 | 问题 | 位置 | 处理方案 |
| --- | --- | --- | --- | --- |
| P2-1 | 迁移 | FTS5 影子表使 `migrate dev` 判定 drift | `prisma/migrations/20261216063612_*` | 已文档化；3.0.2 增加 `scripts/check-migrations.mjs`（检测 FTS 存在时提示只用 deploy）与 README 警示 |
| P2-2 | 检索 | hash 向量噪声大，无 rerank；短查询依赖 LIKE | `search.ts`、`embedding.ts` | 保持如实降级；3.0.2 增加可选 rerank 接口位（未配置不启用），提升 hash 阈值可配置 |
| P2-3 | 性能 | 无响应缓存 | —— | P95 已 43ms，暂不引入；仅在报告说明取舍 |
| P2-4 | 工程 | 无 ESLint/单元测试/CI | `package.json` | 加 `lint`（next lint 或 eslint flat config）与最小单元测试目录；CI 需外部环境，文档说明 |
| P2-5 | 任务 | 抽取/索引/Embedding 同步执行，无队列/重试/取消 | `extract.ts`、`indexer.ts`、`IndexingTask` | 以 `IndexingTask` 为基础加“排队 + 单并发 + 失败重试”的最小 worker（进程内），接口返回 taskId |
| P2-6 | 备份 | 无保留策略/异地/加密 | `db-backup.mjs` | 增加 `--keep N` 清理旧备份；加密/异地列入已知限制 |
| P2-7 | 抽取 | PPTX 未实测、扫描件 skipped 分支未验证 | `extract.ts` | 补 PPTX 样例实测；扫描件明确 400/skipped 文案 |
| P2-8 | 上传 | 无病毒扫描、无压缩包炸弹场景（当前不收压缩包） | `files/route.ts` | 文档说明白名单不含压缩包；保持 MIME+签名+大小三重限制 |
| P2-9 | 搜索 | 历史无保留/隐私开关；cursor 仅 updated | `search.ts`、`api/knowledge` | 增加历史保留上限与清空入口已有；cursor 说明限制 |
| P2-10 | UI | 上下文面板仅 2 页、登录页仍深色、移动底栏 4 项、200% 缩放未测 | `context-panel.tsx`、`login/page.tsx`、`mobile-tabbar.tsx` | 3.0.2 UI 阶段逐项处理（面板接 AI/知识库、登录页浅色、底栏补入口、缩放抽查） |

### P3（低优先级，8 项）

| 编号 | 问题 | 位置 | 处理 |
| --- | --- | --- | --- |
| P3-1 | README 含大段历史实测（2.7.0） | `README.md:250+` | 重排为“当前版本 + 历史归档” |
| P3-2 | 测试脚本部分选择器依赖中文文案 | `scripts/verify-*.mjs` | 逐步改为 aria-label/role |
| P3-3 | 无 API 版本化 | `/api/*` | 单体内部使用，暂不做版本前缀 |
| P3-4 | 无 i18n | 全站中文硬编码 | 非目标，记录 |
| P3-5 | 无完整无障碍审计 | 全站 | 仅基础 aria；记录 |
| P3-6 | 未跑 `npm audit` | 依赖 | 3.0.2 执行并记录结果 |
| P3-7 | 备份仅 SQLite | `db-*.mjs` | 文档标注；PG 备份未提供 |
| P3-8 | 错误响应无机器码 | `lib/http.ts` | 增加 `code` 字段（可选） |

## 4. 3.0.2 执行计划（对应总指令 13 阶段）

| 阶段 | 交付 | 验收 |
| --- | --- | --- |
| 0 审查 | 本报告 | 问题清单可核对 |
| 1 修复 P1 | P1-1/2/3/4 落地；P1-5/6 标注环境阻塞 | 专项脚本 + smoke 不回退 |
| 2 数据库 | Backup 模型/迁移、记忆加列、ChunkEmbedding 加版本；迁移演练 | 旧库行数/抽样一致 |
| 3 RAG/Embedding | 索引版本、stale 提示、重建入口；真实 Embedding 仍缺 Key | verify-reindex + 既有 retrieval |
| 4 记忆 | 冲突建议、合并、过期 | verify-memory-conflict |
| 5 知识管理 | 摘要/关键词/关联已有；补重复/过期识别（只提示不自动改） | 专项脚本 |
| 6 UI | 面板接入 AI/知识库、登录页浅色、底栏补齐、缩放抽查 | 截图 + 响应式 |
| 7 性能 | 保持 43ms；新增备份列表查询开销评估 | perf 复测 |
| 8 测试 | 本轮新增脚本纳入回归；`npm audit`；lint | 报告 |
| 9 旧版本升级 | 用 3.0.1 备份库升级到 3.0.2 并逐项比对 | 迁移演练报告 |
| 10 构建/打包 | 3.0.2 包 + 文档齐全 | 校验 ZIP |

环境阻塞（不伪造）：Docker/PostgreSQL 未安装；远端 Embedding 无 Key；真实模型网络不可达（ETIMEDOUT）。

## 5. 审查局限声明

1. 本报告基于代码清点与关键链路审查，未逐行通读全部 34 个库文件与 38 个路由；问题定位均给出文件路径，修复阶段会逐条复核后再改。
2. 性能数字来自 3.0 阶段 1 万条样本实测（P95 43ms），3.0.2 不重复压测基线。
3. 未执行项（Docker/PG/真实模型/远端 Embedding）已在上文标注，不计入“已通过”。
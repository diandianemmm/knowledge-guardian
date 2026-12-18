# Knowledge Guardian 3.0.0 发布说明

- 发布日期：2026-12-16
- 版本：3.0.0（前一版本 2.0.7）
- 交付物：`knowledge-guardian-3.0.0.zip`（源码 + 文档 + 脚本 + 截图，不含 `.env` / 数据库 / 备份）

## 1. 本次发布包含什么

3.0 是一次「把 2.0.7 的能力补齐并验证」的升级，不是换皮：

| 阶段 | 交付 | 关键证据 |
| --- | --- | --- |
| P0 审计 | `docs/3.0-AUDIT-REPORT.md`（12 节 + P1–P11 清单） | 四大缺口、迁移风险、additive 约束 |
| P1 基础架构 | `lib/core`（日志/校验/事务/错误）、zod、CSP | verify-core 12/12 |
| P2 检索内核 | 分块、Embedding 降级链、向量存储、RRF | verify-retrieval 10/10 + 3/3 |
| P3 记忆 | pending/confidence/使用记录 | verify-memory 18/18 |
| P4 图谱 | 关系确认态、AI 候选、路径、孤立 | verify-graph 33/33 |
| P5 搜索 | FTS5 trigram + bm25 + 向量 RRF、历史/建议/高亮/过滤 | verify-search 25/25（hash）/ 24+SKIP2（默认） |
| P6 文档 | PDF/DOCX/TXT/XLSX/PPTX 抽取 + 分块索引 | verify-extract 13/13 |
| P7 UI | Drawer、列表化、审计头、锚点、全屏、浅色、上下文面板、移动底栏、5 形象桌宠 | 截图 18 张 / 响应式 70/70 无溢出 |
| P8 安全与数据 | 注入隔离、备份/恢复、迁移演练 | verify-p8 22/22 + SKIP1 |
| P9 性能 | 1 万条知识实测、索引、cursor | verify-perf 12/12（P95 43ms） |
| P10 回归 | `docs/3.0-REGRESSION-REPORT.md` | 20 脚本全绿，修复向量过滤缺陷 |
| P11 发布 | CHANGELOG、README/部署文档、最终包 | 本文件 |

## 2. 升级步骤（2.x → 3.0.0）

```bash
# 1) 备份
npm run db:backup            # 或 cp prisma/dev.db prisma/backup-<时间>.db

# 2) 拉取 3.0.0 源码后安装依赖
npm ci

# 3) 应用迁移（务必 deploy，不要 migrate dev）
npm run db:migrate

# 4) 构建并启动
npm run build
npm run start
```

注意事项：

- `prisma migrate dev` 会被 FTS5 影子表判定为 drift，可能要求重置数据库；请只用 `npm run db:migrate`。
- 迁移全部为 add/drop-free：现有表只加列（带默认值）与索引，旧数据不动；`KnowledgeRelation` 旧行默认 confirmed/manual/100。
- 搜索向量路需要 Embedding 提供方；未配置时界面与接口显示「关键词检索」，不会伪装语义检索。
- Docker / PostgreSQL 部署脚本保留但**本机未实测**（未安装 Docker 与 PostgreSQL），见 `docs/已知限制.md`。

## 3. 验证口径

- 本机 Windows x64 + Node 22 + SQLite 单实例 + 本机 Chrome（Playwright）。
- 性能数字来自 10,000 条知识数据集（`scripts/perf-seed.mjs`），15 次采样。
- SKIP 项均在 `docs/3.0-REGRESSION-REPORT.md` 列明原因（公网跳板 403、真实模型不可达、未配置 Embedding）。

## 4. 已知限制

完整清单见 `docs/已知限制.md`（33 条）与 `docs/UI升级未完成事项.md`（九个阶段）。重点：

1. 向量语义质量未用远端 Embedding 实测（本机 hash 仅验证召回通道）。
2. AI 候选关系与注入对抗未跑真实模型（网络不可达）。
3. FTS5 trigram <3 字查询降级 LIKE。
4. 备份/恢复仅 SQLite 单文件；无异地/加密/保留策略。
5. 响应缓存未实现（P95 已足够低）；cursor 仅 updated 排序。
6. Docker/PostgreSQL/Vercel 未实测。

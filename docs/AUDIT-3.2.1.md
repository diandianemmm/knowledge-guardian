# AUDIT-3.2.1 · 深度审计与修实（第一期 A1）

> 基线：`knowledge-guardian-3.2.0.zip`（646 文件 / 160.4 MB，版本双写 3.2.0）。
> 本轮：把 3.2.1 指令里「对外交付硬伤」与「检索/索引声明」逐条复测，能确认的修掉，确认不成立的写清依据。不照单全收，也不假装修完。

## 1. 逐条复测结论

| 指令中的声明 | 复测结论 | 依据 | 处置 |
| --- | --- | --- | --- |
| 发布包含 `prisma/dev.db`（含演示数据） | 成立 | 3.2.0 终包内确有 17 MB 演示库 | 新增 `scripts/pack-release.mjs`：默认排除 `dev.db`、`.env*`、`storage/`、`test-results/`；打包后回读 zip 校验必需文件与泄漏文件，不通过即非 0 退出 |
| 「收藏筛选只做加权，不真过滤」 | 不成立 | 关键词 SQL 有 `AND k.isFavorite = 1`，向量复核 `where` 也带 `isFavorite: true` | 不改逻辑，改为在回归里补端到端断言 |
| 时间筛选在向量路失效 | 成立（新发现） | `filterSql()` 拼了 `rangeDays`，向量候选复核的 `findMany` 漏了 `updatedAt` | 已修：复核条件补 `updatedAt: { gte: now - rangeDays*86400000 }` |
| 索引每轮只处理 20 篇 | 成立 | `MAX_DOCS_PER_CALL = 20`，`rebuildIndex` 取 `updatedAt desc` 前 20 篇即返回 | 队列侧改按 `(updatedAt, id)` 游标翻页至 `nextCursor` 为空（上限 100 页），单页 20 篇保护保留 |
| 索引无断点、无逐篇进度 | 成立 | 任务行 `done` 只在整轮结束写入，无游标、无跳过 | 已修：`onProgress` 逐篇写 `done/total`；`skipFresh` 按「分块存在且向量模型+版本一致」跳过 |
| 连点重建堆任务 | 成立 | `enqueueIndexTask` 未去重 | 已修：同用户 + 同动作 + 同目标已有排队任务时复用 |
| 检索无分页 | 成立 | `/api/search` 只有 `limit`，融合后直接 `slice(0, limit)` | 已修：`offset`（上限 300）+ `hasMore` + `poolSize`；候选池 `(offset+limit)*3`（上限 120）；翻页只回知识结果 |
| 向量候选 4000 上限「假装完整」 | 成立 | `chunkEmbedding.findMany({ take: 4000 })`，未接 ANN | 不改暴力余弦，改为返回 `vectorTruncated` 标记，如实暴露可能不完整 |
| 邮箱令牌只能写文件 | 成立 | `emailTransportMode()` 硬编码 `"dev"` | 新增 `src/lib/mailer.ts`：配 `SMTP_URL` + `SMTP_FROM` 走 nodemailer 真发信；未配置为 `dev-file`、缺发件人为 `smtp-misconfigured`、发信失败带摘要；失败仍未配置时落开发模式文件并在界面按 mode 标注 |

## 2. 本轮改动清单

- `src/lib/search.ts`：`rangeDays` 进入向量复核；新增 `offset` / `hasMore` / `poolSize` / `vectorTruncated`；候选上限常量化。
- `src/app/api/search/route.ts`：`offset` 参数；翻页只回知识结果；响应带分页与截断标记。
- `src/lib/indexer.ts`：`IndexRunOptions`（`skipFresh` / `onProgress` / `after` / `recordTask`）、`nextCursor`、`total`、`skipped`。
- `src/lib/index-queue.ts`：`runJobPages` 游标续跑 + 逐篇进度；入队去重。
- `src/lib/mailer.ts`（新增）、`src/lib/auth-tokens.ts`：邮件适配层接入，返回 `mode` / `delivered`。
- `scripts/pack-release.mjs`（新增）：脱敏打包 + 回读校验。
- 版本双写：`package.json` 与 `APP_VERSION` 均 3.2.1。

## 3. 未做与待核（如实）

- **MAX 视觉（A3）与官网/下载中心（A2）不在本轮**，属方案 A 后续两段。
- **收藏过滤端到端断言**：以源码依据 + 本轮回归覆盖；如脚本未覆盖 favorite 组合，A2 前补一条用例。
- **Docker / PostgreSQL 未实测**（本机无 Docker）；PG 静态审计仍为 blocked（FTS5 虚表 + `PRAGMA` + `MATCH/bm25`）。
- **SMTP 真发信未取证**：只验证「未配置 → dev-file」与配置不完整分支，未接真实 SMTP，不声称发信成功已验证。
- **ANN 未接入**：`vectorTruncated` 是诚实标记，不是修复。

## 4. 取证方式

```bash
npm run build
node scripts/smoke-test.mjs
node scripts/verify-search.mjs
node scripts/verify-index-queue.mjs
node scripts/pack-release.mjs <out.zip>
```

本轮实测记录见交付说明；`pack-release` 的 `release-check.json` 输出文件数、大小与 missing/leaked 结果。
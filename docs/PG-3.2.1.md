# PostgreSQL 兼容与验证（3.2.1）

> 结论先行：**应用整机已在真实 PostgreSQL（19.0）上跑通 `smoke` 60/60**：build → start → seed 演示数据 → 全量 smoke 全绿。
> 同时验证 schema 建库、检索 SQL（中文子串/加权排序/过滤/隔离）、Prisma 自身 `db push`；
> 并保留 PGlite（WASM）做 `npm test` 默认的快速回归（不启进程）。
> **仍未适配**：备份/恢复（代码是 SQLite 专属的 `VACUUM INTO` + `PRAGMA integrity_check` + `.db` 文件路径）、
> `pg_trgm` 索引与万级性能、PG 侧迁移历史与 CI。
> 本文写清「为什么不能重放 SQLite 迁移」「PG 该怎么建库」「已经验到什么程度」「还剩哪些风险」。

## 1. 为什么不能直接重放 SQLite 迁移

`prisma/migrations/**` 是 SQLite 方言，`scripts/pg-compat-audit.mjs` 静态审计标出三类不可执行项：

| 类别 | 出现位置 | 原因 |
| --- | --- | --- |
| `CREATE VIRTUAL TABLE ... USING fts5(...)` | `20261216063612_search_fts_history` | FTS5 是 SQLite 扩展，PG 没有 |
| `MATCH` / `bm25()` | 运行时 SQL（原 `search.ts`） | 同上 |
| `PRAGMA foreign_keys / defer_foreign_keys` | 5 个迁移 | PG 用 `ALTER TABLE ... DEFERRABLE` 与外键约束语义，无此命令 |
| `rowid` 关联 | `search.ts` FTS join | PG 无隐式 rowid |

因此 PG 路径**不重放 SQLite 迁移**，改为「按 Prisma 模型生成建库脚本」。

## 2. PG 建库步骤

```bash
# 1) 生成 PG DDL（读 prisma/schema.postgres.prisma，provider=postgresql）
node scripts/pg-schema.mjs
#    → 写入 prisma/postgres/schema.sql（700 行，含全部表/索引/外键）

# 2) 在 PG 实例上应用（任选其一）
psql "$DATABASE_URL" -f prisma/postgres/schema.sql
# 或
npx prisma db execute --file prisma/postgres/schema.sql --schema prisma/schema.postgres.prisma

# 3) 用 PG 方言生成 Client，并指向 PG
npx prisma generate --schema prisma/schema.postgres.prisma
export DATABASE_URL="postgresql://user:pass@host:5432/kg"
npm run build && npm run start
```

迁移历史（`_prisma_migrations`）在 PG 上为空属于预期：PG 用 schema 脚本建库，不用 `migrate deploy`。

## 3. 检索的方言层

新增 `src/lib/search-sql.ts`：

- `providerFromUrl()` 按连接串前缀判定方言；
- `buildPostgresKeywordPlan()` 生成 PG 检索 SQL：中文无词边界，用 `ILIKE` 子串匹配，按命中字段加权排序（标题 4 / 摘要 2 / 正文 1），并用 `ESCAPE` 转义 `%`/`_`/`\`；
- `search.ts` 在 PG 下走这条 SQL；SQLite 分支保持 FTS5 + `bm25` 不变（`hasFts()` 的 `sqlite_master` 探测只在 SQLite 执行）。

量大时应加 `pg_trgm` 索引（`CREATE EXTENSION pg_trgm; CREATE INDEX ... USING gin (title gin_trgm_ops)`），当前未加，属已知性能差距。

## 4. 已验证到什么程度

`tests/pg/keyword-search.test.ts`（PGlite 0.6.3，真实 PostgreSQL 内核编译为 WASM）：

| 验证项 | 结果 |
| --- | --- |
| `prisma/postgres/schema.sql` 全量建库 | 通过（表 ≥20 张） |
| `UserSetting` 含 `petEnergy / petEnergyAt / petSadUntil` | 通过（3 列齐全） |
| `petEnergy` 类型 = `double precision`，`petEnergyAt` = `timestamp` | 通过（不是 SQLite 的整数毫秒） |
| 中文子串检索（「知识」命中标题/正文/摘要） | 通过（k1、k2 命中，k3 不命中） |
| 加权排序（标题命中优先于正文命中） | 通过（k1 排第一） |
| 多词 AND 语义 | 通过（「知识」+「周报」→ 仅 k2） |
| 收藏 / 类型 / 时间范围过滤 | 通过 |
| LIKE 通配符转义（搜 `%` 不全表匹配） | 通过 |
| 用户隔离 | 通过 |

合计 **8 / 8**（PGlite）。

`tests/pg/real-pg.test.ts`（embedded-postgres 19.0，真实 postgres 进程 + 官方 `pg` 驱动，经 TCP）：

| 验证项 | 结果 |
| --- | --- |
| 服务端版本可读 | `PostgreSQL 19.0 on x86_64-windows, compiled by msvc-19.44.35230` |
| `schema.sql` 在真实 PG 建库 | 通过 |
| `pet_vitals` 三列与类型（double precision / timestamp） | 通过 |
| 关键词 SQL：中文子串 + 加权排序 + 多词 AND | 通过（与 PGlite 结果一致） |
| 收藏过滤 / 用户隔离 / 通配符转义 | 通过 |
| **Prisma 自己的 PG 连接器**（`prisma db push` 推同一 schema 到真实 PG） | 通过（约 2.0s） |

合计 **5 / 5**。运行方式：`PG_REAL=1 npx vitest run tests/pg/real-pg.test.ts`（默认跳过，`npm test` 不启动数据库）。

### 4.3 整机运行（build → start → seed → smoke）

| 步骤 | 命令/结果 |
| --- | --- |
| 起真实 PG | `node scripts/pg-dev-server.mjs`（端口 55432，库 `kg`，自动应用 `schema.sql`） |
| 生成 Client | **必须让 `prisma generate` 用 PG 方言**：`build` 脚本里含 `prisma generate`，会用默认 `schema.prisma` 覆盖客户端；实测因此首轮失败（`the URL must start with the protocol file:`） |
| 实际做法 | 临时把 `prisma/schema.prisma` 的 `provider` 切成 `postgresql`（备份原文件）→ `npm run build` → `DATABASE_URL=postgresql://... npx next start -p 3200` |
| 演示数据 | `BASE_URL=http://127.0.0.1:3200 node scripts/seed-demo.mjs` → 登录成功、链接 3、记忆 3 |
| **全量 smoke** | `BASE_URL=http://127.0.0.1:3200 node scripts/smoke-test.mjs` → **60 / 60 通过，0 失败** |
| 收尾 | 恢复 `provider=sqlite` → `prisma generate` → `npm run build` → 3100 上 smoke 仍 60/60 |

结论：**Prisma Client 连真实 PG 的整条链路（连接、查询、事务、写入）成立**，不是只验了 DDL。

## 5. 仍未验证（如实，按风险排序）

1. **备份/恢复未适配 PG**：`src/lib/backup.ts` 用的是 SQLite 专属的 `VACUUM INTO`、`PRAGMA integrity_check` 与 `file:` 路径拆分，在 PG 下会抛错；smoke 60 项未覆盖这两个接口，所以 60/60 不代表备份在 PG 上可用。PG 环境应改用 `pg_dump`/`pg_restore`，尚未实现。
2. **PG 方言的构建入口不固定**：当前靠「临时改 `schema.prisma` 的 provider」跑通，工程化做法应是给 PG 提供独立 build 脚本或 CI 变量（例如 `PRISMA_SCHEMA=prisma/schema.postgres.prisma`），未做。
3. **时间类型映射差异**：SQLite 下 `DateTime` 存毫秒整数，PG 下是 `timestamptz`；`search.ts` 的时间过滤已按方言分支处理（真实 PG 上已验证 `rangeDays` 过滤），其他手写 SQL 未逐一核对。
4. **PG 侧迁移历史与升级路径**：PG 用 schema 脚本建库，`_prisma_migrations` 为空；后续变更靠 `scripts/pg-schema.mjs` 重新生成 diff，未建立 CI 校验，两套路径存在分叉风险。
5. **性能**：未加 `pg_trgm` 索引，未做万级数据量对比测试。
6. **连接池与事务隔离级别**：`db push` 覆盖了连接建立，但应用运行期的池参数、`SERIALIZABLE` 等设置未验证。

## 6. 环境事实

本机 `docker / docker-compose / psql / pg_ctl / wsl` 全部不可用（已逐一探测）。改用两条不需要这些工具的路径拿到证据：

- `@electric-sql/pglite`（PostgreSQL 编译为 WASM，进程内）→ 快速回归，`npm test` 默认跑；
- `embedded-postgres` + `@embedded-postgres/windows-x64`（官方二进制，113 MB）→ 起真实 `postgres` 进程（端口 55432），`PG_REAL=1` 时跑，验证完自动 `stop()` 并清理数据目录。

两者都已写入 `devDependencies`，`npm install` 即可获得，无需 Docker。
/**
 * PostgreSQL 真实引擎验证（3.2.1）
 *
 * 为什么要这个测试：SQLite 的迁移里有 FTS5 虚表、PRAGMA、rowid，PostgreSQL 跑不了；
 * 本机又没有 Docker/psql。这里用 PGlite（编译成 WASM 的真实 PostgreSQL）做两件事：
 *  1) 把 `prisma/postgres/schema.sql`（由 prisma/schema.postgres.prisma 生成）真正建库；
 *  2) 在 PG 上跑方言层生成的检索 SQL，验证中文子串、加权排序与过滤条件的行为。
 *
 * 注意边界：这验证的是「DDL 与 SQL 在真实 PG 语义下成立」，不等于 Prisma Client 连 PG 的
 * 端到端链路（连接串、迁移历史、pg 驱动）也验证过——那需要真正的 PostgreSQL 实例。
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { buildPostgresKeywordPlan } from "@/lib/search-sql";

const USER_ID = "u1";
let db: PGlite;

async function seed() {
  const now = new Date().toISOString();
  await db.query(
    `INSERT INTO "User" (id, email, name, "passwordHash", "createdAt", "updatedAt") VALUES ($1,$2,$3,$4,$5,$5)`,
    [USER_ID, "pg@test.local", "PG", "hash", now],
  );
  const rows: [string, string, string, string, string, boolean][] = [
    ["k1", "知识管家设计", "本文讲知识管家的架构与检索策略", "摘要A", "note", false],
    ["k2", "周报", "本周做了索引优化，知识库增长 300 条", "摘要B", "note", true],
    ["k3", "随手记", "无关内容", "摘要C", "excerpt", false],
  ];
  for (const [id, title, content, summary, type, favorite] of rows) {
    await db.query(
      `INSERT INTO "Knowledge" (id, "userId", title, content, summary, type, "isFavorite", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
      [id, USER_ID, title, content, summary, type, favorite, now],
    );
  }
}

beforeAll(async () => {
  const ddl = readFileSync("prisma/postgres/schema.sql", "utf8");
  db = new PGlite();
  await db.exec(ddl);
  await seed();
});

describe("PostgreSQL DDL（schema.postgres.prisma 生成）", () => {
  it("全部表建成功，且 pet_vitals 三列存在", async () => {
    const tables = await db.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`,
    );
    const names = tables.rows.map((row) => row.table_name);
    expect(names).toContain("Knowledge");
    expect(names).toContain("UserSetting");
    expect(names.length).toBeGreaterThanOrEqual(20);

    const cols = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'UserSetting' AND column_name IN ('petEnergy','petEnergyAt','petSadUntil')`,
    );
    expect(cols.rows.map((row) => row.column_name).sort()).toEqual(["petEnergy", "petEnergyAt", "petSadUntil"]);
  });

  it("petEnergy 是双精度、petEnergyAt 是时间类型（不是 SQLite 的整数毫秒）", async () => {
    const types = await db.query<{ column_name: string; data_type: string }>(
      `SELECT column_name, data_type FROM information_schema.columns
       WHERE table_name = 'UserSetting' AND column_name IN ('petEnergy','petEnergyAt')`,
    );
    const map = Object.fromEntries(types.rows.map((row) => [row.column_name, row.data_type]));
    expect(map.petEnergy).toBe("double precision");
    expect(map.petEnergyAt).toContain("timestamp");
  });
});

describe("PG 关键词检索 SQL", () => {
  it("中文子串命中：标题/正文/摘要任一命中都返回", async () => {
    const plan = buildPostgresKeywordPlan({ userId: USER_ID, terms: ["知识"], limit: 10 });
    const result = await db.query<{ id: string; title: string }>(plan.sql, plan.params);
    const ids = result.rows.map((row) => row.id);
    expect(ids).toContain("k1");
    expect(ids).toContain("k2");
    expect(ids).not.toContain("k3");
  });

  it("按命中字段加权排序：标题命中排在只有正文命中之前", async () => {
    const plan = buildPostgresKeywordPlan({ userId: USER_ID, terms: ["知识"], limit: 10 });
    const result = await db.query<{ id: string }>(plan.sql, plan.params);
    // k1 标题含「知识」→ 4 分；k2 只有正文含 → 1 分
    expect(result.rows[0]?.id).toBe("k1");
  });

  it("多词按 AND 语义：两个词都要命中", async () => {
    const plan = buildPostgresKeywordPlan({ userId: USER_ID, terms: ["知识", "周报"], limit: 10 });
    const result = await db.query<{ id: string }>(plan.sql, plan.params);
    expect(result.rows.map((row) => row.id)).toEqual(["k2"]);
  });

  it("收藏过滤、类型过滤、时间范围过滤都生效", async () => {
    const fav = buildPostgresKeywordPlan({ userId: USER_ID, terms: ["知识"], filters: { favorite: true }, limit: 10 });
    expect((await db.query<{ id: string }>(fav.sql, fav.params)).rows.map((row) => row.id)).toEqual(["k2"]);

    const byType = buildPostgresKeywordPlan({ userId: USER_ID, terms: ["知识"], filters: { type: "note" }, limit: 10 });
    expect((await db.query<{ id: string }>(byType.sql, byType.params)).rows.map((row) => row.id).sort()).toEqual(["k1", "k2"]);

    const recent = buildPostgresKeywordPlan({ userId: USER_ID, terms: ["知识"], filters: { rangeDays: 1 }, limit: 10 });
    expect((await db.query<{ id: string }>(recent.sql, recent.params)).rows.length).toBe(2);

    const old = buildPostgresKeywordPlan({
      userId: USER_ID,
      terms: ["知识"],
      filters: { rangeDays: 1 },
      limit: 10,
      now: Date.now() + 3 * 86_400_000,
    });
    expect((await db.query<{ id: string }>(old.sql, old.params)).rows.length).toBe(0);
  });

  it("LIKE 通配符被转义：搜 `%` 不会变成全表匹配", async () => {
    const plan = buildPostgresKeywordPlan({ userId: USER_ID, terms: ["%"], limit: 10 });
    expect(plan.params[1]).toBe("%\\%%");
    const result = await db.query<{ id: string }>(plan.sql, plan.params);
    expect(result.rows.length).toBe(0);
  });

  it("用户隔离：别的 userId 查不到", async () => {
    const plan = buildPostgresKeywordPlan({ userId: "other-user", terms: ["知识"], limit: 10 });
    expect((await db.query<{ id: string }>(plan.sql, plan.params)).rows.length).toBe(0);
  });
});
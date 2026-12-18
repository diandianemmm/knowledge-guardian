/**
 * 真实 PostgreSQL 服务端验证（3.2.1）
 *
 * 与 tests/pg/keyword-search.test.ts（PGlite WASM）不同：这里起的是 **真实 postgres 进程**
 * （embedded-postgres 提供 Windows/Linux/macOS 官方二进制），经过 TCP + 官方 `pg` 驱动，
 * 因此能覆盖 PGlite 覆盖不到的「真实服务端 + wire protocol」这一半。
 *
 * 默认跳过（`npm test` 不启动数据库）；显式运行：
 *   PG_REAL=1 npx vitest run tests/pg/real-pg.test.ts
 *
 * 验证四件事：
 *  1) prisma/postgres/schema.sql 能在真实 PG 上全量建库（含 pet_vitals 三列）；
 *  2) 方言层生成的检索 SQL 在真实 PG 上结果与 PGlite 一致（中文子串/加权排序/过滤/隔离）；
 *  3) Prisma 自己的 PG 连接器能用同一 schema 建库（`prisma db push`，走 Prisma 引擎而非我们的脚本）；
 *  4) 一并记录服务端版本号作为环境证据。
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";
import { buildPostgresKeywordPlan } from "@/lib/search-sql";

const PORT = 55432;
const USER_ID = "u1";
const dir = ".pgdata-vitest";
const url = (db: string) => `postgresql://postgres:password@127.0.0.1:${PORT}/${db}`;

let server: EmbeddedPostgres;
let client: Client;
let version = "";

const run = process.env.PG_REAL === "1";

describe.skipIf(!run)("真实 PostgreSQL 服务端", () => {
  beforeAll(async () => {
    server = new EmbeddedPostgres({
      databaseDir: dir,
      user: "postgres",
      password: "password",
      port: PORT,
      persistent: false,
      onLog: () => {},
      onError: () => {},
    });
    await server.initialise();
    await server.start();
    await server.createDatabase("kg");
    await server.createDatabase("kg2");

    client = new Client({ connectionString: url("kg") });
    await client.connect();
    const ddl = readFileSync("prisma/postgres/schema.sql", "utf8");
    await client.query(ddl);
    const v = await client.query<{ version: string }>("SELECT version()");
    version = v.rows[0]?.version ?? "";
    console.log(`[real-pg] ${version}`);

    const now = new Date().toISOString();
    await client.query(
      `INSERT INTO "User" (id, email, name, "passwordHash", "createdAt", "updatedAt") VALUES ($1,$2,$3,$4,$5,$5)`,
      [USER_ID, "real@pg.local", "RealPG", "hash", now],
    );
    const rows: [string, string, string, string, string, boolean][] = [
      ["k1", "知识管家设计", "本文讲知识管家的架构与检索策略", "摘要A", "note", false],
      ["k2", "周报", "本周做了索引优化，知识库增长 300 条", "摘要B", "note", true],
      ["k3", "随手记", "无关内容", "摘要C", "excerpt", false],
    ];
    for (const [id, title, content, summary, type, favorite] of rows) {
      await client.query(
        `INSERT INTO "Knowledge" (id, "userId", title, content, summary, type, "isFavorite", "createdAt", "updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
        [id, USER_ID, title, content, summary, type, favorite, now],
      );
    }
  }, 120_000);

  afterAll(async () => {
    await client?.end().catch(() => {});
    await server?.stop().catch(() => {});
  });

  it("服务端是真实 PostgreSQL（version() 可读）", () => {
    expect(version).toMatch(/PostgreSQL \d+\.\d+/);
  });

  it("schema.sql 建库成功，pet_vitals 三列与类型正确", async () => {
    const cols = await client.query<{ column_name: string; data_type: string }>(
      `SELECT column_name, data_type FROM information_schema.columns
       WHERE table_name = 'UserSetting' AND column_name IN ('petEnergy','petEnergyAt','petSadUntil')`,
    );
    const map = Object.fromEntries(cols.rows.map((r) => [r.column_name, r.data_type]));
    expect(Object.keys(map).sort()).toEqual(["petEnergy", "petEnergyAt", "petSadUntil"]);
    expect(map.petEnergy).toBe("double precision");
    expect(map.petEnergyAt).toContain("timestamp");
  });

  it("关键词 SQL 在真实 PG 上：中文子串 + 加权排序 + 多词 AND", async () => {
    const a = buildPostgresKeywordPlan({ userId: USER_ID, terms: ["知识"], limit: 10 });
    const r1 = await client.query<{ id: string }>(a.sql, a.params);
    expect(r1.rows.map((r) => r.id)[0]).toBe("k1");
    expect(r1.rows.map((r) => r.id)).toContain("k2");
    expect(r1.rows.map((r) => r.id)).not.toContain("k3");

    const b = buildPostgresKeywordPlan({ userId: USER_ID, terms: ["知识", "周报"], limit: 10 });
    expect((await client.query<{ id: string }>(b.sql, b.params)).rows.map((r) => r.id)).toEqual(["k2"]);
  });

  it("过滤与隔离在真实 PG 上同样成立", async () => {
    const fav = buildPostgresKeywordPlan({ userId: USER_ID, terms: ["知识"], filters: { favorite: true }, limit: 10 });
    expect((await client.query<{ id: string }>(fav.sql, fav.params)).rows.map((r) => r.id)).toEqual(["k2"]);

    const other = buildPostgresKeywordPlan({ userId: "someone-else", terms: ["知识"], limit: 10 });
    expect((await client.query<{ id: string }>(other.sql, other.params)).rows.length).toBe(0);

    const escaped = buildPostgresKeywordPlan({ userId: USER_ID, terms: ["%"], limit: 10 });
    expect((await client.query<{ id: string }>(escaped.sql, escaped.params)).rows.length).toBe(0);
  });

  it("Prisma 自己的 PG 连接器能把同一 schema 推到真实 PG（db push）", async () => {
    const output = execFileSync(
      "npx",
      ["prisma", "db", "push", "--schema", "prisma/schema.postgres.prisma", "--skip-generate"],
      {
        encoding: "utf8",
        shell: process.platform === "win32",
        env: { ...process.env, DATABASE_URL: url("kg2") },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    expect(output).toMatch(/now in sync|already in sync|Prisma/i);
  }, 120_000);
});
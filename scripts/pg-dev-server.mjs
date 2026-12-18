/**
 * 开发用 PostgreSQL 服务（3.2.1）
 *
 * 用途：在没有 Docker / psql 的机器上，用 embedded-postgres 的官方二进制起一个真实 PG，
 * 供「应用整机跑在 PG 上」的验证使用（build → start → smoke 60 项）。
 *
 * 行为：
 *  - 数据目录 .pgdata-app（持久化，重启保留）；首次自动 initdb；
 *  - 建库 kg（已存在则跳过）；
 *  - 若 public schema 为空，自动应用 prisma/postgres/schema.sql；
 *  - 前台常驻，Ctrl+C / SIGTERM 时 stop() 干净的关闭。
 *
 * 用法：node scripts/pg-dev-server.mjs   （端口 55432，用户 postgres / 密码 password）
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";

const require = createRequire(import.meta.url);
const PORT = Number(process.env.PG_PORT || 55432);
const DIR = process.env.PG_DIR || ".pgdata-app";
const DB = "kg";
const DSN = `postgresql://postgres:password@127.0.0.1:${PORT}/${DB}`;

const server = new EmbeddedPostgres({
  databaseDir: DIR,
  user: "postgres",
  password: "password",
  port: PORT,
  persistent: true,
  onLog: () => {},
  onError: (error) => console.error("[pg]", error?.message ?? error),
});

if (!existsSync(DIR)) {
  console.log("[pg] 首次初始化数据目录…");
  await server.initialise();
}
await server.start();
try {
  await server.createDatabase(DB);
  console.log(`[pg] 已创建数据库 ${DB}`);
} catch (error) {
  if (!/already exists/i.test(String(error?.message ?? error))) throw error;
  console.log(`[pg] 数据库 ${DB} 已存在`);
}

const client = new Client({ connectionString: DSN });
await client.connect();
const { rows } = await client.query(
  `SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'`,
);
if ((rows[0]?.n ?? 0) === 0) {
  console.log("[pg] public schema 为空，应用 prisma/postgres/schema.sql");
  await client.query(readFileSync("prisma/postgres/schema.sql", "utf8"));
}
const cols = await client.query(
  `SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'UserSetting' AND column_name LIKE 'pet%'`,
);
await client.end();
console.log(`[pg] ready · ${DSN} · UserSetting.pet* 列=${cols.rows[0]?.n ?? 0}`);

const shutdown = async () => {
  console.log("[pg] 关闭…");
  await server.stop().catch(() => {});
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
setInterval(() => {}, 1 << 30);
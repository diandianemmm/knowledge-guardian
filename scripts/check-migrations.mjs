/**
 * 3.0.2 P2-1 · 迁移前置检查
 *
 * 用途：升级或部署前确认迁移状态，避免误用 `prisma migrate dev`。
 * - 对比 prisma/migrations 目录与 _prisma_migrations 表：未应用 / 失败（finished_at 为空且未回滚）会以退出码 1 报错；
 * - 检测 FTS5 影子表：存在时会提示只能用 `npm run db:migrate`（即 migrate deploy），因为 `migrate dev` 会把影子表判为 drift。
 *
 * 用法：node scripts/check-migrations.mjs
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT, "prisma", "migrations");

const dirs = (await fs.readdir(MIGRATIONS_DIR, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const prisma = new PrismaClient();
let rows = [];
try {
  rows = await prisma.$queryRawUnsafe(
    'SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY started_at',
  );
} finally {
  await prisma.$disconnect();
}

const applied = new Set(rows.filter((row) => row.finished_at).map((row) => row.migration_name));
const failed = rows.filter((row) => !row.finished_at && !row.rolled_back_at).map((row) => row.migration_name);
const pending = dirs.filter((name) => !applied.has(name));

const prisma2 = new PrismaClient();
let ftsTables = [];
try {
  ftsTables = await prisma2.$queryRawUnsafe(
    "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'KnowledgeFts%'",
  );
} finally {
  await prisma2.$disconnect();
}

console.log(`迁移目录：${dirs.length} 个`);
console.log(`已应用：${applied.size} 个`);
console.log(`未应用：${pending.length ? pending.join(", ") : "无"}`);
console.log(`执行失败未回滚：${failed.length ? failed.join(", ") : "无"}`);
if (ftsTables.length > 0) {
  console.log(`检测到 FTS5 影子表 ${ftsTables.length} 张：升级只能用 \`npm run db:migrate\`（migrate deploy），不要用 \`prisma migrate dev\`。`);
}

if (failed.length > 0 || pending.length > 0) {
  console.error("迁移状态不完整：请先 `npx prisma migrate resolve` 处理失败项，或执行 `npm run db:migrate` 应用未执行迁移。");
  process.exit(1);
}
console.log("迁移状态检查通过。");
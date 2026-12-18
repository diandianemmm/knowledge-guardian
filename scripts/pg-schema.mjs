/**
 * 生成 PostgreSQL 建库脚本（3.2.1）
 *
 * SQLite 的 prisma/migrations 里含 FTS5 虚表、PRAGMA、rowid，PostgreSQL 无法执行；
 * 因此 PG 走「从 Prisma 模型生成 DDL」，而不是重放 SQLite 迁移。
 * 用法：node scripts/pg-schema.mjs   → 重写 prisma/postgres/schema.sql
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const sql = execFileSync(
  "npx",
  [
    "prisma",
    "migrate",
    "diff",
    "--from-empty",
    "--to-schema-datamodel",
    "prisma/schema.postgres.prisma",
    "--script",
  ],
  { encoding: "utf8", shell: process.platform === "win32" },
);
writeFileSync("prisma/postgres/schema.sql", sql, "utf8");
console.log(`已生成 prisma/postgres/schema.sql（${sql.split("\n").length} 行）`);

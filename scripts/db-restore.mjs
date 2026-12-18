/**
 * 3.0 · P8 数据库恢复
 *
 * 安全规则：
 * 1. 只接受带清单（`.manifest.json`）的备份，并逐一核对 SHA-256 与 integrity_check；
 * 2. 恢复前自动为当前库再做一次 `VACUUM INTO` 备份（防误操作）；
 * 3. 服务在 3100 端口运行时拒绝恢复（可 `--force` 明确覆盖）；
 * 4. 恢复后用独立连接核对行数，与清单不一致则如实报错、不宣称成功。
 *
 * 用法：node scripts/db-restore.mjs <backup.db> [--force]
 */
import { promises as fs, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import net from "node:net";
import { PrismaClient } from "@prisma/client";

const ROOT = process.cwd();
const PRISMA_DIR = path.join(ROOT, "prisma");

function readEnv() {
  const env = {};
  try {
    const text = readFileSync(path.join(ROOT, ".env"), "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (match) env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch {
    /* 缺省允许 */
  }
  return env;
}

function resolveDbPath(env) {
  const raw = process.env.DATABASE_URL || env.DATABASE_URL || "file:./dev.db";
  const filePart = raw.replace(/^file:/, "");
  return path.isAbsolute(filePart) ? filePart : path.join(PRISMA_DIR, filePart);
}

function portBusy(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port }, () => {
      socket.end();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
    socket.setTimeout(800, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

const args = process.argv.slice(2);
const force = args.includes("--force");
const target = args.find((item) => !item.startsWith("--"));

if (!target) {
  console.error("用法：node scripts/db-restore.mjs <backup.db> [--force]");
  process.exit(1);
}
const backupPath = path.resolve(ROOT, target);
if (!existsSync(backupPath)) {
  console.error(`备份文件不存在：${backupPath}`);
  process.exit(1);
}
const manifestPath = `${backupPath}.manifest.json`;
if (!existsSync(manifestPath)) {
  console.error("缺少清单文件（.manifest.json），无法校验备份来源与完整性，已拒绝恢复");
  process.exit(1);
}

const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
const buffer = await fs.readFile(backupPath);
const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
if (sha256 !== manifest.sha256) {
  console.error(`SHA-256 校验失败：期望 ${manifest.sha256?.slice(0, 16)}…，实际 ${sha256.slice(0, 16)}…`);
  process.exit(1);
}

const backupPrisma = new PrismaClient({ datasourceUrl: `file:${backupPath}` });
try {
  const check = await backupPrisma.$queryRawUnsafe("PRAGMA integrity_check");
  const integrity = String(Object.values(check[0] ?? {})[0] ?? "");
  if (integrity !== "ok") {
    console.error(`备份 integrity_check 失败：${integrity}`);
    process.exit(1);
  }
} finally {
  await backupPrisma.$disconnect();
}

const env = readEnv();
const dbPath = resolveDbPath(env);

if (await portBusy(3100)) {
  if (!force) {
    console.error("检测到 3100 端口有服务在运行；请先停止服务再恢复（确需覆盖请加 --force）");
    process.exit(1);
  }
  console.warn("警告：3100 端口仍有服务运行，已按 --force 继续");
}

// 恢复前先备份当前库（VACUUM INTO 一致性快照）
if (existsSync(dbPath)) {
  const preDir = path.join(ROOT, "storage", "backups");
  await fs.mkdir(preDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const preTarget = path.join(preDir, `kg-pre-restore-${stamp}.db`);
  const prisma = new PrismaClient();
  try {
    await prisma.$executeRawUnsafe(`VACUUM INTO '${preTarget.replace(/'/g, "''")}'`);
  } finally {
    await prisma.$disconnect();
  }
  console.log(`恢复前已备份当前库：${preTarget}`);
}

await fs.copyFile(backupPath, dbPath);
for (const suffix of ["-wal", "-shm"]) {
  await fs.rm(`${dbPath}${suffix}`, { force: true });
}

const restoredPrisma = new PrismaClient();
const mismatches = [];
try {
  const check = await restoredPrisma.$queryRawUnsafe("PRAGMA integrity_check");
  const integrity = String(Object.values(check[0] ?? {})[0] ?? "");
  if (integrity !== "ok") mismatches.push(`integrity_check=${integrity}`);

  for (const [table, expected] of Object.entries(manifest.counts ?? {})) {
    if (expected === null) continue;
    try {
      const rows = await restoredPrisma.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM "${table}"`);
      const actual = Number(rows[0]?.n ?? 0);
      if (actual !== expected) mismatches.push(`${table}: 期望 ${expected}，实际 ${actual}`);
    } catch {
      mismatches.push(`${table}: 恢复后无法读取`);
    }
  }
} finally {
  await restoredPrisma.$disconnect();
}

if (mismatches.length > 0) {
  console.error(`恢复完成但校验未通过：\n- ${mismatches.join("\n- ")}`);
  process.exit(1);
}

console.log(`恢复完成：${dbPath}`);
console.log(`来源：${manifest.file}（${new Date(manifest.createdAt).toLocaleString("zh-CN")}）`);
console.log(`行数校验：${Object.keys(manifest.counts ?? {}).length} 张表与清单一致`);
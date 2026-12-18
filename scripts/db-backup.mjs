/**
 * 3.0 · P8 数据库备份
 *
 * - 用 SQLite `VACUUM INTO` 生成一致性快照（比直接 copy 安全，不受 WAL 影响）；
 * - 校验快照：`PRAGMA integrity_check` + 关键表行数 + SHA-256；
 * - 清单写入 `<backup>.manifest.json`，供恢复脚本核对。
 *
 * - `--keep N` 只保留最近 N 份备份（默认不清理；与界面 BACKUP_KEEP 独立）
 *
 * 用法：node scripts/db-backup.mjs [--out storage/backups] [--keep 5]
 */
import { promises as fs, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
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
    /* .env 可缺省，用默认值 */
  }
  return env;
}

export function resolveDbPath(env) {
  const raw = process.env.DATABASE_URL || env.DATABASE_URL || "file:./dev.db";
  const filePart = raw.replace(/^file:/, "");
  return path.isAbsolute(filePart) ? filePart : path.join(PRISMA_DIR, filePart);
}

const env = readEnv();
const dbPath = resolveDbPath(env);
if (!existsSync(dbPath)) {
  console.error(`数据库文件不存在：${dbPath}`);
  process.exit(1);
}

const outIndex = process.argv.indexOf("--out");
const outDir = path.resolve(ROOT, outIndex > 0 ? process.argv[outIndex + 1] : "storage/backups");
await fs.mkdir(outDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const target = path.join(outDir, `kg-${stamp}.db`);

const prisma = new PrismaClient();
try {
  const escaped = target.replace(/'/g, "''");
  await prisma.$executeRawUnsafe(`VACUUM INTO '${escaped}'`);
} finally {
  await prisma.$disconnect();
}

// 用独立连接校验快照，而不是相信"复制成功"
const backupPrisma = new PrismaClient({ datasourceUrl: `file:${target}` });
const tables = [
  "User",
  "Session",
  "Knowledge",
  "KnowledgeVersion",
  "KnowledgeTag",
  "Tag",
  "KnowledgeCategory",
  "KnowledgeRelation",
  "Link",
  "Memory",
  "MemoryUsage",
  "AIProvider",
  "AIModel",
  "AIConversation",
  "AIMessage",
  "AIUsage",
  "FileAsset",
  "AuditLog",
  "UserSetting",
  "KnowledgeChunk",
  "ChunkEmbedding",
  "IndexingTask",
  "SearchQuery",
];

let integrity = "";
const counts = {};
try {
  const check = await backupPrisma.$queryRawUnsafe("PRAGMA integrity_check");
  integrity = String(Object.values(check[0] ?? {})[0] ?? "");
  for (const table of tables) {
    try {
      const rows = await backupPrisma.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM "${table}"`);
      counts[table] = Number(rows[0]?.n ?? 0);
    } catch {
      counts[table] = null; // 旧版本库可能没有该表，如实记为 null
    }
  }
} finally {
  await backupPrisma.$disconnect();
}

const buffer = await fs.readFile(target);
const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
const manifest = {
  file: path.basename(target),
  createdAt: new Date().toISOString(),
  source: dbPath,
  size: buffer.byteLength,
  sha256,
  integrity,
  counts,
};
await fs.writeFile(`${target}.manifest.json`, JSON.stringify(manifest, null, 2), "utf8");

if (integrity !== "ok") {
  console.error(`备份完整性校验失败：${integrity}`);
  process.exit(1);
}

// P2-6：可选保留策略，只删除 kg-*.db 及其清单，不动其它文件
const keepIndex = process.argv.indexOf("--keep");
const keep = keepIndex > 0 ? Number(process.argv[keepIndex + 1]) : 0;
if (keep > 0) {
  const entries = (await fs.readdir(outDir))
    .filter((name) => /^kg-.*\.db$/.test(name))
    .map((name) => ({ name, mtime: 0 }));
  for (const entry of entries) {
    entry.mtime = (await fs.stat(path.join(outDir, entry.name))).mtimeMs;
  }
  entries.sort((a, b) => b.mtime - a.mtime);
  const stale = entries.slice(keep);
  for (const entry of stale) {
    await fs.rm(path.join(outDir, entry.name), { force: true });
    await fs.rm(path.join(outDir, `${entry.name}.manifest.json`), { force: true });
  }
  console.log(`保留策略：保留 ${keep} 份，清理 ${stale.length} 份旧备份`);
}

console.log(`备份完成：${target}`);
console.log(`大小：${(buffer.byteLength / 1024 / 1024).toFixed(2)} MB · SHA-256 ${sha256.slice(0, 16)}…`);
console.log(`行数抽样：${JSON.stringify(counts)}`);
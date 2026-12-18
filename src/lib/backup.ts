import { promises as fs, existsSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { prisma } from "./db";
import { logger } from "./core/logger";
import { notify } from "./notify";

/**
 * 3.0.2 P1-2：备份记录服务
 *
 * - 生成：SQLite `VACUUM INTO` 一致性快照 → SHA-256 → integrity_check + 23 表行数 → 写 `Backup` 记录；
 * - 校验：重新计算哈希/完整性/行数，结果回写 status；
 * - 删除：删文件 + 记录；
 * - 恢复：不在运行中的服务内执行（会覆盖正在使用的数据库），只返回 CLI 命令与说明。
 * 保留策略：每个用户最多保留 `BACKUP_KEEP`（默认 5）份，超出按时间删除最旧。
 */

export const BACKUP_TABLES = [
  "User", "Session", "Knowledge", "KnowledgeVersion", "KnowledgeTag", "Tag", "KnowledgeCategory",
  "KnowledgeRelation", "Link", "Memory", "MemoryUsage", "AIProvider", "AIModel", "AIConversation",
  "AIMessage", "AIUsage", "FileAsset", "AuditLog", "UserSetting", "KnowledgeChunk", "ChunkEmbedding",
  "IndexingTask", "SearchQuery",
];

const BACKUP_KEEP = Math.max(1, Number(process.env.BACKUP_KEEP || 5));

function backupDir() {
  return path.join(process.cwd(), "storage", "backups");
}

function dbPath() {
  const raw = process.env.DATABASE_URL || "file:./dev.db";
  const filePart = raw.replace(/^file:/, "");
  return path.isAbsolute(filePart) ? filePart : path.join(process.cwd(), "prisma", filePart);
}

async function snapshotCounts(file: string) {
  const client = new PrismaClient({ datasourceUrl: `file:${file}` });
  const counts: Record<string, number | null> = {};
  let integrity = "";
  try {
    const rows = (await client.$queryRawUnsafe("PRAGMA integrity_check")) as Array<Record<string, unknown>>;
    integrity = String(Object.values(rows[0] ?? {})[0] ?? "");
    for (const table of BACKUP_TABLES) {
      try {
        const result = (await client.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM "${table}"`)) as Array<{ n: number | bigint }>;
        counts[table] = Number(result[0]?.n ?? 0);
      } catch {
        counts[table] = null;
      }
    }
  } finally {
    await client.$disconnect();
  }
  return { integrity, counts };
}

export async function createBackup(userId: string, note = "") {
  const dir = backupDir();
  await fs.mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `kg-${userId.slice(-6)}-${stamp}.db`;
  const target = path.join(dir, filename);
  const escaped = target.replace(/'/g, "''");
  await prisma.$executeRawUnsafe(`VACUUM INTO '${escaped}'`);

  const buffer = await fs.readFile(target);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const { integrity, counts } = await snapshotCounts(target);

  const row = await prisma.backup.create({
    data: {
      userId,
      filename,
      size: buffer.byteLength,
      sha256,
      counts: JSON.stringify(counts),
      status: integrity === "ok" ? "ready" : "failed",
      note: note.slice(0, 200),
    },
  });

  // 保留策略：超出 keep 的最旧记录连同文件一起删除
  const old = await prisma.backup.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    skip: BACKUP_KEEP,
    select: { id: true, filename: true },
  });
  for (const item of old) {
    await fs.rm(path.join(dir, item.filename), { force: true });
    await prisma.backup.delete({ where: { id: item.id } });
  }
  // 保留策略真实发生清理时提醒一次（system 类），没有清理则不产生通知
  if (old.length > 0) {
    await notify(userId, {
      kind: "system",
      title: "已清理旧备份",
      body: `按保留策略保留最近 ${BACKUP_KEEP} 份，本次清理 ${old.length} 份旧备份`,
      href: "/settings#backup",
    });
  }

  return { row, integrity, source: dbPath() };
}

export async function verifyBackup(id: string, userId: string) {
  const row = await prisma.backup.findFirst({ where: { id, userId } });
  if (!row) return null;
  const file = path.join(backupDir(), row.filename);
  if (!existsSync(file)) {
    const updated = await prisma.backup.update({ where: { id: row.id }, data: { status: "missing" } });
    return { row: updated, shaMatches: false, integrity: "missing", counts: null };
  }
  const buffer = await fs.readFile(file);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const { integrity, counts } = await snapshotCounts(file);
  const shaMatches = sha256 === row.sha256;
  const stored = JSON.parse(row.counts || "{}") as Record<string, number | null>;
  const countsMatch = BACKUP_TABLES.every((table) => stored[table] === counts[table]);
  const status = shaMatches && integrity === "ok" && countsMatch ? "ready" : "failed";
  const updated = await prisma.backup.update({
    where: { id: row.id },
    data: { status, counts: JSON.stringify(counts) },
  });
  logger.info("backup.verify", { backupId: row.id, shaMatches, integrity, countsMatch });
  return { row: updated, shaMatches, integrity, counts, countsMatch };
}

export async function deleteBackup(id: string, userId: string) {
  const row = await prisma.backup.findFirst({ where: { id, userId } });
  if (!row) return false;
  await fs.rm(path.join(backupDir(), row.filename), { force: true });
  await prisma.backup.delete({ where: { id: row.id } });
  return true;
}

export async function listBackups(userId: string) {
  const rows = await prisma.backup.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return rows.map((row) => {
    const file = path.join(backupDir(), row.filename);
    return {
      id: row.id,
      filename: row.filename,
      size: row.size,
      sha256: row.sha256,
      status: existsSync(file) ? row.status : "missing",
      note: row.note,
      createdAt: row.createdAt.toISOString(),
      path: file,
      restoreCommand: `npm run db:restore -- "${file}"`,
      counts: JSON.parse(row.counts || "{}"),
    };
  });
}

export { BACKUP_KEEP };

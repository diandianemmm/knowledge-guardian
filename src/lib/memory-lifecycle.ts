import { prisma } from "@/lib/db";

/**
 * 3.0.2 P1-3 记忆生命周期：冲突检测建议、合并、过期归档。
 * 规则全部为确定性文本比较，不调用模型、不伪造置信度。
 */

const STOP = new Set(["的", "了", "和", "与", "是", "在", "有", "我", "也", "就", "都", "而", "及", "等", "这", "那"]);

function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/[\s0-9０-９，。；：、！？,.!?;:()[\]{}"'“”‘’《》<>【】\-—_/\\|]+/g, "")
    .trim();
}

function bigrams(text: string) {
  const set = new Set<string>();
  const clean = normalize(text);
  for (let i = 0; i < clean.length - 1; i += 1) {
    const pair = clean.slice(i, i + 2);
    if (!STOP.has(pair)) set.add(pair);
  }
  return set;
}

function jaccard(a: Set<string>, b: Set<string>) {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const item of a) if (b.has(item)) inter += 1;
  return inter / (a.size + b.size - inter);
}

export type ConflictCandidate = {
  id: string;
  title: string;
  score: number;
  reasons: string[];
  updatedAt: Date;
};

/** 与用户现有 active 记忆比较：标题归一化相同、标题包含、正文相似度 ≥ 0.30 视为冲突候选 */
export async function findConflicts(
  userId: string,
  input: { title: string; content: string; excludeId?: string },
): Promise<ConflictCandidate[]> {
  const pool = await prisma.memory.findMany({
    where: { userId, status: "active", ...(input.excludeId ? { id: { not: input.excludeId } } : {}) },
    select: { id: true, title: true, content: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });

  const titleKey = normalize(input.title);
  const contentGram = bigrams(input.content);
  const titleGram = bigrams(input.title);
  const out: ConflictCandidate[] = [];

  for (const row of pool) {
    const reasons: string[] = [];
    let score = 0;
    const rowTitle = normalize(row.title);
    if (titleKey && rowTitle && titleKey === rowTitle) {
      score = Math.max(score, 100);
      reasons.push("标题完全相同");
    } else if (titleKey.length >= 3 && rowTitle.length >= 3 && (titleKey.includes(rowTitle) || rowTitle.includes(titleKey))) {
      score = Math.max(score, 75);
      reasons.push("标题互相包含");
    }
    const titleSim = jaccard(titleGram, bigrams(row.title));
    if (titleSim >= 0.4) {
      score = Math.max(score, Math.round(titleSim * 70));
      reasons.push(`标题相似度 ${(titleSim * 100).toFixed(0)}%`);
    }
    const contentSim = jaccard(contentGram, bigrams(row.content));
    if (contentSim >= 0.3) {
      score = Math.max(score, Math.round(contentSim * 90));
      reasons.push(`正文相似度 ${(contentSim * 100).toFixed(0)}%`);
    }
    if (reasons.length > 0) {
      out.push({ id: row.id, title: row.title, score, reasons, updatedAt: row.updatedAt });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}

/** 合并：把 source 正文并入 target（去重），归档 source 并记录 mergedIntoId，便于回溯 */
export async function mergeMemories(userId: string, sourceId: string, targetId: string) {
  if (sourceId === targetId) throw new Error("不能把记忆合并到自身");
  const [source, target] = await Promise.all([
    prisma.memory.findFirst({ where: { id: sourceId, userId } }),
    prisma.memory.findFirst({ where: { id: targetId, userId } }),
  ]);
  if (!source || !target) return null;

  const already = target.content.includes(source.content.trim());
  const mergedContent = already
    ? target.content
    : `${target.content.trim()}\n\n— 合并自「${source.title}」—\n${source.content.trim()}`.slice(0, 5000);
  const importance = Math.max(source.importance, target.importance);

  const [updatedTarget, archivedSource] = await prisma.$transaction([
    prisma.memory.update({
      where: { id: target.id },
      data: { content: mergedContent, importance, lastVerifiedAt: new Date(), confidence: Math.max(target.confidence, 70) },
    }),
    prisma.memory.update({
      where: { id: source.id },
      data: {
        status: "archived",
        archivedAt: new Date(),
        archiveReason: `已合并到 ${target.id}`,
        mergedIntoId: target.id,
      },
    }),
  ]);

  return { target: updatedTarget, source: archivedSource, deduped: already };
}

/** 过期归档：超过 days 天未核验（从未核验则按 updatedAt）且使用次数低于 minUsage 的记忆转 archived */
export async function expireStaleMemories(userId: string, days = 180, minUsage = 1) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const candidates = await prisma.memory.findMany({
    where: {
      userId,
      status: "active",
      usageCount: { lt: minUsage },
      OR: [{ lastVerifiedAt: { lt: cutoff } }, { lastVerifiedAt: null, updatedAt: { lt: cutoff } }],
    },
    select: { id: true },
    take: 500,
  });
  if (candidates.length === 0) return { archived: 0, cutoff, ids: [] as string[] };

  const now = new Date();
  await prisma.memory.updateMany({
    where: { id: { in: candidates.map((row) => row.id) } },
    data: { status: "archived", archivedAt: now, archiveReason: `超过 ${days} 天未核验且使用次数 < ${minUsage}` },
  });
  return { archived: candidates.length, cutoff, ids: candidates.map((row) => row.id) };
}
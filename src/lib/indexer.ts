import { prisma } from "./db";
import { chunkMarkdown } from "./chunker";
import { embedTexts, resolveEmbedding, type EmbeddingProvider } from "./embedding";
import { packVector } from "./vector-store";

/**
 * 3.0 · 索引流水线
 *
 * 当前形态：请求内同步执行（单实例、单文档级），边界清晰、可重放；
 * 大文档批量重建由调用方限制文档数，避免长事务。多实例需外部队列（已知限制）。
 */

const MAX_DOCS_PER_CALL = 20;
const MAX_CHUNKS_PER_DOC = 400;

/** 索引版本指纹：提供方类型 + 模型 + 维度；切换模型后旧向量会被判定为 stale */
export function embeddingVersion(provider: EmbeddingProvider | null) {
  if (!provider) return "";
  return provider.kind === "hash"
    ? `hash:${provider.model}:${provider.dim}`
    : `remote:${provider.model}`;
}

export type IndexSummary = {
  docs: number;
  chunks: number;
  embedded: number;
  model: string;
  failures: { knowledgeId: string; error: string }[];
};

export async function indexKnowledge(
  userId: string,
  knowledgeId: string,
  provider: EmbeddingProvider | null,
): Promise<{ chunks: number; embedded: number }> {
  const knowledge = await prisma.knowledge.findFirst({
    where: { id: knowledgeId, userId, deletedAt: null },
    select: { id: true, title: true, content: true, summary: true },
  });
  if (!knowledge) return { chunks: 0, embedded: 0 };

  const markdown = `# ${knowledge.title}\n\n${knowledge.content || knowledge.summary || ""}`;
  const chunks = chunkMarkdown(markdown).slice(0, MAX_CHUNKS_PER_DOC);

  await prisma.knowledgeChunk.deleteMany({ where: { knowledgeId } });
  if (chunks.length === 0) return { chunks: 0, embedded: 0 };

  await prisma.knowledgeChunk.createMany({
    data: chunks.map((chunk) => ({
      userId,
      knowledgeId,
      idx: chunk.idx,
      heading: chunk.heading,
      text: chunk.text,
      chars: chunk.chars,
    })),
  });

  let embedded = 0;
  if (provider) {
    const stored = await prisma.knowledgeChunk.findMany({
      where: { knowledgeId },
      select: { id: true, idx: true, text: true },
      orderBy: { idx: "asc" },
    });
    const vectors = await embedTexts(provider, stored.map((item) => item.text));
    const rows = stored.map((item, i) => ({
      chunkId: item.id,
      model: provider.model,
      dim: vectors[i].length,
      vector: packVector(vectors[i]),
      indexVersion: embeddingVersion(provider),
    }));
    await prisma.chunkEmbedding.createMany({ data: rows });
    embedded = rows.length;
  }

  return { chunks: chunks.length, embedded };
}

export type IndexRunOptions = {
  knowledgeId?: string;
  limit?: number;
  /** 幂等重放：该文档已有分块且向量模型/版本与当前提供方一致时跳过 */
  skipFresh?: boolean;
  /** 逐篇进度回调（队列把它写进 IndexingTask.done，前端能看到真实推进） */
  onProgress?: (progress: { done: number; total: number; knowledgeId: string }) => void | Promise<void>;
  /** 游标续跑：只处理 (updatedAt, id) 排在该游标之后的知识，用于断点续跑 */
  after?: { updatedAt: Date; id: string } | null;
  /** 是否写 IndexingTask 行；队列自己维护任务行时传 false，避免一次重建刷出多行 */
  recordTask?: boolean;
};

export type IndexRunResult = IndexSummary & {
  total: number;
  skipped: number;
  /** 非空表示还有未处理的文档，调用方带着它继续翻页 */
  nextCursor: { updatedAt: Date; id: string } | null;
};

export async function rebuildIndex(userId: string, options: IndexRunOptions = {}): Promise<IndexRunResult> {
  const provider = await resolveEmbedding(userId);
  const limit = Math.min(options.limit ?? MAX_DOCS_PER_CALL, MAX_DOCS_PER_CALL);
  const version = embeddingVersion(provider);

  const total = options.knowledgeId
    ? await prisma.knowledge.count({ where: { id: options.knowledgeId, userId, deletedAt: null } })
    : await prisma.knowledge.count({ where: { userId, deletedAt: null, isArchived: false } });

  const docs = await prisma.knowledge.findMany({
    where: options.knowledgeId
      ? { id: options.knowledgeId, userId, deletedAt: null }
      : {
          userId,
          deletedAt: null,
          isArchived: false,
          ...(options.after
            ? {
                OR: [
                  { updatedAt: { lt: options.after.updatedAt } },
                  { updatedAt: options.after.updatedAt, id: { gt: options.after.id } },
                ],
              }
            : {}),
        },
    select: { id: true, updatedAt: true },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: limit,
  });

  const summary: IndexSummary = {
    docs: 0,
    chunks: 0,
    embedded: 0,
    model: provider?.model ?? "",
    failures: [],
  };
  let skipped = 0;

  for (const doc of docs) {
    try {
      if (options.skipFresh) {
        const [chunks, fresh] = await Promise.all([
          prisma.knowledgeChunk.count({ where: { knowledgeId: doc.id } }),
          provider
            ? prisma.chunkEmbedding.count({
                where: { model: provider.model, indexVersion: version, chunk: { knowledgeId: doc.id, userId } },
              })
            : Promise.resolve(0),
        ]);
        if (chunks > 0 && (!provider || fresh === chunks)) {
          skipped += 1;
          if (options.onProgress) {
            await options.onProgress({ done: summary.docs + skipped, total, knowledgeId: doc.id });
          }
          continue;
        }
      }
      const result = await indexKnowledge(userId, doc.id, provider);
      summary.docs += 1;
      summary.chunks += result.chunks;
      summary.embedded += result.embedded;
    } catch (error) {
      summary.failures.push({ knowledgeId: doc.id, error: (error as Error).message });
    }
    if (options.onProgress) {
      await options.onProgress({ done: summary.docs + skipped, total, knowledgeId: doc.id });
    }
  }

  if (options.recordTask !== false) {
    await prisma.indexingTask.create({
      data: {
        userId,
        knowledgeId: options.knowledgeId ?? null,
        action: options.knowledgeId ? "index" : "rebuild",
        status: summary.failures.length > 0 && summary.docs === 0 ? "failed" : "done",
        total,
        done: summary.docs,
        embedded: summary.embedded,
        model: summary.model,
        error: summary.failures.map((item) => `${item.knowledgeId}: ${item.error}`).join("; ").slice(0, 500),
      },
    });
  }

  const last = docs[docs.length - 1];
  const nextCursor =
    !options.knowledgeId && docs.length === limit && last ? { updatedAt: last.updatedAt, id: last.id } : null;

  return { ...summary, total, skipped, nextCursor };
}

/** 首次检索时若尚无任何分块，做一次有界增量索引，避免"永远检索不到" */
export async function ensureIndexed(userId: string): Promise<void> {
  const chunkCount = await prisma.knowledgeChunk.count({ where: { userId } });
  if (chunkCount > 0) return;
  const knowledgeCount = await prisma.knowledge.count({
    where: { userId, deletedAt: null, isArchived: false },
  });
  if (knowledgeCount === 0) return;
  await rebuildIndex(userId, { limit: 10 });
}

export async function indexStatus(userId: string) {
  const [knowledgeCount, chunkCount, embeddedCount, totals, versions, lastTask, firstEmbedding] = await Promise.all([
    prisma.knowledge.count({ where: { userId, deletedAt: null, isArchived: false } }),
    prisma.knowledgeChunk.count({ where: { userId } }),
    prisma.chunkEmbedding.count({ where: { chunk: { userId } } }),
    prisma.chunkEmbedding.groupBy({ by: ["model"], where: { chunk: { userId } }, _count: true }),
    // stale 只统计仍参与检索的知识（未删除、未归档），否则归档数据的旧向量会永远报 stale
    prisma.chunkEmbedding.groupBy({
      by: ["indexVersion"],
      where: { chunk: { userId, knowledge: { deletedAt: null, isArchived: false } } },
      _count: true,
    }),
    prisma.indexingTask.findFirst({ where: { userId }, orderBy: { createdAt: "desc" } }),
    prisma.chunkEmbedding.findFirst({ where: { chunk: { userId } }, select: { dim: true } }),
  ]);

  const provider = await resolveEmbedding(userId);
  const currentVersion = embeddingVersion(provider);
  const versionRows = versions.map((item) => ({
    version: item.indexVersion || "(旧数据未标记)",
    count: item._count,
  }));
  const staleCount = provider
    ? versions.filter((item) => item.indexVersion !== currentVersion).reduce((sum, item) => sum + item._count, 0)
    : 0;
  return {
    knowledgeCount,
    chunkCount,
    embeddedCount,
    model: provider?.model ?? "",
    providerKind: provider?.kind ?? "none",
    dim: provider && "dim" in provider ? provider.dim : (firstEmbedding?.dim ?? 0),
    indexVersion: currentVersion,
    versions: versionRows,
    // 只有「当前有可用提供方且存在版本不一致向量」才算 stale；无提供方时不伪装成需要重建
    stale: Boolean(provider) && staleCount > 0,
    staleCount,
    models: totals.map((item) => ({ model: item.model, count: item._count })),
    lastTask,
  };
}

export function clearIndex(userId: string) {
  return prisma.knowledgeChunk.deleteMany({ where: { userId } });
}
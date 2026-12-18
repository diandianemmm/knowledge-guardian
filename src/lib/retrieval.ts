import { prisma } from "./db";
import { stripMarkdown } from "./utils";
import { resolveEmbedding, embedTexts, embeddingLabel } from "./embedding";
import { cosine, rrf, unpackVector } from "./vector-store";
import { ensureIndexed } from "./indexer";
import { config } from "./core/config";

/**
 * 3.0 · 混合检索
 *
 * 两路召回：
 *  - 关键词路：分块文本 + 标题的命中次数（替代原先"全文 contains + take 60"的截断）；
 *  - 向量路：问题 Embedding 与分块向量余弦（需要配置 Embedding；未配置则只有关键词路）。
 * 融合：RRF（k=60）。mode 如实返回，UI/接口不得把 keyword 说成向量检索。
 */

export type RetrievalMode = "hybrid" | "vector" | "keyword";

export type RetrievedItem = {
  sourceType: "knowledge";
  id: string;
  knowledgeId: string;
  title: string;
  heading: string;
  snippet: string;
  score: number;
  keywordRank: number | null;
  vectorRank: number | null;
  vectorScore: number;
};

export type RetrievalResult = {
  items: RetrievedItem[];
  mode: RetrievalMode;
  terms: string[];
  model: string;
  providerLabel: string;
  chunks: number;
  embedded: number;
};

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "have", "has",
  "什么是", "怎么", "如何", "为什么", "以及", "我们", "你们", "他们", "可以", "需要", "一个",
  "这个", "那个", "哪些", "什么", "是否", "如果", "但是", "而且", "所以", "因为", "关于",
  "in", "on", "of", "to", "is", "it", "a", "an", "my", "your", "his", "her", "its", "for",
]);

export function extractTerms(question: string): string[] {
  const cleaned = question.replace(/[，。？！、；：.,?!;:()（）【】\[\]"'“”‘’]/g, " ");
  const terms = new Set<string>();
  for (const raw of cleaned.split(/\s+/)) {
    const lower = raw.toLowerCase().trim();
    if (lower.length >= 2 && !STOPWORDS.has(lower)) terms.add(lower);
    if (lower.length >= 4) {
      for (let i = 0; i + 2 <= lower.length; i += 2) terms.add(lower.slice(i, i + 2));
    }
    // 中文长串按 2 字切（与历史行为一致，保留召回宽度）
    if (/^[\u4e00-\u9fff]{2,}$/.test(raw)) {
      for (let i = 0; i + 2 <= raw.length; i += 2) terms.add(raw.slice(i, i + 2));
    }
  }
  return Array.from(terms).slice(0, 12);
}

function snippetAround(text: string, term: string, span = 260): string {
  const lower = text.toLowerCase();
  const position = term ? lower.indexOf(term) : -1;
  const start = Math.max(0, (position >= 0 ? position : 0) - 60);
  return text.slice(start, start + span).trim();
}

export async function hybridKnowledge(
  userId: string,
  question: string,
  limit = 8,
): Promise<RetrievalResult> {
  const terms = extractTerms(question);
  const provider = await resolveEmbedding(userId);
  const empty: RetrievalResult = {
    items: [],
    mode: "keyword",
    terms,
    model: "",
    providerLabel: embeddingLabel(provider),
    chunks: 0,
    embedded: 0,
  };
  if (terms.length === 0) return empty;

  await ensureIndexed(userId);

  const chunks = await prisma.knowledgeChunk.findMany({
    where: {
      userId,
      knowledge: { deletedAt: null, isArchived: false },
    },
    select: {
      id: true,
      knowledgeId: true,
      idx: true,
      heading: true,
      text: true,
      knowledge: { select: { title: true, isFavorite: true } },
    },
    take: 4000,
  });

  if (chunks.length === 0) return { ...empty, providerLabel: embeddingLabel(provider) };

  // --- 关键词路
  const keywordScores = new Map<string, number>();
  for (const chunk of chunks) {
    const haystack = `${chunk.knowledge.title} ${chunk.heading} ${chunk.text}`.toLowerCase();
    let score = 0;
    for (const term of terms) {
      const hits = haystack.split(term).length - 1;
      if (hits > 0) score += Math.min(hits, 6);
    }
    if (chunk.knowledge.isFavorite) score += 1;
    if (score > 0) keywordScores.set(chunk.id, score);
  }
  const keywordRanked = [...keywordScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 300);
  const keywordRank = new Map(keywordRanked.map(([id], index) => [id, index + 1]));

  // --- 向量路
  const vectorScores = new Map<string, number>();
  let embedded = 0;
  let mode: RetrievalMode = "keyword";
  if (provider) {
    const candidates = await prisma.chunkEmbedding.findMany({
      where: { model: provider.model, chunk: { userId, knowledge: { deletedAt: null, isArchived: false } } },
      select: { chunkId: true, dim: true, vector: true },
    });
    embedded = candidates.length;
    if (candidates.length > 0) {
      const [queryVector] = await embedTexts(provider, [question]);
      for (const row of candidates) {
        const value = cosine(queryVector, unpackVector(row.vector, row.dim));
        if (value > config.searchVectorMinScore) vectorScores.set(row.chunkId, value);
      }
      const vectorRanked = [...vectorScores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 300);
      const vectorRank = new Map(vectorRanked.map(([id], index) => [id, index + 1]));

      const fused = new Map<string, number>();
      for (const [id] of keywordRank) fused.set(id, rrf(keywordRank.get(id) || 1));
      for (const [id] of vectorRank) {
        fused.set(id, (fused.get(id) || 0) + rrf(vectorRank.get(id) || 1));
      }
      mode = keywordRank.size > 0 && vectorRank.size > 0 ? "hybrid" : vectorRank.size > 0 ? "vector" : "keyword";

      const byId = new Map(chunks.map((chunk) => [chunk.id, chunk]));
      const ordered = [...fused.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit * 3)
        .map(([id, fusedScore]) => ({ chunk: byId.get(id), fusedScore }))
        .filter((entry): entry is { chunk: (typeof chunks)[number]; fusedScore: number } => Boolean(entry.chunk))
        .map(({ chunk, fusedScore }) => {
          const plain = stripMarkdown(chunk.text);
          const firstTerm = terms.find((term) => plain.toLowerCase().includes(term)) || "";
          return {
            sourceType: "knowledge" as const,
            id: `${chunk.knowledgeId}#${chunk.idx}`,
            knowledgeId: chunk.knowledgeId,
            title: chunk.knowledge.title,
            heading: chunk.heading,
            snippet: snippetAround(plain, firstTerm),
            score: Math.round(Math.min(20, fusedScore * 600) * 10) / 10,
            keywordRank: keywordRank.get(chunk.id) ?? null,
            vectorRank: vectorRank.get(chunk.id) ?? null,
            vectorScore: Math.round((vectorScores.get(chunk.id) || 0) * 1000) / 1000,
          };
        });

      return {
        items: dedupeByKnowledge(ordered, limit),
        mode,
        terms,
        model: provider.model,
        providerLabel: embeddingLabel(provider),
        chunks: chunks.length,
        embedded,
      };
    }
  }

  // --- 只有关键词路
  const byId = new Map(chunks.map((chunk) => [chunk.id, chunk]));
  const items = keywordRanked.slice(0, limit * 3).map(([id, score]) => {
    const chunk = byId.get(id)!;
    const plain = stripMarkdown(chunk.text);
    const firstTerm = terms.find((term) => plain.toLowerCase().includes(term)) || "";
    return {
      sourceType: "knowledge" as const,
      id: `${chunk.knowledgeId}#${chunk.idx}`,
      knowledgeId: chunk.knowledgeId,
      title: chunk.knowledge.title,
      heading: chunk.heading,
      snippet: snippetAround(plain, firstTerm),
      score: Math.min(20, score),
      keywordRank: keywordRank.get(chunk.id) ?? null,
      vectorRank: null,
      vectorScore: 0,
    };
  });

  return {
    items: dedupeByKnowledge(items, limit),
    mode: "keyword",
    terms,
    model: provider?.model ?? "",
    providerLabel: embeddingLabel(provider),
    chunks: chunks.length,
    embedded,
  };
}

/** 同一篇知识只保留得分最高的 1 个片段，保证引用多样性 */
function dedupeByKnowledge(items: RetrievedItem[], limit: number): RetrievedItem[] {
  const seen = new Set<string>();
  const out: RetrievedItem[] = [];
  for (const item of items) {
    if (seen.has(item.knowledgeId)) continue;
    seen.add(item.knowledgeId);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}
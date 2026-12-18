import { prisma } from "./db";
import { stripMarkdown, truncate } from "./utils";
import { resolveEmbedding, embedTexts, embeddingLabel } from "./embedding";
import { cosine, rrf, unpackVector } from "./vector-store";
import { config } from "./core/config";
import { buildPostgresKeywordPlan, providerFromUrl } from "./search-sql";

/**
 * 3.0 · P5 搜索服务
 *
 * 两路召回 + RRF 融合：
 *  - 关键词路：SQLite FTS5（trigram，支持中文子串）的 bm25 排名；查询不足 3 字或 FTS 不可用时
 *    如实降级为 LIKE（mode=like-fallback），不把 LIKE 结果说成全文检索；
 *  - 向量路：知识分块向量与查询向量的余弦（按知识取最高分块）；无 Embedding 提供方时跳过。
 * 搜索历史写入 `SearchQuery`（真实记录，可在建议接口读取），不做假热度。
 */

export type SearchMode = "hybrid" | "keyword" | "vector" | "like-fallback";

export type SearchFilters = {
  type?: string;
  categoryId?: string;
  tagId?: string;
  favorite?: boolean;
  /** 时间筛选：最近 N 天（7/30/90），缺省不限 */
  rangeDays?: number;
};

export type KnowledgeHit = {
  id: string;
  title: string;
  type: string;
  snippet: string;
  updatedAt: string;
  keywordRank: number | null;
  vectorScore: number;
  sources: ("keyword" | "vector")[];
  score: number;
};

export type KnowledgeSearchResult = {
  items: KnowledgeHit[];
  mode: SearchMode;
  terms: string[];
  counts: { keyword: number; vector: number };
  providerLabel: string;
  fts: boolean;
  vectorMinScore: number;
  rerank: string;
  /** 分页：本次偏移与是否还有更多（按融合后候选池判断，不伪造总数） */
  offset: number;
  hasMore: boolean;
  /** 融合前候选池大小（关键词 + 向量按知识去重后） */
  poolSize: number;
  /** 向量候选达到 4000 条上限时置 true：结果可能不完整（未接入 ANN，如实暴露） */
  vectorTruncated: boolean;
};

const PUNCTUATION = /[，。？！、；：.,?!;:()（）【】\[\]"'“”‘’·—]/g;
const MAX_TERMS = 6;

/** 供高亮使用：保留长度 ≥2 的词，最长 6 个 */
export function highlightTerms(query: string): string[] {
  const cleaned = query.replace(PUNCTUATION, " ").trim();
  const parts = cleaned.split(/\s+/).filter((term) => term.length >= 2);
  return Array.from(new Set(parts)).slice(0, MAX_TERMS);
}

/** FTS5 查询词：trigram 至少要 3 个字符，因此只保留 ≥3 字词 */
function ftsTerms(query: string): string[] {
  return highlightTerms(query).filter((term) => term.length >= 3);
}

function escapeFtsTerm(term: string): string {
  return `"${term.replace(/"/g, '""')}"`;
}

let ftsAvailable: boolean | null = null;

/** 探测 KnowledgeFts 是否存在（迁移创建；不存在的库如实降级为 LIKE） */
export async function hasFts(): Promise<boolean> {
  if (ftsAvailable !== null) return ftsAvailable;
  try {
    const rows = await prisma.$queryRawUnsafe<{ name: string }[]>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'KnowledgeFts' LIMIT 1`,
    );
    ftsAvailable = rows.length > 0;
  } catch {
    ftsAvailable = false;
  }
  return ftsAvailable;
}

function filterSql(filters: SearchFilters, params: unknown[]): string {
  let sql = "";
  if (filters.type) {
    sql += ` AND k.type = ?`;
    params.push(filters.type);
  }
  if (filters.categoryId) {
    sql += ` AND k.categoryId = ?`;
    params.push(filters.categoryId);
  }
  if (filters.tagId) {
    sql += ` AND EXISTS (SELECT 1 FROM "KnowledgeTag" kt WHERE kt."knowledgeId" = k.id AND kt."tagId" = ?)`;
    params.push(filters.tagId);
  }
  if (filters.favorite) {
    sql += ` AND k.isFavorite = 1`;
  }
  if (filters.rangeDays) {
    // Prisma 在 SQLite 下把 DateTime 存为毫秒整数，直接用数值比较
    sql += ` AND k.updatedAt >= ?`;
    params.push(Date.now() - filters.rangeDays * 86_400_000);
  }
  return sql;
}

function snippetFor(text: string, terms: string[], span = 110): string {
  const plain = stripMarkdown(text || "");
  const lower = plain.toLowerCase();
  const hit = terms.map((term) => lower.indexOf(term.toLowerCase())).find((index) => index >= 0);
  const start = Math.max(0, (hit ?? 0) - 30);
  return truncate(plain.slice(start, start + span).trim(), span);
}

async function keywordSearch(
  userId: string,
  query: string,
  filters: SearchFilters,
  limit: number,
): Promise<{ rows: { id: string; title: string; snippet: string }[]; mode: SearchMode }> {
  // PostgreSQL 没有 FTS5/MATCH/bm25，也没有 sqlite_master：走方言层的 ILIKE 加权排序
  if (providerFromUrl(process.env.DATABASE_URL) === "postgresql") {
    const pgTerms = highlightTerms(query);
    if (pgTerms.length === 0) return { rows: [], mode: "like-fallback" };
    const plan = buildPostgresKeywordPlan({ userId, terms: pgTerms, filters, limit });
    const rows = await prisma.$queryRawUnsafe<
      { id: string; title: string; summary: string; content: string }[]
    >(plan.sql, ...plan.params);
    return {
      rows: rows.map((row) => ({
        id: row.id,
        title: row.title,
        snippet: snippetFor(row.summary || row.content, pgTerms),
      })),
      mode: "keyword",
    };
  }

  const terms = ftsTerms(query);
  const useFts = terms.length > 0 && (await hasFts());
  if (useFts) {
    try {
      const params: unknown[] = [terms.map(escapeFtsTerm).join(" AND "), userId];
      const filter = filterSql(filters, params);
      params.push(limit);
      const rows = await prisma.$queryRawUnsafe<
        { id: string; title: string; summary: string; content: string }[]
      >(
        `SELECT k.id AS id, k.title AS title, k.summary AS summary, k.content AS content
         FROM "KnowledgeFts" f
         JOIN "Knowledge" k ON k.rowid = f.rowid
         WHERE "KnowledgeFts" MATCH ? AND k.userId = ? AND k.deletedAt IS NULL AND k.isArchived = 0${filter}
         ORDER BY bm25("KnowledgeFts", 4.0, 2.0, 1.0)
         LIMIT ?`,
        ...params,
      );
      return {
        rows: rows.map((row) => ({
          id: row.id,
          title: row.title,
          snippet: snippetFor(row.summary || row.content, highlightTerms(query)),
        })),
        mode: "keyword",
      };
    } catch {
      // FTS 语法/虚拟表异常时继续走 LIKE 降级，不把失败当成"无结果"
      ftsAvailable = false;
    }
  }

  const termsLike = highlightTerms(query);
  if (termsLike.length === 0) return { rows: [], mode: "like-fallback" };
  // LIKE 兜底超时保护：超过 1.5s 视为降级失败，返回空结果并如实标注，不无限等待
  const LIKE_TIMEOUT_MS = 1500;
  let timedOut = false;
  const rows = await Promise.race([
    prisma.knowledge.findMany({
      where: {
        userId,
        deletedAt: null,
        isArchived: false,
        AND: termsLike.map((term) => ({
          OR: [
            { title: { contains: term } },
            { summary: { contains: term } },
            { content: { contains: term } },
          ],
        })),
        ...(filters.type ? { type: filters.type } : {}),
        ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
        ...(filters.favorite ? { isFavorite: true } : {}),
        ...(filters.tagId ? { tags: { some: { tagId: filters.tagId } } } : {}),
        ...(filters.rangeDays
          ? { updatedAt: { gte: new Date(Date.now() - filters.rangeDays * 86_400_000) } }
          : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: limit,
      select: { id: true, title: true, summary: true, content: true },
    }),
    new Promise<never[]>((resolve) =>
      setTimeout(() => {
        timedOut = true;
        resolve([]);
      }, LIKE_TIMEOUT_MS),
    ),
  ]);
  return {
    rows: rows.map((row) => ({
      id: row.id,
      title: row.title,
      snippet: snippetFor(row.summary || row.content, termsLike),
    })),
    mode: "like-fallback",
    ...(timedOut ? { degraded: true } : {}),
  };
}

/**
 * ANN 预留接口：当前向量检索为暴力余弦（vectorSearch，take 4000）。
 * 未来接入 HNSW/IVF 等近似最近邻索引时，实现此适配器并替换 vectorSearch 的候选检索部分；
 * 目前为 null，表示未接入 ANN，不做任何伪装。
 */
export type AnnSearchAdapter = (
  userId: string,
  queryVector: number[],
  limit: number,
) => Promise<{ id: string; score: number }[]>;
export const annSearchAdapter: AnnSearchAdapter | null = null;

const VECTOR_CANDIDATE_CAP = 4000;

async function vectorSearch(
  userId: string,
  query: string,
  limit: number,
): Promise<{ scores: Map<string, number>; providerLabel: string; truncated: boolean }> {
  const provider = await resolveEmbedding(userId);
  const label = embeddingLabel(provider);
  const empty = { scores: new Map<string, number>(), providerLabel: label, truncated: false };
  if (!provider) return empty;

  const candidates = await prisma.chunkEmbedding.findMany({
    where: {
      model: provider.model,
      chunk: { userId, knowledge: { deletedAt: null, isArchived: false } },
    },
    select: { chunkId: true, dim: true, vector: true, chunk: { select: { knowledgeId: true } } },
    take: VECTOR_CANDIDATE_CAP,
  });
  if (candidates.length === 0) return empty;

  const [queryVector] = await embedTexts(provider, [query]);
  const byKnowledge = new Map<string, number>();
  for (const row of candidates) {
    const value = cosine(queryVector, unpackVector(row.vector, row.dim));
    if (value <= config.searchVectorMinScore) continue;
    const current = byKnowledge.get(row.chunk.knowledgeId) ?? 0;
    if (value > current) byKnowledge.set(row.chunk.knowledgeId, value);
  }
  const ranked = [...byKnowledge.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
  // 候选达到上限说明暴力余弦没有覆盖全部向量（未接入 ANN），如实标记，不假装结果完整
  return { scores: new Map(ranked), providerLabel: label, truncated: candidates.length >= VECTOR_CANDIDATE_CAP };
}

export async function searchKnowledge(input: {
  userId: string;
  query: string;
  mode?: "auto" | "keyword" | "vector";
  filters?: SearchFilters;
  limit?: number;
  /** 分页偏移；上限 300，超过按 300 处理（候选池本身有界，不伪装无限翻页） */
  offset?: number;
}): Promise<KnowledgeSearchResult> {
  const query = input.query.trim().slice(0, 120);
  const limit = Math.min(30, Math.max(1, input.limit ?? 12));
  const offset = Math.min(300, Math.max(0, Math.floor(input.offset ?? 0)));
  // 两路各取 (offset + limit) 的 3 倍作为融合池：池大小才决定能否翻页
  const poolLimit = Math.min(120, (offset + limit) * 3);
  const filters = input.filters ?? {};
  const mode = input.mode ?? "auto";
  const terms = highlightTerms(query);

  const empty: KnowledgeSearchResult = {
    items: [],
    mode: "keyword",
    terms,
    counts: { keyword: 0, vector: 0 },
    providerLabel: "",
    fts: false,
    vectorMinScore: config.searchVectorMinScore,
    rerank: config.rerankProvider || "off",
    offset,
    hasMore: false,
    poolSize: 0,
    vectorTruncated: false,
  };
  if (!query) return empty;

  const [keyword, vector] = await Promise.all([
    mode === "vector" ? Promise.resolve({ rows: [], mode: "keyword" as SearchMode }) : keywordSearch(input.userId, query, filters, poolLimit),
    mode === "keyword" || query.length < 3
      ? Promise.resolve({ scores: new Map<string, number>(), providerLabel: "", truncated: false })
      : vectorSearch(input.userId, query, poolLimit),
  ]);

  // 过滤条件对两路都生效：向量候选先按 type/category/tag/favorite 复核
  let vectorScores = vector.scores;
  if (Object.keys(filters).length > 0 && vectorScores.size > 0) {
    const allowed = await prisma.knowledge.findMany({
      where: {
        userId: input.userId,
        deletedAt: null,
        isArchived: false,
        id: { in: [...vectorScores.keys()] },
        ...(filters.type ? { type: filters.type } : {}),
        ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
        ...(filters.favorite ? { isFavorite: true } : {}),
        ...(filters.tagId ? { tags: { some: { tagId: filters.tagId } } } : {}),
        // 时间筛选此前只进了关键词 SQL，向量复核漏掉会导致「最近 7 天」仍返回旧文档
        ...(filters.rangeDays
          ? { updatedAt: { gte: new Date(Date.now() - filters.rangeDays * 86_400_000) } }
          : {}),
      },
      select: { id: true },
    });
    const allowedIds = new Set(allowed.map((row) => row.id));
    vectorScores = new Map([...vectorScores.entries()].filter(([id]) => allowedIds.has(id)));
  }

  const keywordRank = new Map(keyword.rows.map((row, index) => [row.id, index + 1]));
  const vectorRank = new Map([...vectorScores.entries()].map(([id], index) => [id, index + 1]));

  const fused = new Map<string, number>();
  for (const [id] of keywordRank) fused.set(id, rrf(keywordRank.get(id) ?? 1));
  for (const [id] of vectorRank) {
    fused.set(id, (fused.get(id) ?? 0) + rrf(vectorRank.get(id) ?? 1));
  }

  const keywordRows = new Map(keyword.rows.map((row) => [row.id, row]));
  const rankedAll = [...fused.entries()].sort((a, b) => b[1] - a[1]);
  const ids = rankedAll.slice(offset, offset + limit).map(([id]) => id);
  const hasMore = rankedAll.length > offset + limit;
  const details = ids.length
    ? await prisma.knowledge.findMany({
        where: { id: { in: ids }, userId: input.userId },
        select: { id: true, title: true, type: true, summary: true, content: true, updatedAt: true },
      })
    : [];
  const detailMap = new Map(details.map((row) => [row.id, row]));

  const items: KnowledgeHit[] = ids
    .map((id) => {
      const detail = detailMap.get(id);
      if (!detail) return null;
      const keywordRow = keywordRows.get(id);
      const sources: ("keyword" | "vector")[] = [];
      if (keywordRank.has(id)) sources.push("keyword");
      if (vectorRank.has(id)) sources.push("vector");
      const score = (fused.get(id) ?? 0) * 600;
      return {
        id,
        title: detail.title,
        type: detail.type,
        snippet: keywordRow?.snippet || snippetFor(detail.summary || detail.content, terms),
        updatedAt: detail.updatedAt.toISOString(),
        keywordRank: keywordRank.get(id) ?? null,
        vectorScore: Math.round((vector.scores.get(id) ?? 0) * 1000) / 1000,
        sources,
        score: Math.round(Math.min(20, score) * 10) / 10,
      };
    })
    .filter((item): item is KnowledgeHit => Boolean(item));

  const modeOut: SearchMode =
    keywordRank.size > 0 && vectorRank.size > 0
      ? "hybrid"
      : vectorRank.size > 0
        ? "vector"
        : keyword.mode === "like-fallback"
          ? "like-fallback"
          : "keyword";

  return {
    items,
    mode: modeOut,
    terms,
    counts: { keyword: keywordRank.size, vector: vectorRank.size },
    providerLabel: vector.providerLabel,
    fts: keyword.mode === "keyword",
    // 如实暴露阈值与重排状态：未配置 RERANK_PROVIDER 时明确为 off
    vectorMinScore: config.searchVectorMinScore,
    rerank: config.rerankProvider || "off",
    offset,
    hasMore,
    poolSize: rankedAll.length,
    vectorTruncated: vector.truncated,
  };
}

/** 搜索历史：真实写入，供建议与审计可追溯 */
export async function recordSearch(input: {
  userId: string;
  query: string;
  mode: string;
  filters: SearchFilters;
  resultCount: number;
}) {
  const query = input.query.trim().slice(0, 120);
  if (!query) return;
  try {
    await prisma.searchQuery.create({
      data: {
        userId: input.userId,
        query,
        mode: input.mode,
        filters: JSON.stringify(input.filters),
        resultCount: input.resultCount,
      },
    });
  } catch {
    // 历史写入失败不阻断搜索
  }
}

export async function searchSuggestions(userId: string, prefix: string) {
  const trimmed = prefix.trim().slice(0, 60);
  const [recentRows, titles, tags] = await Promise.all([
    prisma.searchQuery.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: { query: true },
    }),
    trimmed
      ? prisma.knowledge.findMany({
          where: { userId, deletedAt: null, title: { contains: trimmed } },
          orderBy: { updatedAt: "desc" },
          take: 6,
          select: { id: true, title: true, type: true },
        })
      : prisma.knowledge.findMany({
          where: { userId, deletedAt: null },
          orderBy: { updatedAt: "desc" },
          take: 5,
          select: { id: true, title: true, type: true },
        }),
    trimmed
      ? prisma.tag.findMany({ where: { userId, name: { contains: trimmed } }, take: 4, select: { id: true, name: true } })
      : Promise.resolve([]),
  ]);

  const recent: string[] = [];
  for (const row of recentRows) {
    if (!recent.includes(row.query)) recent.push(row.query);
    if (recent.length >= 6) break;
  }

  return {
    recent,
    titles: titles.map((item) => ({ id: item.id, title: item.title, type: item.type })),
    tags,
  };
}
/**
 * 关键词检索 SQL 的方言层（3.2.1）
 *
 * 为什么单独抽出：SQLite 用 FTS5 虚表 + MATCH + bm25，PostgreSQL 没有这些（也跑不了
 * `sqlite_master`、`PRAGMA`、`rowid`）。把「按库生成 SQL」的规则收在这里，既能单测，
 * 也能在真实 PostgreSQL 引擎上跑同一条 SQL 验证（见 tests/pg/keyword-search.test.ts）。
 *
 * PG 侧策略：中文没有词边界，`to_tsvector('simple')` 切不开，因此用 ILIKE 子串匹配，
 * 并按「命中哪个字段」加权排序（标题 4 / 摘要 2 / 正文 1）。量大时应加 pg_trgm 索引。
 */
export type SqlProvider = "sqlite" | "postgresql";

export function providerFromUrl(url: string | undefined): SqlProvider {
  return (url ?? "").trim().toLowerCase().startsWith("postgres") ? "postgresql" : "sqlite";
}

export type KeywordFilters = {
  type?: string;
  categoryId?: string;
  tagId?: string;
  favorite?: boolean;
  rangeDays?: number;
};

export type KeywordPlan = { sql: string; params: unknown[] };

/** LIKE 里的通配符要转义：用户搜 `100%` 不能被当成任意字符 */
export function escapeLikeTerm(term: string): string {
  return term.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/**
 * 生成 PostgreSQL 关键词检索 SQL（参数从 $1 开始编号）。
 * 条件之间是 AND：多个词必须都能命中（任一字段命中即可）。
 */
export function buildPostgresKeywordPlan(input: {
  userId: string;
  terms: string[];
  filters?: KeywordFilters;
  limit: number;
  now?: number;
}): KeywordPlan {
  const filters = input.filters ?? {};
  const params: unknown[] = [input.userId];
  const conditions: string[] = [
    `k."userId" = $1`,
    `k."deletedAt" IS NULL`,
    `k."isArchived" = FALSE`,
  ];

  const termParams: number[] = [];
  for (const term of input.terms) {
    if (!term.trim()) continue;
    params.push(`%${escapeLikeTerm(term)}%`);
    const index = params.length;
    termParams.push(index);
    conditions.push(`(k."title" ILIKE $${index} OR k."summary" ILIKE $${index} OR k."content" ILIKE $${index})`);
  }
  if (termParams.length === 0) throw new Error("关键词为空，不应生成 SQL");

  if (filters.type) {
    params.push(filters.type);
    conditions.push(`k."type" = $${params.length}`);
  }
  if (filters.categoryId) {
    params.push(filters.categoryId);
    conditions.push(`k."categoryId" = $${params.length}`);
  }
  if (filters.tagId) {
    params.push(filters.tagId);
    conditions.push(
      `EXISTS (SELECT 1 FROM "KnowledgeTag" kt WHERE kt."knowledgeId" = k."id" AND kt."tagId" = $${params.length})`,
    );
  }
  if (filters.favorite) conditions.push(`k."isFavorite" = TRUE`);
  if (filters.rangeDays) {
    // PG 下 DateTime 是 timestamptz，直接传 Date 让驱动按时间比较（SQLite 那边存的是毫秒整数）
    params.push(new Date((input.now ?? Date.now()) - filters.rangeDays * 86_400_000));
    conditions.push(`k."updatedAt" >= $${params.length}`);
  }

  const scoreParts = termParams.map(
    (index) =>
      `(CASE WHEN k."title" ILIKE $${index} THEN 4 ELSE 0 END) + (CASE WHEN k."summary" ILIKE $${index} THEN 2 ELSE 0 END) + (CASE WHEN k."content" ILIKE $${index} THEN 1 ELSE 0 END)`,
  );

  params.push(input.limit);
  const sql = `SELECT k."id" AS id, k."title" AS title, k."summary" AS summary, k."content" AS content
FROM "Knowledge" k
WHERE ${conditions.join("\n  AND ")}
ORDER BY (${scoreParts.join(" + ")}) DESC, length(k."title") ASC
LIMIT $${params.length}`;

  return { sql, params };
}
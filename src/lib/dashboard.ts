/**
 * 驾驶舱统计层（3.1 P3）
 *
 * 所有数字来自当前账户的真实查询；不做任何补零、估算或示例数据。
 * - KPI：知识 / 链接 / 记忆 / 向量，含当前窗口与上一窗口环比、按日 sparkline
 * - 增长：按日累计知识总量（真实累加，窗口前的历史作为起点）
 * - AI 工作状态：模型清单、可用性、最近一次真实调用、索引 stale
 * - 最近访问：按最近更新时间排序的真实内容流
 * - 智能推荐：用最近一条知识的标题做真实检索（关键词 + 向量混合），带来源标注
 */
import { prisma } from "@/lib/db";
import { indexStatus } from "@/lib/indexer";
import { searchKnowledge } from "@/lib/search";

export const DASHBOARD_RANGES = [7, 30, 90] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export function normalizeRange(raw?: string | string[] | null): DashboardRange {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return (DASHBOARD_RANGES as readonly number[]).includes(parsed) ? (parsed as DashboardRange) : 30;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfLocalDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export type SeriesPoint = { label: string; date: string; count: number };
export type CumulativePoint = { label: string; date: string; total: number };

/** 按本地自然日分桶：末端为今天，共 days 个桶 */
function buildDailySeries(dates: Date[], days: number): SeriesPoint[] {
  const buckets: SeriesPoint[] = [];
  const today = startOfLocalDay(new Date());
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    buckets.push({ label: `${day.getMonth() + 1}/${day.getDate()}`, date: dayKey(day), count: 0 });
  }
  const index = new Map(buckets.map((bucket) => [bucket.date, bucket]));
  for (const date of dates) {
    const bucket = index.get(dayKey(date));
    if (bucket) bucket.count += 1;
  }
  return buckets;
}

/** 累计序列：base 为窗口开始前的历史总量，逐日累加窗口内新增 */
function buildCumulativeSeries(dates: Date[], days: number, base: number): CumulativePoint[] {
  const daily = buildDailySeries(dates, days);
  let running = base;
  return daily.map((point) => {
    running += point.count;
    return { label: point.label, date: point.date, total: running };
  });
}

export type KpiDelta = { current: number; previous: number; percent: number | null };

export type DashboardKpi = {
  key: string;
  label: string;
  value: number;
  unit: string;
  href: string;
  hint: string;
  delta: KpiDelta;
  series: number[];
};

export type RecentItem = {
  kind: "knowledge" | "memory" | "link";
  id: string;
  title: string;
  meta: string;
  href: string;
  time: string;
};

export type RecommendationItem = {
  id: string;
  title: string;
  type: string;
  snippet: string;
  score: number;
  sources: ("keyword" | "vector")[];
};

export type Recommendations = {
  seed: { id: string; title: string } | null;
  query: string;
  mode: string;
  terms: string[];
  counts: { keyword: number; vector: number };
  providerLabel: string;
  items: RecommendationItem[];
};

export type AiModelInfo = {
  id: string;
  name: string;
  modelId: string;
  status: string;
  lastCheckedAt: string | null;
  lastError: string;
  isDefault: boolean;
};

export type DashboardStats = {
  range: DashboardRange;
  generatedAt: string;
  kpis: DashboardKpi[];
  growth: { series: CumulativePoint[]; added: number; base: number; total: number; max: number };
  ai: {
    models: AiModelInfo[];
    connected: number;
    total: number;
    lastCall: { at: string; operation: string; modelName: string; latencyMs: number; success: boolean } | null;
    index: { chunkCount: number; embeddedCount: number; providerKind: string; model: string; stale: boolean; staleCount: number };
    pendingMemories: number;
  };
  status: { label: string; value: string; state: "ok" | "warn" | "err" | "idle"; hint: string }[];
  recent: RecentItem[];
  recentAudits: { id: string; action: string; summary: string; result: string; createdAt: string }[];
  recommendations: Recommendations;
};

function percentOf(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

const QUERY_CLEAN = /[`~!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?·，。；：、！？（）【】《》""'']/g;

/**
 * 推荐查询词：取标题里最长的有效片段（剔除纯数字与标点）。
 * FTS5 trigram 对整句匹配过严，整句常查不到同主题内容；取主题词后仍是真实检索，不引入外部词。
 */
function recommendationQuery(title: string) {
  const cleaned = title.replace(QUERY_CLEAN, " ").replace(/\s+/g, " ").trim();
  const tokens = cleaned.split(" ").filter((token) => token.length >= 2 && !/^\d+$/.test(token));
  const best = tokens.sort((a, b) => b.length - a.length)[0];
  return (best ?? cleaned).slice(0, 40);
}

/** 驾驶舱聚合缓存：30s TTL，写操作后由 invalidateDashboardCache 失效，避免每次首屏重算聚合 */
const DASHBOARD_TTL_MS = 30_000;
const dashboardCache = new Map<string, { at: number; stats: DashboardStats }>();

export function invalidateDashboardCache(userId?: string) {
  if (!userId) {
    dashboardCache.clear();
    return;
  }
  for (const key of Array.from(dashboardCache.keys())) {
    if (key.startsWith(`${userId}:`)) dashboardCache.delete(key);
  }
}

export async function getDashboardStats(userId: string, range: DashboardRange): Promise<DashboardStats> {
  const key = `${userId}:${range}`;
  const hit = dashboardCache.get(key);
  if (hit && Date.now() - hit.at < DASHBOARD_TTL_MS) return hit.stats;
  const stats = await computeDashboardStats(userId, range);
  dashboardCache.set(key, { at: Date.now(), stats });
  return stats;
}

async function computeDashboardStats(userId: string, range: DashboardRange): Promise<DashboardStats> {
  const now = new Date();
  const start = new Date(now.getTime() - range * DAY_MS);
  const prevStart = new Date(now.getTime() - 2 * range * DAY_MS);

  const dbStart = Date.now();
  const healthPing = await prisma.user.count({ where: { id: userId } });
  const dbLatency = Date.now() - dbStart;

  const [
    knowledgeTotal,
    knowledgeBefore,
    knowledgeCurrent,
    knowledgePrevious,
    knowledgeInRange,
    linkTotal,
    linkCurrent,
    linkPrevious,
    linkInRange,
    memoryTotal,
    memoryCurrent,
    memoryPrevious,
    memoryInRange,
    pendingMemories,
    vectorTotal,
    vectorCurrent,
    vectorPrevious,
    vectorInRange,
    recentKnowledge,
    recentMemories,
    recentLinks,
    recentAudits,
    models,
    connectedCount,
    lastUsage,
    categories,
    tags,
    files,
    fileSize,
    sessions,
    seeds,
  ] = await Promise.all([
    prisma.knowledge.count({ where: { userId, deletedAt: null } }),
    prisma.knowledge.count({ where: { userId, deletedAt: null, createdAt: { lt: start } } }),
    prisma.knowledge.count({ where: { userId, deletedAt: null, createdAt: { gte: start, lte: now } } }),
    prisma.knowledge.count({ where: { userId, deletedAt: null, createdAt: { gte: prevStart, lt: start } } }),
    prisma.knowledge.findMany({
      where: { userId, deletedAt: null, createdAt: { gte: start, lte: now } },
      select: { createdAt: true },
    }),
    prisma.link.count({ where: { userId, isArchived: false } }),
    prisma.link.count({ where: { userId, isArchived: false, createdAt: { gte: start, lte: now } } }),
    prisma.link.count({ where: { userId, isArchived: false, createdAt: { gte: prevStart, lt: start } } }),
    prisma.link.findMany({
      where: { userId, isArchived: false, createdAt: { gte: start, lte: now } },
      select: { createdAt: true },
    }),
    prisma.memory.count({ where: { userId, status: "active" } }),
    prisma.memory.count({ where: { userId, status: "active", createdAt: { gte: start, lte: now } } }),
    prisma.memory.count({ where: { userId, status: "active", createdAt: { gte: prevStart, lt: start } } }),
    prisma.memory.findMany({
      where: { userId, status: "active", createdAt: { gte: start, lte: now } },
      select: { createdAt: true },
    }),
    prisma.memory.count({ where: { userId, status: "pending" } }),
    prisma.chunkEmbedding.count({ where: { chunk: { userId } } }),
    prisma.chunkEmbedding.count({ where: { chunk: { userId }, updatedAt: { gte: start, lte: now } } }),
    prisma.chunkEmbedding.count({ where: { chunk: { userId }, updatedAt: { gte: prevStart, lt: start } } }),
    prisma.chunkEmbedding.findMany({
      where: { chunk: { userId }, updatedAt: { gte: start, lte: now } },
      select: { updatedAt: true },
    }),
    prisma.knowledge.findMany({
      where: { userId, deletedAt: null },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, title: true, type: true, updatedAt: true },
    }),
    prisma.memory.findMany({
      where: { userId, status: { in: ["active", "pending"] } },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, title: true, status: true, updatedAt: true },
    }),
    prisma.link.findMany({
      where: { userId, isArchived: false },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, title: true, domain: true, updatedAt: true },
    }),
    prisma.auditLog.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 6 }),
    prisma.aIModel.findMany({
      where: { userId },
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
      take: 6,
      select: {
        id: true,
        name: true,
        modelId: true,
        status: true,
        lastCheckedAt: true,
        lastError: true,
        isDefault: true,
      },
    }),
    prisma.aIModel.count({ where: { userId, status: "connected" } }),
    prisma.aIUsage.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: {
        createdAt: true,
        operation: true,
        latencyMs: true,
        success: true,
        model: { select: { name: true } },
      },
    }),
    prisma.knowledgeCategory.count({ where: { userId } }),
    prisma.tag.count({ where: { userId } }),
    prisma.fileAsset.count({ where: { userId } }),
    prisma.fileAsset.aggregate({ where: { userId }, _sum: { size: true } }),
    prisma.session.count({ where: { userId, expiresAt: { gt: new Date() } } }),
    prisma.knowledge.findMany({
      where: { userId, deletedAt: null, isArchived: false },
      orderBy: { updatedAt: "desc" },
      take: 4,
      select: { id: true, title: true },
    }),
  ]);

  const knowledgeSeries = buildDailySeries(knowledgeInRange.map((row) => row.createdAt), range);
  const linkSeries = buildDailySeries(linkInRange.map((row) => row.createdAt), range);
  const memorySeries = buildDailySeries(memoryInRange.map((row) => row.createdAt), range);
  const vectorSeries = buildDailySeries(vectorInRange.map((row) => row.updatedAt), range);
  const growthSeries = buildCumulativeSeries(knowledgeInRange.map((row) => row.createdAt), range, knowledgeBefore);

  const kpis: DashboardKpi[] = [
    {
      key: "knowledge",
      label: "知识总量",
      value: knowledgeTotal,
      unit: "条",
      href: "/knowledge",
      hint: `近 ${range} 天新增 ${knowledgeCurrent} 条 · ${categories} 个分类`,
      delta: { current: knowledgeCurrent, previous: knowledgePrevious, percent: percentOf(knowledgeCurrent, knowledgePrevious) },
      series: knowledgeSeries.map((point) => point.count),
    },
    {
      key: "links",
      label: "收藏链接",
      value: linkTotal,
      unit: "个",
      href: "/links",
      hint: `近 ${range} 天新增 ${linkCurrent} 个链接`,
      delta: { current: linkCurrent, previous: linkPrevious, percent: percentOf(linkCurrent, linkPrevious) },
      series: linkSeries.map((point) => point.count),
    },
    {
      key: "memories",
      label: "长期记忆",
      value: memoryTotal,
      unit: "条",
      href: "/memories",
      hint: pendingMemories > 0 ? `${pendingMemories} 条待确认 · 近 ${range} 天新增 ${memoryCurrent} 条` : `近 ${range} 天新增 ${memoryCurrent} 条`,
      delta: { current: memoryCurrent, previous: memoryPrevious, percent: percentOf(memoryCurrent, memoryPrevious) },
      series: memorySeries.map((point) => point.count),
    },
    {
      key: "vectors",
      label: "检索向量",
      value: vectorTotal,
      unit: "条",
      href: "/ai",
      hint: `近 ${range} 天写入/更新 ${vectorCurrent} 条向量`,
      delta: { current: vectorCurrent, previous: vectorPrevious, percent: percentOf(vectorCurrent, vectorPrevious) },
      series: vectorSeries.map((point) => point.count),
    },
  ];

  const index = await indexStatus(userId);

  const status = [
    {
      label: "数据库",
      value: `SQLite · ${dbLatency}ms`,
      state: (dbLatency < 50 ? "ok" : dbLatency < 200 ? "warn" : "err") as "ok" | "warn" | "err",
      hint: healthPing > 0 ? "连接正常" : "无数据",
    },
    {
      label: "文件存储",
      value: `${files} 个 · ${((fileSize._sum.size ?? 0) / 1024 / 1024).toFixed(1)} MB`,
      state: "ok" as const,
      hint: "本地磁盘 storage/uploads",
    },
    {
      label: "活跃会话",
      value: `${sessions} 个`,
      state: "ok" as const,
      hint: "30 天有效期",
    },
    {
      label: "分类 / 标签",
      value: `${categories} / ${tags}`,
      state: "ok" as const,
      hint: "知识组织维度",
    },
  ];

  const recent: RecentItem[] = [
    ...recentKnowledge.map((row) => ({
      kind: "knowledge" as const,
      id: row.id,
      title: row.title,
      meta: "知识",
      href: `/knowledge/${row.id}`,
      time: row.updatedAt.toISOString(),
    })),
    ...recentMemories.map((row) => ({
      kind: "memory" as const,
      id: row.id,
      title: row.title,
      meta: row.status === "pending" ? "记忆 · 待确认" : "记忆",
      href: "/memories",
      time: row.updatedAt.toISOString(),
    })),
    ...recentLinks.map((row) => ({
      kind: "link" as const,
      id: row.id,
      title: row.title,
      meta: row.domain || "链接",
      href: "/links",
      time: row.updatedAt.toISOString(),
    })),
  ]
    .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
    .slice(0, 8);

  // 智能推荐：用最近更新的知识标题做真实检索（排除自身）。
  // 若最近一条没有相关结果，依次尝试下一条；全部为空时保留首个真实空结果，不编造推荐。
  const emptyRecommendations: Recommendations = {
    seed: null,
    query: "",
    mode: "keyword",
    terms: [],
    counts: { keyword: 0, vector: 0 },
    providerLabel: "",
    items: [],
  };
  let recommendations: Recommendations = emptyRecommendations;
  for (const candidate of seeds) {
    const query = recommendationQuery(candidate.title);
    if (query.length < 2) continue;
    const result = await searchKnowledge({ userId, query, limit: 6 });
    const entry: Recommendations = {
      seed: { id: candidate.id, title: candidate.title },
      query,
      mode: result.mode,
      terms: result.terms,
      counts: result.counts,
      providerLabel: result.providerLabel,
      items: result.items
        .filter((item) => item.id !== candidate.id)
        .slice(0, 4)
        .map((item) => ({
          id: item.id,
          title: item.title,
          type: item.type,
          snippet: item.snippet,
          score: item.score,
          sources: item.sources,
        })),
    };
    if (entry.items.length > 0) {
      recommendations = entry;
      break;
    }
    if (!recommendations.seed) recommendations = entry;
  }

  return {
    range,
    generatedAt: now.toISOString(),
    kpis,
    growth: {
      series: growthSeries,
      added: knowledgeCurrent,
      base: knowledgeBefore,
      total: knowledgeTotal,
      max: Math.max(1, ...growthSeries.map((point) => point.total)),
    },
    ai: {
      models: models.map((row) => ({
        id: row.id,
        name: row.name,
        modelId: row.modelId,
        status: row.status,
        lastCheckedAt: row.lastCheckedAt ? row.lastCheckedAt.toISOString() : null,
        lastError: row.lastError,
        isDefault: row.isDefault,
      })),
      connected: connectedCount,
      total: models.length,
      lastCall: lastUsage
        ? {
            at: lastUsage.createdAt.toISOString(),
            operation: lastUsage.operation,
            modelName: lastUsage.model?.name ?? "未指定模型",
            latencyMs: lastUsage.latencyMs,
            success: lastUsage.success,
          }
        : null,
      index: {
        chunkCount: index.chunkCount,
        embeddedCount: index.embeddedCount,
        providerKind: index.providerKind,
        model: index.model,
        stale: index.stale,
        staleCount: index.staleCount,
      },
      pendingMemories,
    },
    status,
    recent,
    recentAudits: recentAudits.map((row) => ({
      id: row.id,
      action: row.action,
      summary: row.summary,
      result: row.result,
      createdAt: row.createdAt.toISOString(),
    })),
    recommendations,
  };
}
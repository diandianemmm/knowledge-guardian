import { api, ok, int } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { truncate } from "@/lib/utils";
import { enforce } from "@/lib/guards";
import { recordSearch, searchKnowledge, type SearchFilters } from "@/lib/search";

/**
 * 全局搜索 /api/search?q=&limit=&type=&categoryId=&tagId=&favorite=1&mode=auto|keyword|vector
 * 知识走 FTS5/向量 RRF 混合检索（mode 如实返回），链接/记忆/标签/分类仍为轻量 LIKE 召回。
 */
export async function GET(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "search", { userId: user.id });
    const url = new URL(request.url);
    const query = (url.searchParams.get("q") || "").trim().slice(0, 120);
    const limit = int(url.searchParams.get("limit"), 12, 1, 30);
    const type = (url.searchParams.get("type") || "").trim();
    const categoryId = (url.searchParams.get("categoryId") || "").trim();
    const tagId = (url.searchParams.get("tagId") || "").trim();
    const favorite = url.searchParams.get("favorite") === "1";
    const rangeRaw = Number(url.searchParams.get("range") || 0);
    const rangeDays = [7, 30, 90].includes(rangeRaw) ? rangeRaw : 0;
    const offset = Math.min(300, Math.max(0, Number(url.searchParams.get("offset") || 0) || 0));
    const requestedMode = (url.searchParams.get("mode") || "auto").trim();
    const mode = ["auto", "keyword", "vector"].includes(requestedMode)
      ? (requestedMode as "auto" | "keyword" | "vector")
      : "auto";

    if (!query) {
      return ok({
        results: [],
        query,
        total: 0,
        mode: "keyword",
        terms: [],
        counts: { keyword: 0, vector: 0 },
        providerLabel: "",
        fts: false,
        vectorMinScore: null,
        rerank: "off",
        offset,
        hasMore: false,
        poolSize: 0,
        vectorTruncated: false,
      });
    }

    // type=link 指「链接」模块（与知识类型 link 同名，按模块优先）；note/markdown 等知识类型走知识检索
    const ENTITY_TYPES = ["link", "memory", "tag", "category"];
    const isEntityType = ENTITY_TYPES.includes(type);
    const knowledgeType = type && type !== "knowledge" && !isEntityType ? type : "";
    const filters: SearchFilters = {
      ...(knowledgeType ? { type: knowledgeType } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(tagId ? { tagId } : {}),
      ...(favorite ? { favorite: true } : {}),
      ...(rangeDays ? { rangeDays } : {}),
    };

    const wantsKnowledge = !type || type === "knowledge" || !isEntityType;
    const knowledge = wantsKnowledge
      ? await searchKnowledge({ userId: user.id, query, mode, filters, limit, offset })
      : null;

    const [links, memories, tags, categories] = await Promise.all([
      !type || type === "link"
        ? prisma.link.findMany({
            where: {
              userId: user.id,
              isArchived: false,
              OR: [
                { title: { contains: query } },
                { description: { contains: query } },
                { note: { contains: query } },
                { url: { contains: query } },
              ],
            },
            orderBy: { createdAt: "desc" },
            take: limit,
            select: { id: true, title: true, description: true, domain: true },
          })
        : Promise.resolve([]),
      !type || type === "memory"
        ? prisma.memory.findMany({
            where: {
              userId: user.id,
              status: "active",
              OR: [{ title: { contains: query } }, { content: { contains: query } }],
            },
            orderBy: { updatedAt: "desc" },
            take: limit,
            select: { id: true, title: true, content: true },
          })
        : Promise.resolve([]),
      !type || type === "tag"
        ? prisma.tag.findMany({
            where: { userId: user.id, name: { contains: query } },
            take: 6,
            select: { id: true, name: true, _count: { select: { knowledge: true } } },
          })
        : Promise.resolve([]),
      !type || type === "category"
        ? prisma.knowledgeCategory.findMany({
            where: { userId: user.id, name: { contains: query } },
            take: 6,
            select: { id: true, name: true, _count: { select: { knowledge: true } } },
          })
        : Promise.resolve([]),
    ]);

    const results = [
      ...(knowledge?.items ?? []).map((item) => ({
        type: "knowledge" as const,
        id: item.id,
        title: item.title,
        snippet: item.snippet,
        href: `/knowledge/${item.id}`,
        meta: item.type,
        sources: item.sources,
        score: item.score,
        vectorScore: item.vectorScore,
      })),
      ...links.map((item) => ({
        type: "link" as const,
        id: item.id,
        title: item.title,
        snippet: truncate(item.description || item.domain, 90),
        href: `/links?q=${encodeURIComponent(item.title)}`,
        meta: item.domain,
        sources: ["keyword"] as const,
      })),
      ...memories.map((item) => ({
        type: "memory" as const,
        id: item.id,
        title: item.title,
        snippet: truncate(item.content, 90),
        href: `/memories?q=${encodeURIComponent(item.title)}`,
        meta: "长期记忆",
        sources: ["keyword"] as const,
      })),
      ...tags.map((item) => ({
        type: "tag" as const,
        id: item.id,
        title: `#${item.name}`,
        snippet: `${item._count.knowledge} 条知识使用该标签`,
        href: `/knowledge?tagId=${item.id}`,
        meta: "标签",
        sources: ["keyword"] as const,
      })),
      ...categories.map((item) => ({
        type: "category" as const,
        id: item.id,
        title: item.name,
        snippet: `${item._count.knowledge} 条知识归属该分类`,
        href: `/knowledge?categoryId=${item.id}`,
        meta: "分类",
        sources: ["keyword"] as const,
      })),
    ];

    await recordSearch({
      userId: user.id,
      query,
      mode: knowledge?.mode ?? "keyword",
      filters,
      resultCount: results.length,
    });

    return ok({
      // 翻页时只回知识结果，避免链接/记忆/标签等固定榜单在第二页重复出现
      results: offset > 0 ? results.filter((item) => item.type === "knowledge") : results.slice(0, limit * 2),
      query,
      total: results.length,
      mode: knowledge?.mode ?? "keyword",
      terms: knowledge?.terms ?? [],
      counts: knowledge?.counts ?? { keyword: 0, vector: 0 },
      providerLabel: knowledge?.providerLabel ?? "",
      fts: knowledge?.fts ?? false,
      vectorMinScore: knowledge?.vectorMinScore ?? null,
      rerank: knowledge?.rerank ?? "off",
      offset,
      hasMore: knowledge?.hasMore ?? false,
      poolSize: knowledge?.poolSize ?? 0,
      vectorTruncated: knowledge?.vectorTruncated ?? false,
    });
  });
}
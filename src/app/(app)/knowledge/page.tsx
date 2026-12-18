import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { KnowledgeWorkspace } from "@/components/knowledge/knowledge-workspace";
import { countWords } from "@/lib/utils";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function pick(params: Record<string, string | string[] | undefined>, key: string) {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export default async function KnowledgePage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const params = await searchParams;

  const q = (pick(params, "q") || "").trim();
  const type = pick(params, "type") || "";
  const categoryId = pick(params, "categoryId") || "";
  const tagId = pick(params, "tagId") || "";
  const favorite = pick(params, "favorite") === "1";
  const archived = pick(params, "archived") === "1";
  const trashed = pick(params, "view") === "trash";
  const sort = pick(params, "sort") || "updated";
  // 视图记忆：URL 显式 layout 优先；否则用上次选择的 cookie（与 localStorage 同步写入）
  const viewCookie = (await cookies()).get("kg_view")?.value;
  const layout = pick(params, "layout") === "list" || (!pick(params, "layout") && viewCookie === "list") ? "list" : "cards";
  const page = Math.max(1, Number(pick(params, "page") || 1));
  const pageSize = 12;
  // 时间筛选（与全局搜索面板互通）：7/30/90 天，缺省不限
  const rangeRaw = Number(pick(params, "range") || 0);
  const rangeDays = [7, 30, 90].includes(rangeRaw) ? rangeRaw : 0;
  // cursor 分页（updatedAt,id 键集）：深页不再随 offset 线性变慢；非法 cursor 视为首页
  const cursorRaw = pick(params, "cursor") || "";
  let cursor: { t: Date; id: string } | null = null;
  if (cursorRaw) {
    try {
      const parsed = JSON.parse(Buffer.from(cursorRaw, "base64url").toString("utf8")) as { t?: string; id?: string };
      const parsedTime = new Date(parsed.t ?? "");
      if (!Number.isNaN(parsedTime.getTime()) && typeof parsed.id === "string") {
        cursor = { t: parsedTime, id: parsed.id };
      }
    } catch {
      cursor = null;
    }
  }
  const useCursor = Boolean(cursor) && sort === "updated";
  const cursorWhere =
    useCursor && cursor
      ? { OR: [{ updatedAt: { lt: cursor.t } }, { updatedAt: cursor.t, id: { lt: cursor.id } }] }
      : {};

  const baseWhere = {
    userId: user.id,
    deletedAt: trashed ? { not: null } : null,
    ...(archived ? { isArchived: true } : trashed ? {} : { isArchived: false }),
    ...(favorite ? { isFavorite: true } : {}),
    ...(type ? { type } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(tagId ? { tags: { some: { tagId } } } : {}),
    ...(rangeDays ? { updatedAt: { gte: new Date(Date.now() - rangeDays * 86_400_000) } } : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q } },
            { content: { contains: q } },
            { summary: { contains: q } },
          ],
        }
      : {}),
  };
  const where = { ...baseWhere, ...cursorWhere };

  const orderBy =
    sort === "created"
      ? ({ createdAt: "desc" } as const)
      : sort === "title"
        ? ({ title: "asc" } as const)
        : ({ updatedAt: "desc" } as const);

  const [total, items, categories, tags, counts] = await Promise.all([
    prisma.knowledge.count({ where }),
    prisma.knowledge.findMany({
      where,
      orderBy,
      ...(useCursor ? {} : { skip: (page - 1) * pageSize }),
      take: useCursor ? pageSize + 1 : pageSize,
      include: { category: true, tags: { include: { tag: true } } },
    }),
    prisma.knowledgeCategory.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true, color: true },
    }),
    prisma.tag.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true, color: true },
    }),
    prisma.knowledge.groupBy({
      by: ["type"],
      where: { userId: user.id, deletedAt: null },
      _count: { _all: true },
    }),
  ]);

  const visible = useCursor ? items.slice(0, pageSize) : items;
  const hasMore = useCursor ? items.length > pageSize : page * pageSize < total;
  const lastVisible = visible[visible.length - 1];
  const nextCursor =
    hasMore && lastVisible && sort === "updated"
      ? Buffer.from(JSON.stringify({ t: lastVisible.updatedAt.toISOString(), id: lastVisible.id }), "utf8").toString("base64url")
      : "";

  return (
    <KnowledgeWorkspace
      initial={{
        total,
        page,
        pageSize,
        sort,
        q,
        type,
        categoryId,
        tagId,
        favorite,
        archived,
        trashed,
        nextCursor,
        hasMore,
      }}
      items={visible.map((item) => ({
        id: item.id,
        title: item.title,
        type: item.type,
        customType: item.customType,
        summary: item.summary,
        content: item.content.slice(0, 400),
        wordCount: countWords(item.content),
        isFavorite: item.isFavorite,
        isArchived: item.isArchived,
        deletedAt: item.deletedAt ? item.deletedAt.toISOString() : null,
        updatedAt: item.updatedAt.toISOString(),
        createdAt: item.createdAt.toISOString(),
        category: item.category ? { id: item.category.id, name: item.category.name, color: item.category.color } : null,
        tags: item.tags.map((entry) => ({
          id: entry.tag.id,
          name: entry.tag.name,
          color: entry.tag.color,
        })),
      }))}
      categories={categories}
      tags={tags}
      typeCounts={Object.fromEntries(counts.map((row) => [row.type, row._count._all]))}
      layout={layout}
    />
  );
}
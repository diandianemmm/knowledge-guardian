import { api, ok, readJson, str, bool, int, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { countWords } from "@/lib/utils";
import { KNOWLEDGE_TYPES } from "@/lib/constants";
import { parseJson, z } from "@/lib/core/validate";

const VALID_TYPES = new Set(KNOWLEDGE_TYPES.map((item) => item.value));

const knowledgeCreateSchema = z.object({
  title: z.string({ error: "不能为空" }).trim().min(1, "不能为空").max(200, "最多 200 个字符"),
  type: z.string({ error: "必须是字符串" }).max(40).optional(),
  content: z.string().max(200_000, "正文最多 200000 字").optional(),
  summary: z.string().max(500, "最多 500 个字符").optional(),
  source: z.string().max(300, "最多 300 个字符").optional(),
  sourceUrl: z.string().max(1000, "最多 1000 个字符").optional(),
  categoryId: z.string().max(64).nullable().optional(),
  customType: z.string().max(40, "最多 40 个字符").optional(),
  tags: z.array(z.string().max(24)).max(8, "最多 8 个标签").optional(),
  isFavorite: z.boolean().optional(),
});

async function syncTags(userId: string, knowledgeId: string, names: string[]) {
  const cleaned = Array.from(
    new Set(names.map((name) => name.trim()).filter((name) => name && name.length <= 24)),
  ).slice(0, 8);

  const tags = await Promise.all(
    cleaned.map((name) =>
      prisma.tag.upsert({
        where: { userId_name: { userId, name } },
        update: {},
        create: { userId, name },
      }),
    ),
  );

  await prisma.knowledgeTag.deleteMany({ where: { knowledgeId } });
  if (tags.length > 0) {
    await prisma.knowledgeTag.createMany({
      data: tags.map((tag) => ({ knowledgeId, tagId: tag.id })),
    });
  }
  return tags.map((tag) => tag.id);
}

export async function GET(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const url = new URL(request.url);
    const query = (url.searchParams.get("q") || "").trim();
    const type = url.searchParams.get("type") || "";
    const categoryId = url.searchParams.get("categoryId") || "";
    const tagId = url.searchParams.get("tagId") || "";
    const favorite = url.searchParams.get("favorite") === "1";
    const archived = url.searchParams.get("archived") === "1";
    const trashed = url.searchParams.get("trashed") === "1";
    const sort = url.searchParams.get("sort") || "updated";
    const page = int(url.searchParams.get("page"), 1, 1, 10_000);
    const pageSize = int(url.searchParams.get("pageSize"), 12, 1, 50);
    // P9：cursor 分页（仅 updated 排序）——深翻页不再依赖 OFFSET 扫描
    let cursor: { t: Date; id: string } | null = null;
    const rawCursor = url.searchParams.get("cursor") || "";
    if (rawCursor && sort === "updated") {
      try {
        const parsed = JSON.parse(Buffer.from(rawCursor, "base64url").toString("utf8")) as { t?: string; id?: string };
        if (parsed.t && parsed.id) {
          const at = new Date(parsed.t);
          if (!Number.isNaN(at.getTime())) cursor = { t: at, id: parsed.id };
        }
      } catch {
        cursor = null; // 非法 cursor 视为首页，不报错
      }
    }

    const where = {
      userId: user.id,
      deletedAt: trashed ? { not: null } : null,
      ...(archived ? { isArchived: true } : trashed ? {} : { isArchived: false }),
      ...(favorite ? { isFavorite: true } : {}),
      ...(type && VALID_TYPES.has(type as never) ? { type } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(tagId ? { tags: { some: { tagId } } } : {}),
      ...(query
        ? {
            OR: [
              { title: { contains: query } },
              { content: { contains: query } },
              { summary: { contains: query } },
            ],
          }
        : {}),
      ...(cursor
        ? {
            AND: [
              {
                OR: [
                  { updatedAt: { lt: cursor.t } },
                  { updatedAt: cursor.t, id: { lt: cursor.id } },
                ],
              },
            ],
          }
        : {}),
    };

    const orderBy =
      sort === "created"
        ? { createdAt: "desc" as const }
        : sort === "title"
          ? { title: "asc" as const }
          : { updatedAt: "desc" as const };

    const [total, items] = await Promise.all([
      prisma.knowledge.count({ where }),
      prisma.knowledge.findMany({
        where,
        orderBy,
        skip: cursor ? 0 : (page - 1) * pageSize,
        take: cursor ? pageSize + 1 : pageSize,
        include: {
          category: true,
          tags: { include: { tag: true } },
        },
      }),
    ]);

    // offset 页用 total 判断是否还有更多；cursor 页用多取 1 条判断
    const hasMore = cursor ? items.length > pageSize : page * pageSize < total;
    const visible = cursor ? items.slice(0, pageSize) : items;
    const last = visible[visible.length - 1];
    const nextCursor =
      hasMore && last
        ? Buffer.from(JSON.stringify({ t: last.updatedAt.toISOString(), id: last.id }), "utf8").toString("base64url")
        : "";

    return ok({
      total,
      page,
      pageSize,
      nextCursor,
      items: visible.map((item) => ({
        ...item,
        wordCount: countWords(item.content),
        tags: item.tags.map((entry) => entry.tag),
      })),
    });
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await parseJson(request, knowledgeCreateSchema, "知识");

    const title = body.title;
    const type = body.type || "note";
    if (!VALID_TYPES.has(type as never)) throw new ApiError(400, "不支持的知识类型");
    const content = body.content ?? "";
    const summary = body.summary ?? "";
    const source = body.source ?? "";
    const sourceUrl = body.sourceUrl ?? "";
    const customType = type === "custom" ? body.customType ?? "" : "";
    if (type === "custom" && !customType) throw new ApiError(400, "自定义类型需要填写类型名称");

    let categoryId: string | null = null;
    if (body.categoryId) {
      const category = await prisma.knowledgeCategory.findFirst({
        where: { id: body.categoryId, userId: user.id },
      });
      if (!category) throw new ApiError(400, "分类不存在或无权使用");
      categoryId = category.id;
    }

    const knowledge = await prisma.knowledge.create({
      data: {
        userId: user.id,
        title,
        type,
        customType,
        content,
        summary,
        source,
        sourceUrl,
        categoryId,
        isFavorite: body.isFavorite ?? false,
        wordCount: countWords(content),
        versions: {
          create: { userId: user.id, version: 1, title, content, changeNote: "初始版本" },
        },
      },
    });

    const tagIds = await syncTags(user.id, knowledge.id, Array.isArray(body.tags) ? body.tags : []);
    await recordAudit({
      userId: user.id,
      action: "knowledge.create",
      objectType: "knowledge",
      objectId: knowledge.id,
      summary: `创建知识「${title}」`,
    });

    return ok({ id: knowledge.id, tagIds });
  });
}
import { api, ok, readJson, str, bool, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { countWords } from "@/lib/utils";
import { KNOWLEDGE_TYPES } from "@/lib/constants";

const VALID_TYPES = new Set(KNOWLEDGE_TYPES.map((item) => item.value));

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const knowledge = await prisma.knowledge.findFirst({
      where: { id, userId: user.id },
      include: {
        category: true,
        tags: { include: { tag: true } },
        versions: { orderBy: { version: "desc" }, take: 20 },
        files: true,
      },
    });
    if (!knowledge) throw new ApiError(404, "知识不存在或无权访问");
    return ok({ ...knowledge, tags: knowledge.tags.map((entry) => entry.tag) });
  });
}

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.knowledge.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw new ApiError(404, "知识不存在或无权访问");

    const body = await readJson<{
      title?: string;
      content?: string;
      type?: string;
      summary?: string;
      source?: string;
      sourceUrl?: string;
      categoryId?: string | null;
      customType?: string;
      tags?: string[];
      isFavorite?: boolean;
      isArchived?: boolean;
      changeNote?: string;
    }>(request);

    const data: Record<string, unknown> = {};
    if (body.title !== undefined) data.title = str(body.title, "标题", { required: true, max: 200 });
    if (body.type !== undefined) {
      const type = str(body.type, "类型");
      if (!VALID_TYPES.has(type as never)) throw new ApiError(400, "不支持的知识类型");
      data.type = type;
    }
    if (body.content !== undefined) {
      if (typeof body.content !== "string") throw new ApiError(400, "正文必须是字符串");
      data.content = body.content.slice(0, 200_000);
      data.wordCount = countWords(data.content as string);
    }
    if (body.summary !== undefined) data.summary = str(body.summary, "摘要", { max: 500 });
    if (body.source !== undefined) data.source = str(body.source, "来源", { max: 300 });
    if (body.sourceUrl !== undefined) data.sourceUrl = str(body.sourceUrl, "来源链接", { max: 1000 });
    if (body.customType !== undefined) data.customType = str(body.customType, "自定义类型", { max: 40 });
    if (body.isFavorite !== undefined) data.isFavorite = bool(body.isFavorite);
    if (body.isArchived !== undefined) data.isArchived = bool(body.isArchived);
    if (body.categoryId !== undefined) {
      if (!body.categoryId) data.categoryId = null;
      else {
        const category = await prisma.knowledgeCategory.findFirst({
          where: { id: body.categoryId, userId: user.id },
        });
        if (!category) throw new ApiError(400, "分类不存在或无权使用");
        data.categoryId = category.id;
      }
    }

    const updated = await prisma.knowledge.update({ where: { id }, data });

    if (Array.isArray(body.tags)) {
      const cleaned = Array.from(
        new Set(body.tags.map((name) => name.trim()).filter((name) => name && name.length <= 24)),
      ).slice(0, 8);
      const tags = await Promise.all(
        cleaned.map((name) =>
          prisma.tag.upsert({
            where: { userId_name: { userId: user.id, name } },
            update: {},
            create: { userId: user.id, name },
          }),
        ),
      );
      await prisma.knowledgeTag.deleteMany({ where: { knowledgeId: id } });
      if (tags.length) {
        await prisma.knowledgeTag.createMany({
          data: tags.map((tag) => ({ knowledgeId: id, tagId: tag.id })),
        });
      }
    }

    const contentChanged = body.content !== undefined && body.content !== existing.content;
    const titleChanged = body.title !== undefined && body.title !== existing.title;
    if (contentChanged || titleChanged) {
      const last = await prisma.knowledgeVersion.findFirst({
        where: { knowledgeId: id },
        orderBy: { version: "desc" },
      });
      await prisma.knowledgeVersion.create({
        data: {
          knowledgeId: id,
          userId: user.id,
          version: (last?.version ?? 1) + 1,
          title: updated.title,
          content: updated.content,
          changeNote: str(body.changeNote, "变更说明", { max: 100 }) || "编辑保存",
        },
      });
      await recordAudit({
        userId: user.id,
        action: "knowledge.update",
        objectType: "knowledge",
        objectId: id,
        summary: `编辑知识「${updated.title}」`,
      });
    }

    return ok({ id: updated.id, updatedAt: updated.updatedAt });
  });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.knowledge.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw new ApiError(404, "知识不存在或无权访问");

    await prisma.knowledge.update({ where: { id }, data: { deletedAt: new Date() } });
    await recordAudit({
      userId: user.id,
      action: "knowledge.delete",
      objectType: "knowledge",
      objectId: id,
      summary: `删除知识「${existing.title}」（可在回收站恢复）`,
    });
    return ok({ id, trashed: true });
  });
}
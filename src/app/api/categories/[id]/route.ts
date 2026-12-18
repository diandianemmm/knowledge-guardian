import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.knowledgeCategory.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw new ApiError(404, "分类不存在或无权访问");

    const body = await readJson<{ name?: string; color?: string; sortOrder?: number }>(request);
    const data: Record<string, unknown> = {};
    if (body.name !== undefined) data.name = str(body.name, "分类名称", { required: true, max: 24 });
    if (body.color !== undefined && /^#[0-9a-fA-F]{6}$/.test(body.color)) data.color = body.color;
    if (body.sortOrder !== undefined && Number.isFinite(body.sortOrder)) data.sortOrder = body.sortOrder;

    if (data.name) {
      const duplicate = await prisma.knowledgeCategory.findFirst({
        where: { userId: user.id, name: data.name as string, parentId: existing.parentId, NOT: { id } },
      });
      if (duplicate) throw new ApiError(409, "同级下已存在同名分类");
    }

    const updated = await prisma.knowledgeCategory.update({ where: { id }, data });
    await recordAudit({
      userId: user.id,
      action: "category.update",
      objectType: "category",
      objectId: id,
      summary: `编辑分类「${updated.name}」`,
    });
    return ok({ id: updated.id });
  });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.knowledgeCategory.findFirst({
      where: { id, userId: user.id },
      include: { _count: { select: { knowledge: true, links: true, memories: true } } },
    });
    if (!existing) throw new ApiError(404, "分类不存在或无权访问");

    await prisma.knowledgeCategory.delete({ where: { id } });
    await recordAudit({
      userId: user.id,
      action: "category.delete",
      objectType: "category",
      objectId: id,
      summary: `删除分类「${existing.name}」（关联内容不再归属该分类，内容本身保留）`,
    });
    return ok({
      id,
      detached:
        existing._count.knowledge + existing._count.links + existing._count.memories,
    });
  });
}
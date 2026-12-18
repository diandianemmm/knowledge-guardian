import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.tag.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw new ApiError(404, "标签不存在或无权访问");

    const body = await readJson<{ name?: string; color?: string }>(request);
    const data: Record<string, unknown> = {};
    if (body.name !== undefined) {
      const name = str(body.name, "标签名称", { required: true, max: 24 });
      const duplicate = await prisma.tag.findFirst({
        where: { userId: user.id, name, NOT: { id } },
      });
      if (duplicate) throw new ApiError(409, "标签名称已存在");
      data.name = name;
    }
    if (body.color !== undefined && /^#[0-9a-fA-F]{6}$/.test(body.color)) data.color = body.color;

    const updated = await prisma.tag.update({ where: { id }, data });
    await recordAudit({
      userId: user.id,
      action: "tag.update",
      objectType: "tag",
      objectId: id,
      summary: `编辑标签「${updated.name}」`,
    });
    return ok({ id: updated.id });
  });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.tag.findFirst({
      where: { id, userId: user.id },
      include: { _count: { select: { knowledge: true } } },
    });
    if (!existing) throw new ApiError(404, "标签不存在或无权访问");

    await prisma.tag.delete({ where: { id } });
    await recordAudit({
      userId: user.id,
      action: "tag.delete",
      objectType: "tag",
      objectId: id,
      summary: `删除标签「${existing.name}」，解除 ${existing._count.knowledge} 条知识关联`,
    });
    return ok({ id, detached: existing._count.knowledge });
  });
}
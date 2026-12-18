import { api, ok, readJson, str, int, bool, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.memory.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw new ApiError(404, "记忆不存在或无权访问");

    const body = await readJson<{
      title?: string;
      content?: string;
      categoryId?: string | null;
      importance?: number;
      status?: string;
      source?: string;
      confirmedByUser?: boolean;
    }>(request);

    const data: Record<string, unknown> = {};
    if (body.title !== undefined) data.title = str(body.title, "记忆标题", { required: true, max: 200 });
    if (body.content !== undefined)
      data.content = str(body.content, "记忆内容", { required: true, max: 5000 });
    if (body.importance !== undefined) data.importance = int(body.importance, 3, 1, 5);
    if (body.status !== undefined) {
      if (!["pending", "active", "archived", "rejected"].includes(body.status)) {
        throw new ApiError(400, "不支持的记忆状态");
      }
      data.status = body.status;
      if (body.status === "rejected") data.confirmedByUser = false;
    }
    if (body.source !== undefined) data.source = str(body.source, "来源", { max: 300 });
    if (body.confirmedByUser !== undefined) {
      const confirmed = bool(body.confirmedByUser, true);
      data.confirmedByUser = confirmed;
      // 确认 → 生效并记录核验时间；取消确认 → 回到待确认，立即退出检索范围
      data.status = confirmed ? "active" : "pending";
      data.lastVerifiedAt = confirmed ? new Date() : null;
    }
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

    if (Object.keys(data).length === 0) throw new ApiError(400, "没有需要更新的字段");
    const updated = await prisma.memory.update({ where: { id }, data });
    await recordAudit({
      userId: user.id,
      action: "memory.update",
      objectType: "memory",
      objectId: id,
      summary: `编辑记忆「${updated.title}」`,
    });
    return ok({ id: updated.id });
  });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.memory.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw new ApiError(404, "记忆不存在或无权访问");
    await prisma.memory.delete({ where: { id } });
    await recordAudit({
      userId: user.id,
      action: "memory.delete",
      objectType: "memory",
      objectId: id,
      summary: `删除记忆「${existing.title}」`,
    });
    return ok({ id, deleted: true });
  });
}
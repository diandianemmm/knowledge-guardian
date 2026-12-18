import { api, ok, readJson, str, bool, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { hashUrl } from "@/lib/crypto";

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.link.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw new ApiError(404, "链接不存在或无权访问");

    const body = await readJson<{
      title?: string;
      description?: string;
      note?: string;
      categoryId?: string | null;
      isFavorite?: boolean;
      isArchived?: boolean;
      url?: string;
    }>(request);

    const data: Record<string, unknown> = {};
    if (body.title !== undefined) data.title = str(body.title, "标题", { required: true, max: 300 });
    if (body.description !== undefined) data.description = str(body.description, "描述", { max: 1000 });
    if (body.note !== undefined) data.note = str(body.note, "备注", { max: 2000 });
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
    if (body.url !== undefined) {
      const raw = str(body.url, "URL", { required: true, max: 1500 });
      let normalized: string;
      try {
        const parsed = new URL(raw);
        parsed.hash = "";
        normalized = parsed.toString();
      } catch {
        throw new ApiError(400, "URL 格式不正确");
      }
      const urlHash = hashUrl(normalized);
      const clash = await prisma.link.findUnique({
        where: { userId_urlHash: { userId: user.id, urlHash } },
      });
      if (clash && clash.id !== id) throw new ApiError(409, "该链接已被另一条记录收藏");
      data.url = normalized;
      data.urlHash = urlHash;
      data.domain = new URL(normalized).hostname.replace(/^www\./, "");
    }

    if (Object.keys(data).length === 0) throw new ApiError(400, "没有需要更新的字段");

    const updated = await prisma.link.update({ where: { id }, data });
    await recordAudit({
      userId: user.id,
      action: "link.update",
      objectType: "link",
      objectId: id,
      summary: `编辑链接「${updated.title}」`,
    });
    return ok({ id: updated.id, updatedAt: updated.updatedAt });
  });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.link.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw new ApiError(404, "链接不存在或无权访问");

    await prisma.link.delete({ where: { id } });
    await recordAudit({
      userId: user.id,
      action: "link.delete",
      objectType: "link",
      objectId: id,
      summary: `删除链接「${existing.title}」`,
    });
    return ok({ id, deleted: true });
  });
}
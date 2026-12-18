import { api, ok, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";
import { removeStoredFile } from "@/lib/storage-cleanup";

async function collectImpact(userId: string, knowledgeId: string) {
  const [chunks, embeddings, relations, versions] = await Promise.all([
    prisma.knowledgeChunk.count({ where: { knowledgeId } }),
    prisma.chunkEmbedding.count({ where: { chunk: { knowledgeId } } }),
    prisma.knowledgeRelation.count({
      where: { userId, OR: [{ sourceId: knowledgeId }, { targetId: knowledgeId }] },
    }),
    prisma.knowledgeVersion.count({ where: { knowledgeId } }),
  ]);
  return { chunks, embeddings, relations, versions };
}

export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "write", { userId: user.id });
    const { id } = await ctx.params;
    const existing = await prisma.knowledge.findFirst({
      where: { id, userId: user.id },
      include: { files: true },
    });
    if (!existing) throw new ApiError(404, "知识不存在或无权访问");
    if (!existing.deletedAt) {
      throw new ApiError(409, "只能永久删除回收站中的知识，请先移入回收站");
    }

    const impact = await collectImpact(user.id, id);
    const removedFiles = await Promise.all(existing.files.map((file) => removeStoredFile(file.storageKey)));
    // 关系表是多态字段（sourceType/sourceId），没有外键级联，必须显式清理，避免留下指向已删知识的脏关系
    await prisma.knowledgeRelation.deleteMany({
      where: {
        userId: user.id,
        OR: [
          { sourceType: "knowledge", sourceId: id },
          { targetType: "knowledge", targetId: id },
        ],
      },
    });
    await prisma.knowledge.delete({ where: { id } });
    await recordAudit({
      userId: user.id,
      action: "knowledge.purge",
      objectType: "knowledge",
      objectId: id,
      summary: `永久删除知识「${existing.title}」：附件 ${existing.files.length}、分块 ${impact.chunks}、向量 ${impact.embeddings}、关系 ${impact.relations}、版本 ${impact.versions}`,
    });
    return ok({
      id,
      purged: true,
      impact: { ...impact, files: existing.files.length },
      filesRemoved: removedFiles.filter(Boolean).length,
    });
  });
}
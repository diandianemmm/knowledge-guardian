import { api, ok, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { removeStoredFile } from "@/lib/storage-cleanup";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const knowledge = await prisma.knowledge.findFirst({
      where: { id, userId: user.id },
      include: { files: true },
    });
    if (!knowledge) throw new ApiError(404, "知识不存在或无权访问");
    const [chunks, embeddings, relations, versions] = await Promise.all([
      prisma.knowledgeChunk.count({ where: { knowledgeId: id } }),
      prisma.chunkEmbedding.count({ where: { chunk: { knowledgeId: id } } }),
      prisma.knowledgeRelation.count({
        where: { userId: user.id, OR: [{ sourceId: id }, { targetId: id }] },
      }),
      prisma.knowledgeVersion.count({ where: { knowledgeId: id } }),
    ]);
    return ok({
      id,
      title: knowledge.title,
      trashed: Boolean(knowledge.deletedAt),
      impact: { files: knowledge.files.length, chunks, embeddings, relations, versions },
    });
  });
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const result = await api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.knowledge.findFirst({
      where: { id, userId: user.id },
      include: { files: true },
    });
    if (!existing) throw new ApiError(404, "知识不存在或无权访问");
    if (!existing.deletedAt) throw new ApiError(409, "只能永久删除回收站中的知识");
    const removed = await Promise.all(existing.files.map((file) => removeStoredFile(file.storageKey)));
    await prisma.knowledge.delete({ where: { id } });
    await recordAudit({
      userId: user.id,
      action: "knowledge.purge",
      objectType: "knowledge",
      objectId: id,
      summary: `永久删除知识「${existing.title}」（附件 ${existing.files.length}）`,
    });
    return ok({ id, purged: true, filesRemoved: removed.filter(Boolean).length });
  });
  return result;
}
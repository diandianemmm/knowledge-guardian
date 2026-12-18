import { api, ok, readJson, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";
import { removeStoredFile } from "@/lib/storage-cleanup";

/** 回收站批量永久删除（最多 50 条），只允许删除本人回收站中的知识 */
export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "write", { userId: user.id });
    const body = await readJson<{ ids?: string[] }>(request);
    const ids = Array.from(new Set((body.ids ?? []).filter((id) => typeof id === "string" && id))).slice(0, 50);
    if (ids.length === 0) throw new ApiError(400, "请选择要永久删除的知识");

    const targets = await prisma.knowledge.findMany({
      where: { id: { in: ids }, userId: user.id, deletedAt: { not: null } },
      include: { files: true },
    });
    if (targets.length === 0) {
      throw new ApiError(409, "所选知识不在回收站中或无权操作");
    }

    const removed = await Promise.all(
      targets.flatMap((item) => item.files.map((file) => removeStoredFile(file.storageKey))),
    );
    const idsToPurge = targets.map((item) => item.id);
    await prisma.knowledgeRelation.deleteMany({
      where: {
        userId: user.id,
        OR: [
          { sourceType: "knowledge", sourceId: { in: idsToPurge } },
          { targetType: "knowledge", targetId: { in: idsToPurge } },
        ],
      },
    });
    const result = await prisma.knowledge.deleteMany({
      where: { id: { in: idsToPurge }, userId: user.id },
    });
    await recordAudit({
      userId: user.id,
      action: "knowledge.purge",
      objectType: "knowledge",
      summary: `批量永久删除 ${result.count} 篇回收站知识（附件 ${removed.filter(Boolean).length}）`,
    });
    return ok({ count: result.count, filesRemoved: removed.filter(Boolean).length });
  });
}
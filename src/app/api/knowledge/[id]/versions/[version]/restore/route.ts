import { api, ok, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { countWords } from "@/lib/utils";
import { enforce } from "@/lib/guards";

/** 版本回滚：把知识标题/正文恢复到指定版本，并写入一个新版本（版本号递增，不覆盖历史） */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string; version: string }> },
) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "write", { userId: user.id });
    const { id, version } = await ctx.params;
    const versionNumber = Number.parseInt(version, 10);
    if (!Number.isFinite(versionNumber) || versionNumber < 1) {
      throw new ApiError(400, "版本号不合法");
    }

    const knowledge = await prisma.knowledge.findFirst({ where: { id, userId: user.id } });
    if (!knowledge) throw new ApiError(404, "知识不存在或无权访问");
    if (knowledge.deletedAt) throw new ApiError(409, "回收站中的知识不能回滚，请先恢复");

    const target = await prisma.knowledgeVersion.findFirst({
      where: { knowledgeId: id, userId: user.id, version: versionNumber },
    });
    if (!target) throw new ApiError(404, "该版本不存在或不属于这条知识");

    const restored = await prisma.$transaction(async (tx) => {
      const last = await tx.knowledgeVersion.findFirst({
        where: { knowledgeId: id },
        orderBy: { version: "desc" },
      });
      const nextVersion = (last?.version ?? 0) + 1;
      const updated = await tx.knowledge.update({
        where: { id },
        data: {
          title: target.title,
          content: target.content,
          wordCount: countWords(target.content),
        },
      });
      await tx.knowledgeVersion.create({
        data: {
          knowledgeId: id,
          userId: user.id,
          version: nextVersion,
          title: target.title,
          content: target.content,
          changeNote: `回滚到 v${target.version}`,
        },
      });
      return { updated, nextVersion };
    });

    await recordAudit({
      userId: user.id,
      action: "knowledge.restore",
      objectType: "knowledge",
      objectId: id,
      summary: `回滚知识「${target.title}」到 v${target.version}（生成新版本 v${restored.nextVersion}）`,
    });

    return ok({
      id,
      version: restored.nextVersion,
      restoredFrom: target.version,
      title: restored.updated.title,
      content: restored.updated.content,
      wordCount: restored.updated.wordCount,
    });
  });
}
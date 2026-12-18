import { api, ok, readJson, ApiError } from "@/lib/http";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { mergeMemories } from "@/lib/memory-lifecycle";

/** 合并记忆：source 正文并入 target，source 归档并保留 mergedIntoId 回溯 */
export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await readJson<{ sourceId?: string; targetId?: string }>(request);
    const sourceId = String(body.sourceId || "").trim();
    const targetId = String(body.targetId || "").trim();
    if (!sourceId || !targetId) throw new ApiError(400, "需要 sourceId 与 targetId");
    if (sourceId === targetId) throw new ApiError(400, "不能把记忆合并到自身");

    const result = await mergeMemories(user.id, sourceId, targetId);
    if (!result) throw new ApiError(404, "记忆不存在或无权访问");

    await recordAudit({
      userId: user.id,
      action: "memory.merge",
      objectType: "memory",
      objectId: targetId,
      summary: `合并记忆「${result.source.title}」→「${result.target.title}」${result.deduped ? "（正文已包含，未重复追加）" : ""}`,
    });
    return ok({
      targetId,
      sourceId,
      deduped: result.deduped,
      targetContentLength: result.target.content.length,
    });
  });
}
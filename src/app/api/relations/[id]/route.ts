import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { RELATION_STATUS_LABEL } from "@/lib/graph";

const VALID_STATUS = new Set(["confirmed", "pending", "rejected"]);

/** 审阅关系：确认（写入实线）/ 拒绝（不再展示）；AI 候选只能通过这里转成事实 */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;

    const row = await prisma.knowledgeRelation.findFirst({ where: { id, userId: user.id } });
    if (!row) throw new ApiError(404, "关联不存在或无权访问");

    const body = await readJson<{ status?: string }>(request);
    const status = str(body.status, "状态", { required: true });
    if (!VALID_STATUS.has(status)) throw new ApiError(400, "不支持的关系状态");
    if (status === row.status) {
      return ok({ id: row.id, status: row.status, changed: false });
    }

    // 用户确认 AI 候选时同步提升可信度到「已确认」档位；拒绝则保留原始置信度以便追溯
    const confidence = status === "confirmed" ? Math.max(80, row.confidence) : row.confidence;
    const updated = await prisma.knowledgeRelation.update({
      where: { id: row.id },
      data: { status, confidence, updatedAt: new Date() },
    });

    await recordAudit({
      userId: user.id,
      action: "graph.relation.review",
      objectType: "knowledge",
      objectId: row.sourceId,
      summary: `关联审阅：${row.sourceId} → ${row.targetId} 标记为${RELATION_STATUS_LABEL[status]}（来源 ${row.origin}）`,
    });

    return ok({ id: updated.id, status: updated.status, confidence: updated.confidence, changed: true });
  });
}

/** 删除关联（手动误建或 AI 候选清理） */
export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;

    const row = await prisma.knowledgeRelation.findFirst({ where: { id, userId: user.id } });
    if (!row) throw new ApiError(404, "关联不存在或无权访问");

    await prisma.knowledgeRelation.delete({ where: { id: row.id } });
    await recordAudit({
      userId: user.id,
      action: "graph.relation.delete",
      objectType: "knowledge",
      objectId: row.sourceId,
      summary: `删除关联：${row.sourceId} → ${row.targetId}（来源 ${row.origin}）`,
    });

    return ok({ id: row.id, deleted: true });
  });
}
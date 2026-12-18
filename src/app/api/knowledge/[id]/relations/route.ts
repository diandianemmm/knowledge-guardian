import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { RELATION_TYPES } from "@/lib/constants";

const VALID_TYPES = new Set(Object.keys(RELATION_TYPES));

/** 列出某条知识的全部关联（双向），带对端标题与状态，供详情页管理 */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;

    const knowledge = await prisma.knowledge.findFirst({
      where: { id, userId: user.id, deletedAt: null },
      select: { id: true },
    });
    if (!knowledge) throw new ApiError(404, "知识不存在或无权访问");

    const rows = await prisma.knowledgeRelation.findMany({
      where: { userId: user.id, OR: [{ sourceId: id }, { targetId: id }] },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    const otherIds = Array.from(
      new Set(rows.flatMap((row) => [row.sourceId, row.targetId]).filter((value) => value !== id)),
    );
    const others = otherIds.length
      ? await prisma.knowledge.findMany({
          where: { id: { in: otherIds }, userId: user.id },
          select: { id: true, title: true, deletedAt: true },
        })
      : [];
    const titleMap = new Map(others.map((item) => [item.id, item]));

    return ok({
      items: rows.map((row) => {
        const otherId = row.sourceId === id ? row.targetId : row.sourceId;
        const other = titleMap.get(otherId);
        return {
          id: row.id,
          direction: row.sourceId === id ? "out" : "in",
          otherId,
          otherTitle: other?.deletedAt ? `${other.title}（已删除）` : (other?.title ?? "已失效"),
          otherMissing: !other,
          relationType: row.relationType,
          note: row.note,
          origin: row.origin,
          status: row.status,
          confidence: row.confidence,
          createdAt: row.createdAt.toISOString(),
        };
      }),
    });
  });
}

/** 手动建立关联：直接进入「已确认」状态，来源标记 manual */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;

    const source = await prisma.knowledge.findFirst({
      where: { id, userId: user.id, deletedAt: null },
      select: { id: true, title: true },
    });
    if (!source) throw new ApiError(404, "知识不存在或无权访问");

    const body = await readJson<{ targetId?: string; relationType?: string; note?: string }>(request);
    const targetId = str(body.targetId, "目标知识", { required: true, max: 60 });
    if (targetId === id) throw new ApiError(400, "不能把知识关联到自己");
    const relationType = str(body.relationType, "关系类型") || "related";
    if (!VALID_TYPES.has(relationType)) throw new ApiError(400, "不支持的关系类型");
    const note = str(body.note, "说明", { max: 200 });

    const target = await prisma.knowledge.findFirst({
      where: { id: targetId, userId: user.id, deletedAt: null },
      select: { id: true, title: true },
    });
    if (!target) throw new ApiError(400, "目标知识不存在或无权访问");

    const duplicate = await prisma.knowledgeRelation.findFirst({
      where: {
        userId: user.id,
        sourceType: "knowledge",
        sourceId: id,
        targetType: "knowledge",
        targetId,
        relationType,
      },
    });
    if (duplicate) throw new ApiError(409, "这两个知识之间已存在同类型关联");

    const created = await prisma.knowledgeRelation.create({
      data: {
        userId: user.id,
        sourceType: "knowledge",
        sourceId: id,
        targetType: "knowledge",
        targetId,
        relationType,
        note,
        origin: "manual",
        status: "confirmed",
        confidence: 100,
      },
    });

    await recordAudit({
      userId: user.id,
      action: "graph.relation.create",
      objectType: "knowledge",
      objectId: id,
      summary: `建立关联：${source.title} → ${RELATION_TYPES[relationType]} → ${target.title}`,
    });

    return ok({ id: created.id, status: created.status, origin: created.origin });
  });
}
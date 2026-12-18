import { api, ok, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { shortestPath } from "@/lib/graph";

/**
 * 路径探索：/api/graph/path?from=<knowledgeId>&to=<knowledgeId>[&includePending=1]
 * 在真实存在的知识关联上做 BFS 最短路径；没有路径时 404 如实说明，不伪造结果。
 */
export async function GET(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const url = new URL(request.url);
    const from = (url.searchParams.get("from") || "").trim();
    const to = (url.searchParams.get("to") || "").trim();
    const includePending = url.searchParams.get("includePending") === "1";

    if (!from || !to) throw new ApiError(400, "需要提供起点与终点知识 ID");
    if (from === to) throw new ApiError(400, "起点与终点不能相同");

    const nodes = await prisma.knowledge.findMany({
      where: { id: { in: [from, to] }, userId: user.id, deletedAt: null },
      select: { id: true, title: true },
    });
    if (nodes.length !== 2) throw new ApiError(404, "起点或终点知识不存在或无权访问");
    const titleMap = new Map(nodes.map((node) => [node.id, node.title]));

    const rows = await prisma.knowledgeRelation.findMany({
      where: { userId: user.id, sourceType: "knowledge", targetType: "knowledge" },
      select: { id: true, sourceId: true, targetId: true, status: true },
      take: 1000,
    });

    const usable = rows.filter((row) => (includePending ? row.status !== "rejected" : row.status === "confirmed"));
    const result = shortestPath(`knowledge:${from}`, `knowledge:${to}`, usable.map((row) => ({
      id: row.id,
      source: `knowledge:${row.sourceId}`,
      target: `knowledge:${row.targetId}`,
    })));

    if (!result) {
      throw new ApiError(
        404,
        includePending ? "这两条知识之间还没有可用的关联路径" : "这两条知识之间还没有已确认的关联路径",
      );
    }

    return ok({
      includePending,
      hops: result.edges.length,
      nodes: result.nodes.map((nodeId) => ({
        id: nodeId,
        title: titleMap.get(nodeId.replace("knowledge:", "")) ?? nodeId,
      })),
      edgeIds: result.edges,
    });
  });
}
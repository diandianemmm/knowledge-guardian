/**
 * 3.0 · P4 知识关系：状态/来源标签、图谱连线转换、最短路探索
 *
 * 关系分三种来源与三种状态：
 * - origin：manual（用户手动建立）/ ai（AI 候选）/ extract（文档抽取自动建立）
 * - status：confirmed（已确认，实线）/ pending（待确认，虚线）/ rejected（已拒绝，不展示）
 * 只有 confirmed 关系参与默认路径探索与图谱实线；pending 以虚线提示，必须由用户确认。
 */

export const RELATION_STATUS_LABEL: Record<string, string> = {
  confirmed: "已确认",
  pending: "待确认",
  rejected: "已拒绝",
};

export const RELATION_ORIGIN_LABEL: Record<string, string> = {
  manual: "手动",
  ai: "AI 候选",
  extract: "文档抽取",
};

export type RelationRow = {
  id: string;
  sourceId: string;
  targetId: string;
  relationType: string;
  note: string;
  origin: string;
  status: string;
  confidence: number;
};

export type RelationEdge = {
  id: string;
  source: string;
  target: string;
  kind: "relation";
  relationType: string;
  status: string;
  origin: string;
  confidence: number;
};

/** 只保留两端都是当前可见知识节点的关系；节点 id 统一加 `knowledge:` 前缀 */
export function buildRelationEdges(rows: RelationRow[], knowledgeIds: Set<string>): RelationEdge[] {
  const edges: RelationEdge[] = [];
  for (const row of rows) {
    if (row.status === "rejected") continue;
    if (!knowledgeIds.has(row.sourceId) || !knowledgeIds.has(row.targetId)) continue;
    if (row.sourceId === row.targetId) continue;
    edges.push({
      id: row.id,
      source: `knowledge:${row.sourceId}`,
      target: `knowledge:${row.targetId}`,
      kind: "relation",
      relationType: row.relationType,
      status: row.status,
      origin: row.origin,
      confidence: row.confidence,
    });
  }
  return edges;
}

type AdjacencyEdge = { from: string; to: string; id: string };

/**
 * 最短路探索（BFS）：在给定连线集合上找两节点间最少跳数的路径。
 * 没有路径时返回 null，由调用方如实说明，不伪造结果。
 */
export function shortestPath(
  start: string,
  end: string,
  edges: { source: string; target: string; id: string }[],
): { nodes: string[]; edges: string[] } | null {
  if (start === end) return { nodes: [start], edges: [] };
  const adjacency = new Map<string, AdjacencyEdge[]>();
  for (const edge of edges) {
    const forward = adjacency.get(edge.source) ?? [];
    forward.push({ from: edge.source, to: edge.target, id: edge.id });
    adjacency.set(edge.source, forward);
    const backward = adjacency.get(edge.target) ?? [];
    backward.push({ from: edge.target, to: edge.source, id: edge.id });
    adjacency.set(edge.target, backward);
  }

  const prev = new Map<string, { node: string; edgeId: string }>();
  const queue = [start];
  const seen = new Set([start]);
  while (queue.length > 0) {
    const current = queue.shift() as string;
    if (current === end) break;
    for (const link of adjacency.get(current) ?? []) {
      if (seen.has(link.to)) continue;
      seen.add(link.to);
      prev.set(link.to, { node: current, edgeId: link.id });
      queue.push(link.to);
    }
  }
  if (!seen.has(end)) return null;

  const nodes = [end];
  const edgeIds: string[] = [];
  let cursor = end;
  while (cursor !== start) {
    const step = prev.get(cursor);
    if (!step) return null;
    edgeIds.push(step.edgeId);
    nodes.push(step.node);
    cursor = step.node;
  }
  return { nodes: nodes.reverse(), edges: edgeIds.reverse() };
}
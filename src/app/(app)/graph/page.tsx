import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { buildRelationEdges } from "@/lib/graph";
import { GraphCanvas } from "@/components/graph/graph-canvas";

export const dynamic = "force-dynamic";

export default async function GraphPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  // 默认渲染上限 500（原 90）；?nodes= 仅用于规模压测取证，范围 100–5000
  const rawNodes = Number(Array.isArray(params.nodes) ? params.nodes[0] : params.nodes);
  const nodeLimit = Number.isFinite(rawNodes) && rawNodes >= 100 ? Math.min(5000, Math.floor(rawNodes)) : 500;

  const [knowledge, tags, categories, memories, relations] = await Promise.all([
    prisma.knowledge.findMany({
      where: { userId: user.id, deletedAt: null },
      orderBy: { updatedAt: "desc" },
      take: nodeLimit,
      select: {
        id: true,
        title: true,
        type: true,
        categoryId: true,
        tags: { select: { tagId: true } },
      },
    }),
    prisma.tag.findMany({
      where: { userId: user.id },
      include: { _count: { select: { knowledge: true } } },
    }),
    prisma.knowledgeCategory.findMany({
      where: { userId: user.id },
      include: { _count: { select: { knowledge: true, memories: true } } },
    }),
    prisma.memory.findMany({
      where: { userId: user.id, status: "active" },
      take: 30,
      select: { id: true, title: true, categoryId: true },
    }),
    prisma.knowledgeRelation.findMany({
      where: { userId: user.id, sourceType: "knowledge", targetType: "knowledge", status: { not: "rejected" } },
      orderBy: { createdAt: "desc" },
      take: Math.min(2000, nodeLimit * 3),
      select: {
        id: true,
        sourceId: true,
        targetId: true,
        relationType: true,
        note: true,
        origin: true,
        status: true,
        confidence: true,
      },
    }),
  ]);

  const nodes = [
    ...knowledge.map((item, index) => ({
      id: `knowledge:${item.id}`,
      label: item.title,
      type: "knowledge" as const,
      detail: item.type,
      href: `/knowledge/${item.id}`,
      index,
    })),
    ...tags
      .filter((tag) => tag._count.knowledge > 0)
      .map((tag) => ({
        id: `tag:${tag.id}`,
        label: `#${tag.name}`,
        type: "tag" as const,
        detail: `${tag._count.knowledge} 条知识`,
        href: `/knowledge?tagId=${tag.id}`,
        index: 0,
      })),
    ...categories
      .filter((category) => category._count.knowledge + category._count.memories > 0)
      .map((category) => ({
        id: `category:${category.id}`,
        label: category.name,
        type: "category" as const,
        detail: `${category._count.knowledge} 条知识 · ${category._count.memories} 条记忆`,
        href: `/knowledge?categoryId=${category.id}`,
        index: 0,
      })),
    ...memories.map((memory) => ({
      id: `memory:${memory.id}`,
      label: memory.title,
      type: "memory" as const,
      detail: "长期记忆",
      href: "/memories",
      index: 0,
    })),
  ];

  type Edge = { id: string; source: string; target: string; kind: "tag" | "category" | "memory" };
  const edges: Edge[] = [];
  const tagIds = new Set(tags.map((tag) => `tag:${tag.id}`));
  const categoryIds = new Set(categories.map((category) => `category:${category.id}`));

  for (const item of knowledge) {
    for (const entry of item.tags) {
      const tagNodeId = `tag:${entry.tagId}`;
      if (tagIds.has(tagNodeId)) {
        edges.push({ id: `tag-${item.id}-${entry.tagId}`, source: `knowledge:${item.id}`, target: tagNodeId, kind: "tag" });
      }
    }
    if (item.categoryId && categoryIds.has(`category:${item.categoryId}`)) {
      edges.push({
        id: `category-${item.id}-${item.categoryId}`,
        source: `knowledge:${item.id}`,
        target: `category:${item.categoryId}`,
        kind: "category",
      });
    }
  }
  for (const memory of memories) {
    if (memory.categoryId && categoryIds.has(`category:${memory.categoryId}`)) {
      edges.push({
        id: `memory-${memory.id}-${memory.categoryId}`,
        source: `memory:${memory.id}`,
        target: `category:${memory.categoryId}`,
        kind: "memory",
      });
    }
  }

  const knowledgeIds = new Set(knowledge.map((item) => item.id));
  const relationEdges = buildRelationEdges(relations, knowledgeIds);
  const pendingRelations = relationEdges.filter((edge) => edge.status === "pending").length;

  // 孤立知识：没有任何标签、分类或关系连线（真实计算，用于提示补全结构）
  const linkedNodes = new Set<string>();
  for (const edge of edges) {
    linkedNodes.add(edge.source);
    linkedNodes.add(edge.target);
  }
  for (const edge of relationEdges) {
    linkedNodes.add(edge.source);
    linkedNodes.add(edge.target);
  }
  const orphans = knowledge
    .filter((item) => !linkedNodes.has(`knowledge:${item.id}`))
    .map((item) => ({ id: item.id, title: item.title }))
    .slice(0, 20);

  // 按分类聚簇：≥300 节点时前端可折叠为簇，避免一次性绘制全部知识节点
  const clusters = categories
    .map((category) => {
      const memberIds = knowledge.filter((item) => item.categoryId === category.id).map((item) => item.id);
      return {
        id: `cluster:${category.id}`,
        categoryId: category.id,
        label: category.name,
        color: category.color,
        count: memberIds.length,
        memberIds,
      };
    })
    .filter((cluster) => cluster.count > 0);

  return (
    <GraphCanvas
      nodes={nodes}
      edges={edges}
      relationEdges={relationEdges}
      orphans={orphans}
      clusters={clusters}
      viewKnowledge={knowledge.map((item) => ({ id: item.id, title: item.title }))}
      stats={{
        knowledge: knowledge.length,
        tags: tags.filter((tag) => tag._count.knowledge > 0).length,
        categories: categories.length,
        memories: memories.length,
        relations: relationEdges.length,
        pendingRelations,
      }}
    />
  );
}
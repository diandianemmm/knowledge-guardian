import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { MemoryWorkspace } from "@/components/memories/memory-workspace";

export const dynamic = "force-dynamic";

export default async function MemoriesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const rawQ = params.q;
  const rawStatus = params.status;
  const q = (Array.isArray(rawQ) ? rawQ[0] : rawQ) || "";
  const status = (Array.isArray(rawStatus) ? rawStatus[0] : rawStatus) || "all";
  const since7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const where = {
    userId: user.id,
    ...(status === "active" || status === "archived" ? { status } : {}),
    ...(status === "pending" ? { confirmedByUser: false } : {}),
    ...(q ? { OR: [{ title: { contains: q } }, { content: { contains: q } }] } : {}),
  };

  const [memories, categories, byStatus, pending, total, recent7, categoryUsage] = await Promise.all([
    prisma.memory.findMany({
      where,
      orderBy: [{ importance: "desc" }, { updatedAt: "desc" }],
      take: 60,
      include: { category: true },
    }),
    prisma.knowledgeCategory.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.memory.groupBy({
      by: ["status"],
      where: { userId: user.id },
      _count: { _all: true },
    }),
    prisma.memory.count({ where: { userId: user.id, confirmedByUser: false } }),
    prisma.memory.count({ where: { userId: user.id } }),
    prisma.memory.count({ where: { userId: user.id, createdAt: { gte: since7 } } }),
    prisma.knowledge.groupBy({
      by: ["categoryId"],
      where: { userId: user.id, deletedAt: null, categoryId: { not: null } },
      _count: { _all: true },
    }),
  ]);

  const categoryKnowledge = new Map<string, number>();
  for (const row of categoryUsage) {
    if (row.categoryId) categoryKnowledge.set(row.categoryId, row._count._all);
  }

  const statusCounts = Object.fromEntries(byStatus.map((row) => [row.status, row._count._all]));

  return (
    <MemoryWorkspace
      items={memories.map((memory) => ({
        id: memory.id,
        title: memory.title,
        content: memory.content,
        importance: memory.importance,
        status: memory.status,
        origin: memory.origin,
        confirmedByUser: memory.confirmedByUser,
        confidence: memory.confidence,
        usageCount: memory.usageCount,
        source: memory.source,
        updatedAt: memory.updatedAt.toISOString(),
        createdAt: memory.createdAt.toISOString(),
        category: memory.category ? { id: memory.category.id, name: memory.category.name } : null,
        relatedKnowledge: memory.categoryId ? (categoryKnowledge.get(memory.categoryId) ?? 0) : 0,
      }))}
      categories={categories}
      initialQ={q}
      initialStatus={status}
      stats={{
        total,
        active: statusCounts.active ?? 0,
        archived: statusCounts.archived ?? 0,
        pending,
        recent7,
        categoriesUsed: categories.length,
      }}
    />
  );
}
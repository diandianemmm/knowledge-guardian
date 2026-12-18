import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { TaxonomyWorkspace } from "@/components/taxonomy/taxonomy-workspace";

export const dynamic = "force-dynamic";

export default async function TaxonomyPage() {
  const user = await requireUser();

  const [categories, tags] = await Promise.all([
    prisma.knowledgeCategory.findMany({
      where: { userId: user.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        _count: { select: { knowledge: true, links: true, memories: true } },
      },
    }),
    prisma.tag.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      include: { _count: { select: { knowledge: true } } },
    }),
  ]);

  return (
    <TaxonomyWorkspace
      categories={categories.map((category) => ({
        id: category.id,
        name: category.name,
        color: category.color,
        parentId: category.parentId,
        counts: {
          knowledge: category._count.knowledge,
          links: category._count.links,
          memories: category._count.memories,
        },
      }))}
      tags={tags.map((tag) => ({
        id: tag.id,
        name: tag.name,
        color: tag.color,
        usage: tag._count.knowledge,
      }))}
    />
  );
}
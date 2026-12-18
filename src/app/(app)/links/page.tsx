import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { LinksWorkspace } from "@/components/links/links-workspace";

export const dynamic = "force-dynamic";

export default async function LinksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const rawQ = params.q;
  const q = (Array.isArray(rawQ) ? rawQ[0] : rawQ) || "";
  const favorite = (Array.isArray(params.favorite) ? params.favorite[0] : params.favorite) === "1";

  const [links, categories, total, favorites] = await Promise.all([
    prisma.link.findMany({
      where: {
        userId: user.id,
        isArchived: false,
        ...(favorite ? { isFavorite: true } : {}),
        ...(q
          ? {
              OR: [
                { title: { contains: q } },
                { description: { contains: q } },
                { note: { contains: q } },
                { url: { contains: q } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: { category: true },
    }),
    prisma.knowledgeCategory.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.link.count({ where: { userId: user.id, isArchived: false } }),
    prisma.link.count({ where: { userId: user.id, isFavorite: true, isArchived: false } }),
  ]);

  return (
    <LinksWorkspace
      items={links.map((link) => ({
        id: link.id,
        url: link.url,
        title: link.title,
        description: link.description,
        domain: link.domain,
        note: link.note,
        previewImage: link.previewImage,
        isFavorite: link.isFavorite,
        fetchStatus: link.fetchStatus,
        fetchError: link.fetchError,
        createdAt: link.createdAt.toISOString(),
        category: link.category ? { id: link.category.id, name: link.category.name } : null,
      }))}
      categories={categories}
      total={total}
      favorites={favorites}
      initial={{ q, favorite }}
    />
  );
}
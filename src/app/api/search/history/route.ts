import { api, ok } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";

/** 搜索历史：只读用户自己的记录，可一键清空 */
export async function GET() {
  return api(async () => {
    const user = await requireApiUser();
    const rows = await prisma.searchQuery.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, query: true, mode: true, resultCount: true, createdAt: true },
    });
    return ok({ items: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })) });
  });
}

export async function DELETE() {
  return api(async () => {
    const user = await requireApiUser();
    const result = await prisma.searchQuery.deleteMany({ where: { userId: user.id } });
    return ok({ deleted: result.count });
  });
}
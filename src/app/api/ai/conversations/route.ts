import { api, ok } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";

/** 会话列表：按最近更新排序，含消息数与模型名（真实查询） */
export async function GET() {
  return api(async () => {
    const user = await requireApiUser();
    const rows = await prisma.aIConversation.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      take: 40,
      select: {
        id: true,
        title: true,
        updatedAt: true,
        model: { select: { name: true } },
        _count: { select: { messages: true } },
      },
    });
    return ok({
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        updatedAt: row.updatedAt.toISOString(),
        messageCount: row._count.messages,
        modelName: row.model?.name ?? "",
      })),
    });
  });
}

import { api, ok, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const conversation = await prisma.aIConversation.findFirst({
      where: { id, userId: user.id },
      select: {
        id: true,
        title: true,
        updatedAt: true,
        messages: {
          orderBy: { createdAt: "asc" },
          take: 200,
          select: { id: true, role: true, content: true, citations: true, createdAt: true },
        },
      },
    });
    if (!conversation) throw new ApiError(404, "会话不存在或无权访问");
    return ok({
      id: conversation.id,
      title: conversation.title,
      updatedAt: conversation.updatedAt.toISOString(),
      messages: conversation.messages.map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        citations: message.citations,
        createdAt: message.createdAt.toISOString(),
      })),
    });
  });
}

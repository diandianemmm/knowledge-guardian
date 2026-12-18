import { api, ok, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";

// 删除前的影响范围：被多少会话绑定、多少调用记录、是否仍是默认模型
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const model = await prisma.aIModel.findFirst({ where: { id, userId: user.id }, select: { id: true } });
    if (!model) throw new ApiError(404, "模型不存在或无权访问");

    const [conversations, usages, settings] = await Promise.all([
      prisma.aIConversation.count({ where: { userId: user.id, modelId: id } }),
      prisma.aIUsage.count({ where: { userId: user.id, modelId: id } }),
      prisma.userSetting.findUnique({ where: { userId: user.id }, select: { defaultModelId: true } }),
    ]);

    return ok({
      conversations,
      usages,
      isDefault: settings?.defaultModelId === id,
    });
  });
}
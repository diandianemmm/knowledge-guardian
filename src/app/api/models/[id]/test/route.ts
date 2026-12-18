import { api, ok, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { chatComplete, recordUsage } from "@/lib/ai";
import { recordAudit } from "@/lib/audit";
import { assertModelEndpoint } from "@/lib/outbound";
import { enforce, withAiConcurrency } from "@/lib/guards";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "model-test", { userId: user.id });
    const { id } = await ctx.params;
    const model = await prisma.aIModel.findFirst({
      where: { id, userId: user.id },
      include: { provider: true },
    });
    if (!model) throw new ApiError(404, "模型不存在或无权访问");
    const provider = model.provider;
    if (!provider) throw new ApiError(400, "该模型缺少服务商配置，请重新保存");

    // 防御历史数据：修复前可能已存过内网地址，发请求前再校验一次
    await assertModelEndpoint(provider.baseUrl);

    let apiKey = "";
    try {
      apiKey = decryptSecret(provider.apiKeyEnc);
    } catch {
      throw new ApiError(400, "API Key 解密失败，请重新保存该模型的密钥");
    }

    try {
      const result = await withAiConcurrency(user.id, () =>
        chatComplete({
          baseUrl: provider.baseUrl,
          apiKey,
          modelId: model.modelId,
          messages: [
            { role: "system", content: "你是连通性检测助手，只回答 OK。" },
            { role: "user", content: "请回复 OK 表示连通。" },
          ],
          temperature: 0,
          maxTokens: 16,
          timeoutMs: 20_000,
        }),
      );

      await prisma.aIModel.update({
        where: { id },
        data: { status: "connected", lastError: "", lastCheckedAt: new Date() },
      });
      await recordUsage({
        userId: user.id,
        modelId: id,
        operation: "test",
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        latencyMs: result.latencyMs,
        success: true,
      });
      await recordAudit({
        userId: user.id,
        action: "model.test",
        objectType: "ai_model",
        objectId: id,
        summary: `模型「${model.name}」连接成功（${result.latencyMs}ms）`,
      });

      return ok({
        status: "connected",
        latencyMs: result.latencyMs,
        sample: result.content.slice(0, 120),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "连接测试失败";
      await prisma.aIModel.update({
        where: { id },
        data: { status: "failed", lastError: message.slice(0, 300), lastCheckedAt: new Date() },
      });
      await recordUsage({
        userId: user.id,
        modelId: id,
        operation: "test",
        success: false,
        error: message,
      });
      await recordAudit({
        userId: user.id,
        action: "model.test",
        objectType: "ai_model",
        objectId: id,
        result: "failure",
        summary: `模型「${model.name}」连接失败：${message.slice(0, 200)}`,
      });
      throw new ApiError(502, message);
    }
  });
}
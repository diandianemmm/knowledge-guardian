import { api, ok, readJson, str, bool, int } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { encryptSecret, last4 } from "@/lib/crypto";
import { recordAudit } from "@/lib/audit";
import { assertModelEndpoint } from "@/lib/outbound";

export async function GET() {
  return api(async () => {
    const user = await requireApiUser();
    const models = await prisma.aIModel.findMany({
      where: { userId: user.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      include: { provider: { select: { id: true, name: true, baseUrl: true, apiKeyTail: true } } },
    });
    return ok({
      items: models.map((model) => ({
        id: model.id,
        name: model.name,
        service: model.service,
        modelId: model.modelId,
        purpose: model.purpose,
        isDefault: model.isDefault,
        status: model.status,
        lastError: model.lastError,
        lastCheckedAt: model.lastCheckedAt,
        temperature: model.temperature,
        maxTokens: model.maxTokens,
        providerName: model.provider?.name ?? "",
        baseUrl: model.provider?.baseUrl ?? "",
        keyTail: model.provider?.apiKeyTail ? last4(model.provider.apiKeyTail) : "",
      })),
    });
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await readJson<{
      name?: string;
      service?: string;
      baseUrl?: string;
      modelId?: string;
      apiKey?: string;
      purpose?: string;
      isDefault?: boolean;
      temperature?: number;
      maxTokens?: number;
    }>(request);

    const name = str(body.name, "模型名称", { required: true, max: 60 });
    const baseUrlRaw = str(body.baseUrl, "API 地址", { required: true, max: 300 });
    // P0 修复：保存前拦截本机 / 内网 / 云元数据地址（含域名解析到内网的情况）
    const endpoint = await assertModelEndpoint(baseUrlRaw);
    const baseUrl = endpoint.url.toString().replace(/\/+$/, "");
    const modelId = str(body.modelId, "模型 ID", { required: true, max: 120 });
    const apiKey = str(body.apiKey, "API Key", { required: true, min: 6, max: 500 });
    const service = str(body.service, "服务商", { max: 40 }) || "openai-compatible";
    const isDefault = bool(body.isDefault, false);

    const provider = await prisma.aIProvider.create({
      data: {
        userId: user.id,
        name: service,
        baseUrl,
        apiKeyEnc: encryptSecret(apiKey),
        apiKeyTail: last4(apiKey),
      },
    });

    if (isDefault) {
      await prisma.aIModel.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
    }

    const model = await prisma.aIModel.create({
      data: {
        userId: user.id,
        providerId: provider.id,
        name,
        service,
        modelId,
        purpose: str(body.purpose, "用途", { max: 40 }) || "通用问答",
        isDefault,
        temperature: Math.min(2, Math.max(0, Number(body.temperature ?? 0.3))),
        maxTokens: int(body.maxTokens, 1200, 128, 8000),
      },
    });

    await recordAudit({
      userId: user.id,
      action: "model.create",
      objectType: "ai_model",
      objectId: model.id,
      summary: `添加 AI 模型「${name}」（服务商：${service}，端点：${baseUrl}）`,
    });

    return ok({ id: model.id });
  });
}
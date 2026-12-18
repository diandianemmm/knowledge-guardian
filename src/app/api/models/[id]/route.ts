import { api, ok, readJson, str, bool, int, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { encryptSecret, last4 } from "@/lib/crypto";
import { recordAudit } from "@/lib/audit";
import { assertModelEndpoint } from "@/lib/outbound";

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.aIModel.findFirst({
      where: { id, userId: user.id },
      include: { provider: true },
    });
    if (!existing) throw new ApiError(404, "模型不存在或无权访问");

    const body = await readJson<{
      name?: string;
      modelId?: string;
      baseUrl?: string;
      apiKey?: string;
      purpose?: string;
      isDefault?: boolean;
      temperature?: number;
      maxTokens?: number;
    }>(request);

    const data: Record<string, unknown> = {};
    if (body.name !== undefined) data.name = str(body.name, "模型名称", { required: true, max: 60 });
    if (body.modelId !== undefined) data.modelId = str(body.modelId, "模型 ID", { required: true, max: 120 });
    if (body.purpose !== undefined) data.purpose = str(body.purpose, "用途", { max: 40 });
    if (body.temperature !== undefined) data.temperature = Math.min(2, Math.max(0, Number(body.temperature)));
    if (body.maxTokens !== undefined) data.maxTokens = int(body.maxTokens, 1200, 128, 8000);
    if (body.isDefault !== undefined) {
      data.isDefault = bool(body.isDefault);
      if (data.isDefault) {
        await prisma.aIModel.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
      }
    }
    if (body.apiKey) {
      data.status = "unverified";
      data.lastError = "";
    }

    const updated = await prisma.aIModel.update({ where: { id }, data });

    if (existing.provider) {
      const providerData: Record<string, unknown> = {};
      if (body.baseUrl !== undefined) {
        const raw = str(body.baseUrl, "API 地址", { required: true, max: 300 });
        // P0 修复：修改地址同样走出口安全校验，避免绕过创建时的拦截
        const endpoint = await assertModelEndpoint(raw);
        providerData.baseUrl = endpoint.url.toString().replace(/\/+$/, "");
        data.status = "unverified";
      }
      if (body.apiKey) {
        providerData.apiKeyEnc = encryptSecret(body.apiKey);
        providerData.apiKeyTail = last4(body.apiKey);
      }
      if (Object.keys(providerData).length > 0) {
        await prisma.aIProvider.update({ where: { id: existing.provider.id }, data: providerData });
      }
    }

    await recordAudit({
      userId: user.id,
      action: "model.update",
      objectType: "ai_model",
      objectId: id,
      summary: `修改 AI 模型「${updated.name}」${body.apiKey ? "（已更新密钥）" : ""}`,
    });

    return ok({ id: updated.id });
  });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const existing = await prisma.aIModel.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw new ApiError(404, "模型不存在或无权访问");

    await prisma.aIModel.delete({ where: { id } });
    if (existing.providerId) {
      const remaining = await prisma.aIModel.count({ where: { providerId: existing.providerId } });
      if (remaining === 0) {
        await prisma.aIProvider.delete({ where: { id: existing.providerId } }).catch(() => undefined);
      }
    }

    await recordAudit({
      userId: user.id,
      action: "model.delete",
      objectType: "ai_model",
      objectId: id,
      summary: `删除 AI 模型「${existing.name}」`,
    });
    return ok({ id, deleted: true });
  });
}
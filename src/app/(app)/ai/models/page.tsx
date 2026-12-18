import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ModelManager } from "@/components/ai/model-manager";
import { EmbeddingPanel } from "@/components/ai/embedding-panel";
import { indexStatus } from "@/lib/indexer";

export const dynamic = "force-dynamic";

export default async function ModelsPage() {
  const user = await requireUser();

  const [models, settings, index] = await Promise.all([
    prisma.aIModel.findMany({
      where: { userId: user.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      include: { provider: true },
    }),
    prisma.userSetting.findUnique({ where: { userId: user.id } }),
    indexStatus(user.id),
  ]);

  return (
    <div className="space-y-4">
      <EmbeddingPanel
        initial={{
          knowledgeCount: index.knowledgeCount,
          chunkCount: index.chunkCount,
          embeddedCount: index.embeddedCount,
          model: index.model,
          providerKind: index.providerKind,
          indexVersion: index.indexVersion,
          stale: index.stale,
          staleCount: index.staleCount,
          dim: index.dim,
          lastTask: index.lastTask
            ? {
                id: index.lastTask.id,
                action: index.lastTask.action,
                status: index.lastTask.status,
                total: index.lastTask.total,
                done: index.lastTask.done,
                embedded: index.lastTask.embedded,
                model: index.lastTask.model,
                error: index.lastTask.error,
                createdAt: index.lastTask.createdAt.toISOString(),
              }
            : null,
        }}
      />
      <ModelManager
      models={models.map((model) => ({
        id: model.id,
        name: model.name,
        modelId: model.modelId,
        providerName: model.provider?.name ?? "",
        baseUrl: model.provider?.baseUrl ?? "",
        keyTail: model.provider?.apiKeyTail ?? "",
        purpose: model.purpose,
        status: model.status,
        lastError: model.lastError,
        lastCheckedAt: model.lastCheckedAt ? model.lastCheckedAt.toISOString() : null,
        isDefault: model.isDefault,
        temperature: model.temperature,
        maxTokens: model.maxTokens,
      }))}
        defaultModelId={settings?.defaultModelId ?? ""}
      />
    </div>
  );
}
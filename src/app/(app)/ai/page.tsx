import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { AIWorkspace } from "@/components/ai/ai-workspace";
import { AI_PURPOSES } from "@/lib/constants";

export const dynamic = "force-dynamic";

/** 示例问题：优先用当前账户真实知识的标题与标签，没有内容时给产品级引导 */
function buildSamples(
  knowledge: { title: string }[],
  tags: { name: string }[],
): string[] {
  const first = knowledge[0]?.title;
  const second = knowledge[1]?.title;
  const samples: string[] = [];
  if (first) samples.push(`总结《${first}》的核心要点`);
  if (second) samples.push(`对比《${first}》和《${second}》的差异`);
  if (tags[0]) samples.push(`我的知识库里关于「${tags[0].name}」有哪些内容？`);
  if (samples.length < 3 && first) samples.push(`《${first}》里有哪些可以立刻执行的结论？`);
  if (samples.length < 3) samples.push("知识库里最近新增的内容有哪些共同主题？");
  return samples.slice(0, 3);
}

export default async function AIPage() {
  const user = await requireUser();

  const [models, conversations, latest, settings, recentKnowledge, tags] = await Promise.all([
    prisma.aIModel.findMany({
      where: { userId: user.id },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      include: { provider: true },
    }),
    prisma.aIConversation.findMany({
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
    }),
    prisma.aIConversation.findFirst({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        messages: {
          orderBy: { createdAt: "asc" },
          take: 200,
          select: { id: true, role: true, content: true, citations: true, createdAt: true },
        },
      },
    }),
    prisma.userSetting.findUnique({ where: { userId: user.id } }),
    prisma.knowledge.findMany({
      where: { userId: user.id, deletedAt: null },
      orderBy: { updatedAt: "desc" },
      take: 2,
      select: { title: true },
    }),
    prisma.tag.findMany({ where: { userId: user.id }, take: 3, select: { name: true } }),
  ]);

  return (
    <AIWorkspace
      models={models.map((model) => ({
        id: model.id,
        name: model.name,
        modelId: model.modelId,
        purpose: model.purpose,
        isDefault: model.isDefault,
        status: model.status,
        lastError: model.lastError,
        lastCheckedAt: model.lastCheckedAt ? model.lastCheckedAt.toISOString() : null,
        temperature: model.temperature,
        maxTokens: model.maxTokens,
        providerName: model.provider?.name ?? "",
        baseUrl: model.provider?.baseUrl ?? "",
        keyTail: model.provider?.apiKeyTail ?? "",
      }))}
      conversations={conversations.map((conversation) => ({
        id: conversation.id,
        title: conversation.title,
        updatedAt: conversation.updatedAt.toISOString(),
        messageCount: conversation._count.messages,
        modelName: conversation.model?.name ?? "",
      }))}
      initialConversationId={latest?.id ?? ""}
      initialMessages={(latest?.messages ?? []).map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        citations: message.citations,
        createdAt: message.createdAt.toISOString(),
      }))}
      samples={buildSamples(recentKnowledge, tags)}
      defaultModelId={settings?.defaultModelId ?? ""}
      purposes={AI_PURPOSES}
    />
  );
}
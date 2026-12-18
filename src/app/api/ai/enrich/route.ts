import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { requireApiUser } from "@/lib/auth";
import {
  extractKeywords,
  generateOutline,
  suggestTags,
  summarizeKnowledge,
  translateKnowledge,
} from "@/lib/ai";
import { recordAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { enforce, withAiConcurrency } from "@/lib/guards";

const ACTIONS = ["summary", "keywords", "outline", "translate", "suggest-tags"] as const;
type Action = (typeof ACTIONS)[number];

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "ai-enrich", { userId: user.id });
    const body = await readJson<{
      knowledgeId?: string;
      action?: string;
      modelId?: string;
      target?: string;
    }>(request);
    const knowledgeId = str(body.knowledgeId, "知识 ID", { required: true, max: 60 });
    const action = str(body.action, "操作", { required: true }) as Action;
    if (!ACTIONS.includes(action)) throw new ApiError(400, "不支持的整理操作");

    if (action === "summary") {
      const result = await withAiConcurrency(user.id, () =>
        summarizeKnowledge(user.id, knowledgeId, body.modelId),
      );
      await recordAudit({
        userId: user.id,
        action: "ai.summary",
        objectType: "knowledge",
        objectId: knowledgeId,
        summary: `AI 生成摘要（${result.model}），待用户确认后保存`,
      });
      return ok({ action, summary: result.summary, model: result.model });
    }

    if (action === "outline") {
      const result = await withAiConcurrency(user.id, () =>
        generateOutline(user.id, knowledgeId, body.modelId),
      );
      await recordAudit({
        userId: user.id,
        action: "ai.outline",
        objectType: "knowledge",
        objectId: knowledgeId,
        summary: `AI 生成大纲（${result.model}），待用户确认后插入`,
      });
      return ok({ action, outline: result.outline, model: result.model });
    }

    if (action === "translate") {
      const target = body.target === "zh" || body.target === "en" ? body.target : "auto";
      const result = await withAiConcurrency(user.id, () =>
        translateKnowledge(user.id, knowledgeId, target, body.modelId),
      );
      await recordAudit({
        userId: user.id,
        action: "ai.translate",
        objectType: "knowledge",
        objectId: knowledgeId,
        summary: `AI 生成${result.direction === "en" ? "英译" : "中译"}（${result.model}），待用户确认后替换`,
      });
      return ok({
        action,
        translation: result.translation,
        direction: result.direction,
        sourceChars: result.sourceChars,
        model: result.model,
      });
    }

    if (action === "suggest-tags") {
      const result = await withAiConcurrency(user.id, () =>
        suggestTags(user.id, knowledgeId, body.modelId),
      );
      await recordAudit({
        userId: user.id,
        action: "ai.suggest-tags",
        objectType: "knowledge",
        objectId: knowledgeId,
        summary: `AI 推荐标签（${result.model}）：${result.suggestions.map((item) => item.name).join("、")}，待用户逐条确认`,
      });
      return ok({ action, suggestions: result.suggestions, model: result.model });
    }

    const result = await withAiConcurrency(user.id, () =>
      extractKeywords(user.id, knowledgeId, body.modelId),
    );
    await recordAudit({
      userId: user.id,
      action: "ai.keywords",
      objectType: "knowledge",
      objectId: knowledgeId,
      summary: `AI 提取关键词（${result.model}）：${result.keywords.join("、")}`,
    });

    const knowledge = await prisma.knowledge.findFirst({
      where: { id: knowledgeId, userId: user.id },
      include: { tags: { include: { tag: true } } },
    });

    return ok({
      action,
      keywords: result.keywords,
      model: result.model,
      existingTags: knowledge?.tags.map((entry) => entry.tag.name) ?? [],
    });
  });
}
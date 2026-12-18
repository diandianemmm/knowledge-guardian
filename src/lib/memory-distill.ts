import { prisma } from "./db";
import { ApiError } from "./http";
import { chatComplete, recordUsage, resolveModel } from "./ai";
import { logger, errorFields } from "./core/logger";
import { UNTRUSTED_POLICY, wrapUntrusted } from "./prompt-safety";

/**
 * 3.0 · 长期记忆提炼
 *
 * 约束（来自 3.0 需求）：
 *  - AI 提炼的记忆一律 `pending`，必须用户确认才进入检索范围；
 *  - 置信度是模型自评，仅作排序参考，页面必须标明"未经核验"；
 *  - 只提炼稳定偏好/长期事实，不把一次性上下文写成事实。
 */

const DISTILL_SYSTEM = `你是个人知识库的长期记忆提炼器。从给定内容中只提取「稳定、可复用、长期有效」的信息：
- 用户偏好、工作习惯、长期目标、项目背景、明确规则、重要事实；
- 忽略一次性任务、临时上下文、情绪化表达、未确认的猜测。
输出严格的 JSON 数组（不要 markdown 代码块、不要解释），每项：
{"title":"不超过 40 字","content":"不超过 300 字，可独立理解","importance":1-5,"confidence":0-100}
最多 5 项；没有可提炼内容时输出 []。confidence 表示该信息在原文中被明确陈述的程度，不要虚高。

${UNTRUSTED_POLICY}`;

export type DistillResult = {
  created: { id: string; title: string; confidence: number }[];
  skipped: number;
  model: string;
};

function parseCandidates(raw: string): unknown[] {
  const text = raw.replace(/```json/gi, "```").replace(/```/g, "").trim();
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export async function distillMemories(
  userId: string,
  input: { knowledgeId?: string; text?: string; limit?: number },
): Promise<DistillResult> {
  let sourceText = (input.text || "").trim();
  let sourceType = "text";
  let sourceId = "";

  if (input.knowledgeId) {
    const knowledge = await prisma.knowledge.findFirst({
      where: { id: input.knowledgeId, userId, deletedAt: null },
      select: { id: true, title: true, content: true, summary: true },
    });
    if (!knowledge) throw new ApiError(404, "知识不存在或无权访问");
    sourceText = `${knowledge.title}\n\n${knowledge.content || knowledge.summary || ""}`;
    sourceType = "knowledge";
    sourceId = knowledge.id;
  }

  if (!sourceText) throw new ApiError(400, "没有可提炼的内容：请提供 knowledgeId 或 text");
  if (sourceText.length > 8000) sourceText = sourceText.slice(0, 8000);

  const model = await resolveModel(userId);
  const limit = Math.min(Math.max(input.limit ?? 5, 1), 5);
  const startedAt = Date.now();

  let content = "";
  let promptTokens = 0;
  let completionTokens = 0;
  try {
    const response = await chatComplete({
      baseUrl: model.baseUrl,
      apiKey: model.apiKey,
      modelId: model.modelId,
      temperature: 0.2,
      maxTokens: 900,
      messages: [
        { role: "system", content: DISTILL_SYSTEM },
        { role: "user", content: wrapUntrusted(sourceText, { label: "待提炼知识", maxChars: 8000 }) },
      ],
    });
    content = response.content;
    promptTokens = response.promptTokens;
    completionTokens = response.completionTokens;
  } catch (error) {
    await recordUsage({
      userId,
      modelId: model.source === "user" ? model.id : null,
      operation: "memory.distill",
      latencyMs: Date.now() - startedAt,
      success: false,
      error: (error as Error).message,
    });
    throw error;
  }

  await recordUsage({
    userId,
    modelId: model.source === "user" ? model.id : null,
    operation: "memory.distill",
    promptTokens,
    completionTokens,
    latencyMs: Date.now() - startedAt,
    success: true,
  });

  const candidates = parseCandidates(content);
  const created: DistillResult["created"] = [];
  let skipped = 0;

  for (const raw of candidates.slice(0, limit)) {
    const item = raw as { title?: unknown; content?: unknown; importance?: unknown; confidence?: unknown };
    const title = typeof item.title === "string" ? item.title.trim().slice(0, 200) : "";
    const body = typeof item.content === "string" ? item.content.trim().slice(0, 5000) : "";
    if (!title || !body) {
      skipped += 1;
      continue;
    }
    const memory = await prisma.memory.create({
      data: {
        userId,
        title,
        content: body,
        importance: clamp(item.importance, 1, 5, 3),
        confidence: clamp(item.confidence, 30, 85, 60),
        status: "pending",
        origin: "ai_assisted",
        confirmedByUser: false,
        sourceType,
        sourceId,
        source: `AI 提炼（${model.name}）`,
      },
    });
    created.push({ id: memory.id, title: memory.title, confidence: memory.confidence });
  }

  logger.info("memory.distill.done", { userId, sourceType, created: created.length, skipped });
  return { created, skipped, model: model.name };
}

export function attachEvidence(userId: string, memoryId: string) {
  return prisma.memory.findFirst({ where: { id: memoryId, userId } });
}

export function logDistillFailure(userId: string, error: unknown) {
  logger.error("memory.distill.failed", { userId, ...errorFields(error) });
}
import { api, ok, ApiError } from "@/lib/http";
import { requireApiUser } from "@/lib/auth";
import { answerWithKnowledge } from "@/lib/ai";
import { recordAudit } from "@/lib/audit";
import { enforce, withAiConcurrency } from "@/lib/guards";
import { parseJson, z } from "@/lib/core/validate";

const chatSchema = z.object({
  question: z.string({ error: "不能为空" }).trim().min(1, "不能为空").max(2000, "最多 2000 字"),
  conversationId: z.string().max(64).optional(),
  modelId: z.string().max(64).optional(),
});

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    // AI 调用按用户限额，超限不进入模型请求、不计费
    await enforce(request, "ai-chat", { userId: user.id });

    // 并发闸门：同一用户同时进行中的 AI 请求不超过 2 个
    return await withAiConcurrency(user.id, async () => {
      const body = await parseJson(request, chatSchema, "问答");
      const question = body.question;

      const result = await answerWithKnowledge({
        userId: user.id,
        question,
        conversationId: body.conversationId,
        modelId: body.modelId,
      });

      await recordAudit({
        userId: user.id,
        action: "ai.chat",
        objectType: "ai_conversation",
        objectId: result.conversationId,
        result: result.degraded ? "failure" : "success",
        summary: `知识问答：${question.slice(0, 60)}（引用 ${result.citations.length} 条${
          result.degraded ? "，未接入模型" : ""
        }）`,
      });

      if (!result.degraded && !result.model) throw new ApiError(500, "模型调用异常");

      return ok(result);
    });
  });
}
import { api, ok } from "@/lib/http";
import { requireApiUser } from "@/lib/auth";
import { enforce, withAiConcurrency } from "@/lib/guards";
import { distillMemories } from "@/lib/memory-distill";
import { recordAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { parseJson, z } from "@/lib/core/validate";

const distillSchema = z.object({
  knowledgeId: z.string().max(64).optional(),
  text: z.string().max(20_000, "最多 20000 字").optional(),
  limit: z.coerce.number().int().min(1).max(5).optional(),
});

/** 3.0 · 从知识或文本提炼长期记忆候选：全部落为 pending，需用户确认 */
export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "ai-chat", { userId: user.id });

    const body = await parseJson(request, distillSchema, "提炼参数");

    return await withAiConcurrency(user.id, async () => {
      const result = await distillMemories(user.id, body);
      await recordAudit({
        userId: user.id,
        action: "memory.distill",
        objectType: "memory",
        objectId: result.created.map((item) => item.id).join(",").slice(0, 60),
        summary: `AI 提炼 ${result.created.length} 条待确认记忆（模型：${result.model}）`,
      });
      await notify(user.id, {
        kind: "ai",
        title: "记忆提炼完成",
        body: `生成 ${result.created.length} 条待确认记忆（模型：${result.model}），确认后才进入长期记忆`,
        href: "/memories",
      });
      return ok(result);
    });
  });
}
import { api, ok } from "@/lib/http";
import { requireApiUser } from "@/lib/auth";
import { enforce } from "@/lib/guards";
import { hybridKnowledge } from "@/lib/retrieval";
import { parseJson, z } from "@/lib/core/validate";

const retrieveSchema = z.object({
  question: z.string({ error: "不能为空" }).trim().min(1, "不能为空").max(2000, "最多 2000 字"),
  limit: z.coerce.number().int().min(1).max(20).optional(),
});

/** 3.0 · 检索调试/演示接口：返回真实召回片段、排名来源与检索模式 */
export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "ai-chat", { userId: user.id });

    const body = await parseJson(request, retrieveSchema, "检索参数");
    const limit = body.limit ?? 8;

    const result = await hybridKnowledge(user.id, body.question, limit);
    return ok({ question: body.question, limit, ...result });
  });
}
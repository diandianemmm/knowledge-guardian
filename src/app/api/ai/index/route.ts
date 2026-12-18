import { api, ok } from "@/lib/http";
import { requireApiUser } from "@/lib/auth";
import { enforce, withAiConcurrency } from "@/lib/guards";
import { clearIndex, indexStatus, rebuildIndex } from "@/lib/indexer";
import { enqueueIndexTask, queueDepth } from "@/lib/index-queue";
import { recordAudit } from "@/lib/audit";
import { parseJson, z } from "@/lib/core/validate";

const indexSchema = z.object({
  action: z.enum(["rebuild", "index", "clear", "queue"]).optional(),
  knowledgeId: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(20).optional(),
});

export async function GET() {
  return api(async () => {
    const user = await requireApiUser();
    return ok({ ...(await indexStatus(user.id)), queueDepth: queueDepth() });
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "ai-chat", { userId: user.id });

    const body = await parseJson(request, indexSchema, "索引参数");
    const action = body.action ?? "rebuild";

    // P2-5：入队后立即返回 taskId，实际处理由进程内单并发 worker 推进
    if (action === "queue") {
      const task = await enqueueIndexTask(user.id, body.knowledgeId ? "index" : "rebuild", {
        knowledgeId: body.knowledgeId,
        limit: body.limit,
      });
      await recordAudit({
        userId: user.id,
        action: "ai.index.queue",
        objectType: "indexingTask",
        objectId: task.taskId,
        summary: `索引任务入队（${body.knowledgeId ? "单篇" : "批量"}），当前排队 ${task.queueDepth}`,
      });
      return ok({ action, taskId: task.taskId, queueDepth: task.queueDepth, status: await indexStatus(user.id) });
    }

    return await withAiConcurrency(user.id, async () => {
      if (action === "clear") {
        const removed = await clearIndex(user.id);
        await recordAudit({
          userId: user.id,
          action: "ai.index.clear",
          objectType: "index",
          result: "success",
          summary: `清空检索索引：移除 ${removed.count} 个分块`,
        });
        return ok({ action, removedChunks: removed.count, status: await indexStatus(user.id) });
      }

      const summary = await rebuildIndex(user.id, {
        knowledgeId: action === "index" ? body.knowledgeId : undefined,
        limit: body.limit,
      });
      await recordAudit({
        userId: user.id,
        action: action === "index" ? "ai.index.one" : "ai.index.rebuild",
        objectType: "index",
        objectId: body.knowledgeId || "",
        result: summary.failures.length > 0 ? "failure" : "success",
        summary: `索引完成：文档 ${summary.docs}，分块 ${summary.chunks}，向量 ${summary.embedded}`,
      });
      return ok({ action, summary, status: await indexStatus(user.id) });
    });
  });
}
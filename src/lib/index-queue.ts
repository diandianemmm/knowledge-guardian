import { prisma } from "./db";
import { rebuildIndex } from "./indexer";
import { logger } from "./core/logger";
import { notify } from "./notify";

/**
 * 3.0.2 P2-5 · 进程内索引队列（单并发 + 失败重试一次）
 *
 * 边界（如实）：
 * - 队列只在当前进程内有效，多实例部署需要外部队列（Redis/BullMQ 等），本实现不做分布式锁；
 * - 任务记录写入 IndexingTask（status: queued | running | done | failed），供 GET /api/ai/index 查询；
 * - 重试一次仍失败则标记 failed 并写入错误摘要，不伪造成功。
 */

type Job = {
  taskId: string;
  userId: string;
  action: "index" | "rebuild";
  knowledgeId?: string;
  limit?: number;
};

const queue: Job[] = [];
let running = false;

async function finish(taskId: string, data: Record<string, unknown>) {
  try {
    await prisma.indexingTask.update({ where: { id: taskId }, data });
  } catch (error) {
    logger.warn("index.queue.update.failed", { taskId, message: (error as Error).message });
  }
}

/**
 * 3.2.1 · 队列侧断点续跑
 *
 * 按 (updatedAt, id) 游标分页，单页上限仍沿用 rebuildIndex 的 20 篇调用保护，
 * 但整轮会一直翻到 nextCursor 为空，不再出现「只重建最近 20 篇」；
 * 进度逐篇写进 IndexingTask.done，重复触发重建时 skipFresh 跳过已是最新的文档（幂等重放）。
 */
async function runJobPages(job: Job) {
  const acc = {
    docs: 0,
    chunks: 0,
    embedded: 0,
    model: "",
    skipped: 0,
    total: 0,
    failures: [] as { knowledgeId: string; error: string }[],
  };
  let cursor: { updatedAt: Date; id: string } | null = null;
  let pages = 0;
  do {
    const page = await rebuildIndex(job.userId, {
      knowledgeId: job.knowledgeId,
      limit: job.limit,
      skipFresh: true,
      after: cursor,
      recordTask: false,
      onProgress: async ({ done, total }) => {
        acc.total = total;
        await finish(job.taskId, { done: Math.min(total, acc.docs + done), total });
      },
    });
    acc.docs += page.docs;
    acc.chunks += page.chunks;
    acc.embedded += page.embedded;
    acc.skipped += page.skipped;
    acc.model = page.model || acc.model;
    acc.total = page.total;
    acc.failures.push(...page.failures);
    cursor = page.nextCursor;
    pages += 1;
  } while (cursor && pages < 100);
  return { ...acc, docs: acc.docs + acc.skipped };
}

async function runQueue() {
  if (running) return;
  running = true;
  try {
    while (queue.length > 0) {
      const job = queue.shift() as Job;
      await finish(job.taskId, { status: "running" });
      let lastError = "";
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          const summary = await runJobPages(job);
          await finish(job.taskId, {
            status: "done",
            total: summary.total || summary.docs,
            done: summary.docs,
            embedded: summary.embedded,
            model: summary.model,
            error: summary.failures.length ? summary.failures.map((item) => item.error).join("; ").slice(0, 500) : "",
          });
          // 全量重建完成才提醒（单篇索引太频繁会刷屏）；一个任务只发一条
          if (job.action === "rebuild") {
            await notify(job.userId, {
              kind: "ai",
              title: "索引重建完成",
              body: `处理 ${summary.docs} 篇知识 · 生成 ${summary.embedded} 条向量${
                summary.failures.length ? ` · ${summary.failures.length} 篇失败` : ""
              }${summary.model ? `（${summary.model}）` : "（未配置 Embedding，仅分词）"}`,
              href: "/ai/models",
            });
          }
          lastError = "";
          break;
        } catch (error) {
          lastError = (error as Error).message.slice(0, 500);
          logger.warn("index.queue.attempt.failed", { taskId: job.taskId, attempt, message: lastError });
        }
      }
      if (lastError) {
        await finish(job.taskId, { status: "failed", error: lastError });
        await notify(job.userId, {
          kind: "ai",
          title: "索引任务失败",
          body: lastError.slice(0, 180),
          href: "/ai/models",
        });
      }
    }
  } finally {
    running = false;
  }
}

/** 入队：立即返回 taskId 与排队位次；实际处理在后台单并发推进 */
export async function enqueueIndexTask(
  userId: string,
  action: "index" | "rebuild",
  options: { knowledgeId?: string; limit?: number } = {},
) {
  // 入队不去重：API 契约保持「每次入队返回新 taskId + 位次」；
// 幂等由执行侧的 skipFresh 保证——重复任务会跳过已是最新的文档，不会重复嵌向量。
  const row = await prisma.indexingTask.create({
    data: {
      userId,
      knowledgeId: options.knowledgeId ?? null,
      action,
      status: "queued",
    },
  });
  queue.push({ taskId: row.id, userId, action, knowledgeId: options.knowledgeId, limit: options.limit });
  void runQueue();
  return { taskId: row.id, queueDepth: queue.length };
}

export function queueDepth() {
  return queue.length;
}

/** 查询排队中的任务（按入队顺序），供状态接口展示 */
export function queuedTaskIds() {
  return queue.map((job) => job.taskId);
}
import { prisma } from "./db";
import { BYPASS, RATE_RULES, windowStart, type RateContext, type RateScope } from "./rate-rules";
import type { RateResult } from "./rate-core";

/**
 * 3.0.2 P1-1：数据库限流存储（RATE_STORE=database 时启用）
 *
 * 计数写入 `RateLimitBucket`（主键 = 规则 key），用单条 UPSERT + RETURNING 保证并发原子性，
 * 从而让多实例/多进程共享同一条限流窗口。仅 Node 运行时可用（middleware 仍走内存 store）。
 * 数据库异常时不抛错，由 guards 回退到内存 store，并记录告警。
 */

type Row = { count: number; resetAt: Date };

export async function consumeDb(scope: RateScope, ctx: RateContext): Promise<RateResult> {
  const rule = RATE_RULES[scope];
  const now = Date.now();
  const start = windowStart(now, rule.windowMs);
  const resetAt = new Date(start + rule.windowMs);
  const limit = rule.limit;
  const nowDate = new Date(now);

  if (BYPASS) {
    return { allowed: true, limit, remaining: limit, resetAt: resetAt.getTime(), retryAfterMs: 0 };
  }

  const key = rule.key(ctx);
  const rows = (await prisma.$queryRaw`
    INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
    VALUES (${key}, 1, ${resetAt})
    ON CONFLICT("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitBucket"."resetAt" <= ${nowDate} THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= ${nowDate} THEN ${resetAt} ELSE "RateLimitBucket"."resetAt" END
    RETURNING "count", "resetAt"
  `) as Row[];

  const row = rows[0];
  const count = Number(row?.count ?? 1);
  const reset = row?.resetAt ? new Date(row.resetAt).getTime() : resetAt.getTime();
  const allowed = count <= limit;

  // 低概率清理过期桶，避免表无限增长（失败不影响请求）
  if (Math.random() < 0.02) {
    prisma.rateLimitBucket
      .deleteMany({ where: { resetAt: { lt: nowDate } } })
      .catch(() => undefined);
  }

  return {
    allowed,
    limit,
    remaining: Math.max(0, limit - count),
    resetAt: reset,
    retryAfterMs: allowed ? 0 : Math.max(0, reset - now),
  };
}

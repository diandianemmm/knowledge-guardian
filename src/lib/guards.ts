import { ApiError } from "./http";
import { clientIpKey } from "./client-ip";
import { acquireSlot } from "./concurrency";
import { consume, rateHeaders, retryAfterSeconds } from "./rate-core";
import { consumeDb } from "./rate-store-db";
import { logger } from "./core/logger";
import type { RateContext, RateScope } from "./rate-rules";

/** 同一用户同时进行中的 AI 请求上限，默认 2 */
export const AI_CONCURRENCY_LIMIT = Math.max(1, Number(process.env.AI_CONCURRENCY_LIMIT || 2));

/** 取客户端 IP：仅在 TRUST_PROXY_HEADERS=true 时信任转发头，否则一律按直连处理 */
export function clientIp(request: Request): string {
  return clientIpKey(request.headers);
}

/**
 * 路由级限流守卫：超限抛 429，并带上 Retry-After / X-RateLimit-* 头。
 * 用法：await enforce(request, "ai-chat", { userId: user.id })
 */
export async function enforce(request: Request, scope: RateScope, ctx: Omit<RateContext, "ip"> = {}) {
  const context = { ...ctx, ip: clientIp(request) };
  // 3.0.2：RATE_STORE=database 时走共享计数表（多实例一致），异常则回退内存并告警
  let result;
  if (process.env.RATE_STORE === "database") {
    try {
      result = await consumeDb(scope, context);
    } catch (error) {
      logger.warn("rate.store.fallback", { scope, message: (error as Error).message });
      result = consume(scope, context);
    }
  } else {
    result = consume(scope, context);
  }
  if (result.allowed) return result;
  const retryAfter = retryAfterSeconds(result);
  throw new ApiError(429, `请求过于频繁，请 ${retryAfter} 秒后重试`, {
    retryAfter,
    headers: { ...rateHeaders(result), "Retry-After": String(retryAfter) },
    scope,
  });
}

/**
 * AI 并发闸门：同一用户同时进行中的 AI 请求不超过 AI_CONCURRENCY_LIMIT（默认 2）。
 * 名额以租约形式持有，正常返回或抛错都会释放；进程异常中断时租约到期自动回收。
 */
export async function withAiConcurrency<T>(userId: string, run: () => Promise<T>): Promise<T> {
  const slot = acquireSlot(`ai:${userId}`, AI_CONCURRENCY_LIMIT);
  if (!slot.ok) {
    const retryAfter = Math.max(1, Math.ceil(slot.retryAfterMs / 1000));
    throw new ApiError(429, `AI 请求并发已达上限（${AI_CONCURRENCY_LIMIT} 个），请等待当前请求完成后再试`, {
      retryAfter,
      headers: { "Retry-After": String(retryAfter), "X-Concurrency-Limit": String(AI_CONCURRENCY_LIMIT) },
      scope: "ai-concurrency",
    });
  }
  try {
    return await run();
  } finally {
    slot.release();
  }
}
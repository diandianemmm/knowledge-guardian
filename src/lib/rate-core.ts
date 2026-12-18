import { BYPASS, RATE_RULES, windowStart, type RateContext, type RateScope } from "./rate-rules";

/**
 * 固定窗口限流核心。Node 与 Edge 共用；进程内 Map 存储，单实例部署即可满足方案 S1–S3。
 * 多实例部署需换 PostgresStore（方案 S4，未实施），否则阈值会按实例数放大。
 */

type Bucket = { count: number; resetAt: number };

const MAX_BUCKETS = 50_000;
const buckets = new Map<string, Bucket>();
let lastSweep = 0;

export type RateResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterMs: number;
};

function sweep(now: number) {
  if (now - lastSweep < 60_000 && buckets.size < MAX_BUCKETS) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  if (buckets.size > MAX_BUCKETS) {
    const overflow = buckets.size - MAX_BUCKETS;
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      if (++removed >= overflow) break;
    }
  }
}

export function consume(scope: RateScope, ctx: RateContext): RateResult {
  const rule = RATE_RULES[scope];
  const now = Date.now();
  const start = windowStart(now, rule.windowMs);
  const resetAt = start + rule.windowMs;
  const limit = rule.limit;

  if (BYPASS) return { allowed: true, limit, remaining: limit, resetAt, retryAfterMs: 0 };

  sweep(now);
  const key = rule.key(ctx);
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt });
    return { allowed: true, limit, remaining: limit - 1, resetAt, retryAfterMs: 0 };
  }
  if (bucket.count >= limit) {
    return { allowed: false, limit, remaining: 0, resetAt: bucket.resetAt, retryAfterMs: bucket.resetAt - now };
  }
  bucket.count += 1;
  return { allowed: true, limit, remaining: limit - bucket.count, resetAt: bucket.resetAt, retryAfterMs: 0 };
}

/** 仅清理过期桶（供测试与定时任务调用） */
export function cleanupBuckets() {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export function bucketCount() {
  return buckets.size;
}

export function rateHeaders(result: RateResult): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
  };
}

export function retryAfterSeconds(result: RateResult) {
  return Math.max(1, Math.ceil(result.retryAfterMs / 1000));
}
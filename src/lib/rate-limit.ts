/**
 * 兼容层：限流实现已拆分到 rate-rules.ts（规则）与 rate-core.ts（固定窗口存储），
 * Node 侧用 guards.enforce()，Edge 侧在 middleware 中直接调用 rate-core。
 * 保留本文件只做转发，避免旧引用断裂。
 */
export { consume, cleanupBuckets, bucketCount, rateHeaders } from "./rate-core";
export type { RateResult } from "./rate-core";
export { RATE_RULES, windowStart } from "./rate-rules";
export type { RateContext, RateScope, RateRule } from "./rate-rules";
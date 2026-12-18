/**
 * 限流规则表：Node 侧（guards.ts）与 Edge 侧（middleware.ts）共用。
 * 纯函数 + 纯数据，不引入 node:* 依赖，可在 Edge Runtime 引用。
 */

export type RateScope =
  | "login"
  | "login-ip"
  | "register"
  | "register-day"
  | "password"
  | "ai-chat"
  | "ai-enrich"
  | "model-test"
  | "write"
  | "import"
  | "export"
  | "upload"
  | "search"
  | "global";

export type RateContext = {
  ip?: string;
  userId?: string;
  /** 会话 token 的摘要，供 middleware 在无法查库时按用户计数 */
  sessionKey?: string;
  /** 额外维度（如登录时的 email） */
  extra?: string;
};

export type RateRule = {
  limit: number;
  windowMs: number;
  key: (ctx: RateContext) => string;
};

const ip = (ctx: RateContext) => ctx.ip || "unknown";
const user = (ctx: RateContext) => ctx.userId || ctx.sessionKey || ip(ctx);

export const RATE_RULES: Record<RateScope, RateRule> = {
  login: { limit: 6, windowMs: 5 * 60_000, key: (ctx) => `login:${ip(ctx)}:${(ctx.extra || "").toLowerCase()}` },
  "login-ip": { limit: 30, windowMs: 15 * 60_000, key: (ctx) => `login-ip:${ip(ctx)}` },
  register: { limit: 8, windowMs: 10 * 60_000, key: (ctx) => `register:${ip(ctx)}` },
  "register-day": { limit: 20, windowMs: 24 * 60 * 60_000, key: (ctx) => `register-day:${ip(ctx)}` },
  password: { limit: 5, windowMs: 10 * 60_000, key: (ctx) => `password:${user(ctx)}` },
  "ai-chat": { limit: 30, windowMs: 10 * 60_000, key: (ctx) => `ai-chat:${user(ctx)}` },
  "ai-enrich": { limit: 20, windowMs: 10 * 60_000, key: (ctx) => `ai-enrich:${user(ctx)}` },
  "model-test": { limit: 10, windowMs: 10 * 60_000, key: (ctx) => `model-test:${user(ctx)}` },
  write: { limit: 120, windowMs: 60_000, key: (ctx) => `write:${user(ctx)}` },
  import: { limit: 5, windowMs: 60 * 60_000, key: (ctx) => `import:${user(ctx)}` },
  export: { limit: 10, windowMs: 60 * 60_000, key: (ctx) => `export:${user(ctx)}` },
  upload: { limit: 30, windowMs: 60 * 60_000, key: (ctx) => `upload:${user(ctx)}` },
  search: { limit: 60, windowMs: 60_000, key: (ctx) => `search:${user(ctx)}` },
  global: { limit: 600, windowMs: 60_000, key: (ctx) => `global:${ip(ctx)}` },
};

export const BYPASS = process.env.ALLOW_RATE_LIMIT_BYPASS === "true";

/** 固定的窗口起点，避免「窗口尾部突发 + 新窗口」叠加 */
export function windowStart(now: number, windowMs: number) {
  return Math.floor(now / windowMs) * windowMs;
}
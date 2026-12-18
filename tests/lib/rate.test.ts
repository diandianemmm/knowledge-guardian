import { describe, expect, it, beforeEach } from "vitest";
import { consume, cleanupBuckets, rateHeaders } from "@/lib/rate-core";
import { RATE_RULES, windowStart } from "@/lib/rate-rules";

/**
 * 限流核心：固定窗口语义与按维度隔离。
 * 注意：这些断言依赖 ALLOW_RATE_LIMIT_BYPASS 未开启；CI 与本地测试都不应设置该变量。
 */
describe("rate-rules", () => {
  it("窗口起点按 windowMs 向下取整", () => {
    expect(windowStart(0, 600)).toBe(0);
    expect(windowStart(599, 600)).toBe(0);
    expect(windowStart(600, 600)).toBe(600);
    expect(windowStart(1_700_000_999_000, 300_000)).toBe(1_700_000_700_000);
  });

  it("登录规则按 IP + 邮箱计数，邮箱大小写归一", () => {
    const rule = RATE_RULES.login;
    expect(rule.limit).toBe(6);
    expect(rule.windowMs).toBe(300_000);
    expect(rule.key({ ip: "1.2.3.4", extra: "A@B.com" })).toBe("login:1.2.3.4:a@b.com");
    expect(rule.key({ ip: "1.2.3.4" })).toBe("login:1.2.3.4:");
  });

  it("无 IP 时按 unknown 计数，不产生空 key", () => {
    expect(RATE_RULES.global.key({})).toBe("global:unknown");
  });

  it("按用户计数的规则优先 userId，其次 sessionKey", () => {
    expect(RATE_RULES.write.key({ userId: "u1", ip: "1.1.1.1" })).toBe("write:u1");
    expect(RATE_RULES.write.key({ sessionKey: "s1", ip: "1.1.1.1" })).toBe("write:s1");
  });
});

describe("rate-core 固定窗口", () => {
  beforeEach(() => {
    cleanupBuckets();
  });

  it("允许到上限，超限拒绝并给出 retryAfterMs", () => {
    const ctx = { ip: "9.9.9.9", extra: "unit@test" };
    const limit = RATE_RULES.login.limit;
    for (let i = 0; i < limit; i += 1) {
      expect(consume("login", ctx).allowed).toBe(true);
    }
    const blocked = consume("login", ctx);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);
    expect(blocked.retryAfterMs).toBeLessThanOrEqual(RATE_RULES.login.windowMs);
  });

  it("不同维度互不影响", () => {
    const limit = RATE_RULES.login.limit;
    for (let i = 0; i < limit; i += 1) consume("login", { ip: "9.9.9.9", extra: "a@b" });
    expect(consume("login", { ip: "9.9.9.9", extra: "a@b" }).allowed).toBe(false);
    expect(consume("login", { ip: "9.9.9.9", extra: "c@d" }).allowed).toBe(true);
    expect(consume("login", { ip: "8.8.8.8", extra: "a@b" }).allowed).toBe(true);
  });

  it("remaining 随计数递减且响应头字段齐全", () => {
    const ctx = { ip: "7.7.7.7" };
    const first = consume("search", ctx);
    expect(first.remaining).toBe(RATE_RULES.search.limit - 1);
    const headers = rateHeaders(first);
    expect(headers["X-RateLimit-Limit"]).toBe(String(RATE_RULES.search.limit));
    expect(headers["X-RateLimit-Remaining"]).toBe(String(first.remaining));
    expect(Number(headers["X-RateLimit-Reset"])).toBeGreaterThan(0);
  });
});
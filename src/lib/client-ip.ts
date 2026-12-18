/**
 * 客户端 IP 解析（审查 P0-3）：默认不信任转发头，避免伪造 IP 绕过限流或污染审计。
 *
 * - `TRUST_PROXY_HEADERS=true`：仅在应用前面确实有可信反向代理时开启；
 *   按 `TRUSTED_PROXY_HOPS`（默认 1）从右往左取，取到的是「可信代理看到的对端」，
 *   而不是客户端可随意伪造的最左项。
 * - 未开启：忽略 `X-Forwarded-For` / `X-Real-IP`，统一返回 `direct`。
 *
 * 注意：本模块被 Edge middleware 引用，不能使用 node:net，IP 校验用纯字符串规则实现。
 */

const TRUST_PROXY = process.env.TRUST_PROXY_HEADERS === "true";
const TRUSTED_HOPS = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS || 1));

export type ClientIp = { ip: string; source: "proxy" | "direct" | "invalid" };

function isIPv4(value: string) {
  const parts = value.split(".");
  if (parts.length !== 4) return false;
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

function isIPv6(value: string) {
  if (!value.includes(":") || !/^[0-9a-fA-F:.]+$/.test(value)) return false;
  const groups = value.split(":");
  if (groups.length < 2) return false;
  return groups.every((group) => group === "" || /^[0-9a-fA-F]{1,4}$/.test(group));
}

function isIP(value: string) {
  return isIPv4(value) || isIPv6(value);
}

function cleanIp(value: string | null | undefined) {
  if (!value) return "";
  const trimmed = value.trim().replace(/^\[/, "").replace(/\]$/, "");
  const withoutPort = isIPv6(trimmed) ? trimmed : trimmed.replace(/:\d+$/, "");
  return isIP(withoutPort) ? withoutPort : "";
}

export function resolveClientIp(headers: Headers): ClientIp {
  if (!TRUST_PROXY) return { ip: "direct", source: "direct" };

  const forwarded = headers.get("x-forwarded-for") || "";
  const chain = forwarded
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (chain.length) {
    // 从右侧跳过多级可信代理，取可信代理看到的对端地址
    const index = chain.length - TRUSTED_HOPS;
    const candidate = cleanIp(chain[Math.max(0, index)]);
    if (candidate) return { ip: candidate, source: "proxy" };
    return { ip: "invalid", source: "invalid" };
  }
  const real = cleanIp(headers.get("x-real-ip"));
  if (real) return { ip: real, source: "proxy" };
  return { ip: "direct", source: "direct" };
}

/** 供需要 key 的场景使用：非法地址给稳定占位，避免伪造值把计数打散 */
export function clientIpKey(headers: Headers) {
  const { ip } = resolveClientIp(headers);
  return ip === "invalid" ? "untrusted" : ip;
}
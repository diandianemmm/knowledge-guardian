/**
 * CSRF 防护：双提交 Cookie + 来源校验。
 * 纯 Web API 实现（crypto.getRandomValues），Node 与 Edge 皆可用。
 */

export const CSRF_COOKIE = process.env.CSRF_COOKIE || "kg_csrf";
export const CSRF_HEADER = "x-csrf-token";
export type CsrfMode = "off" | "warn" | "enforce";

export const CSRF_MODE: CsrfMode =
  process.env.CSRF_MODE === "off" ? "off" : process.env.CSRF_MODE === "warn" ? "warn" : "enforce";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function isMutatingMethod(method: string) {
  return !SAFE_METHODS.has(method.toUpperCase());
}

export function randomCsrfToken(bytes = 32) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** 常量时间比较，避免按字节泄露前缀 */
export function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
}

export type CsrfCheck = { ok: boolean; reason?: string };

/** 同源判定：Origin/Referer 与请求 host 一致，或命中 APP_ORIGIN 白名单 */
export function checkOrigin(headers: Headers, requestUrl: string, mode: CsrfMode): CsrfCheck {
  if (mode === "off") return { ok: true };
  // 以请求实际的 Host 头为准：Next 在 127.0.0.1 访问时 requestUrl 可能被规范成 localhost，
  // 直接用 URL host 会把同源请求误判为跨站（实测 Origin=127.0.0.1:3100 被拒）。
  const requestHost = headers.get("host") || new URL(requestUrl).host;
  const allowList = (process.env.APP_ORIGIN || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      try {
        return new URL(item).host;
      } catch {
        return item;
      }
    });

  const origin = headers.get("origin");
  const referer = headers.get("referer");
  const site = headers.get("sec-fetch-site");

  const hostOf = (value: string) => {
    try {
      return new URL(value).host;
    } catch {
      return "";
    }
  };

  if (origin) {
    const host = hostOf(origin);
    if (host && (host === requestHost || allowList.includes(host))) return { ok: true };
    return { ok: false, reason: "跨站来源已被拒绝（Origin 不匹配）" };
  }
  if (referer) {
    const host = hostOf(referer);
    if (host && (host === requestHost || allowList.includes(host))) return { ok: true };
    return { ok: false, reason: "跨站来源已被拒绝（Referer 不匹配）" };
  }
  // 既无 Origin 也无 Referer：浏览器会带 Sec-Fetch-Site，脚本/服务端调用不会
  if (site === "cross-site" || site === "same-site") {
    return { ok: false, reason: "跨站来源已被拒绝（Sec-Fetch-Site）" };
  }
  return { ok: true };
}

/** 双提交校验：Cookie 与请求头里的 token 必须一致 */
export function checkDoubleSubmit(cookieToken: string | undefined, headerToken: string | null): CsrfCheck {
  if (!cookieToken) return { ok: false, reason: "缺少 CSRF Cookie，请重新登录" };
  if (!headerToken) return { ok: false, reason: "缺少 X-CSRF-Token 请求头" };
  if (!timingSafeEqual(cookieToken, headerToken)) return { ok: false, reason: "CSRF Token 校验失败" };
  return { ok: true };
}
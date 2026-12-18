import { NextResponse, type NextRequest } from "next/server";
import {
  CSRF_COOKIE,
  CSRF_HEADER,
  CSRF_MODE,
  checkDoubleSubmit,
  checkOrigin,
  isMutatingMethod,
} from "@/lib/csrf";
import { clientIpKey } from "@/lib/client-ip";
import { consume, rateHeaders, retryAfterSeconds } from "@/lib/rate-core";
import type { RateResult } from "@/lib/rate-core";

const SESSION_COOKIE = process.env.SESSION_COOKIE || "kg_session";
const PROTECTED_PREFIXES = [
  "/dashboard",
  "/knowledge",
  "/links",
  "/memories",
  "/taxonomy",
  "/ai",
  "/graph",
  "/audit",
  "/settings",
];

/** 无会话的写入口：只做来源校验，不做 token 校验 */
const CSRF_TOKEN_EXEMPT = new Set([
  "/api/auth/login",
  "/api/auth/login/2fa",
  "/api/auth/register",
  "/api/auth/logout",
  "/api/auth/password/forgot",
  "/api/auth/password/reset",
  "/api/auth/email/verify",
]);

function clientIp(headers: Headers) {
  return clientIpKey(headers);
}

async function sessionKeyOf(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function limitResponse(message: string, result: RateResult) {
  const retryAfter = retryAfterSeconds(result);
  return NextResponse.json(
    { ok: false, error: message, retryAfter },
    { status: 429, headers: { ...rateHeaders(result), "Retry-After": String(retryAfter) } },
  );
}

function forbidden(message: string) {
  return NextResponse.json({ ok: false, error: message }, { status: 403 });
}

async function handleApi(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (request.method === "OPTIONS") return NextResponse.next();

  const ip = clientIp(request.headers);
  const globalLimit = consume("global", { ip });
  if (!globalLimit.allowed) return limitResponse("请求过于频繁，请稍后再试", globalLimit);

  const mutating = isMutatingMethod(request.method);
  if (!mutating) return NextResponse.next();

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const sessionKey = token ? await sessionKeyOf(token) : undefined;

  // 写操作聚合配额：按会话（无会话时按 IP）
  const writeLimit = consume("write", { ip, sessionKey });
  if (!writeLimit.allowed) return limitResponse("操作过于频繁，请稍后再试", writeLimit);

  if (CSRF_MODE !== "off") {
    const origin = checkOrigin(request.headers, request.url, CSRF_MODE);
    if (!origin.ok) {
      if (CSRF_MODE === "enforce") return forbidden(origin.reason || "跨站请求已被拒绝");
      console.warn("[csrf] origin:", origin.reason, pathname);
    }

    if (token && !CSRF_TOKEN_EXEMPT.has(pathname)) {
      const cookieToken = request.cookies.get(CSRF_COOKIE)?.value;
      const headerToken = request.headers.get(CSRF_HEADER);
      const double = checkDoubleSubmit(cookieToken, headerToken);
      if (!double.ok) {
        if (CSRF_MODE === "enforce") return forbidden(double.reason || "CSRF 校验失败");
        console.warn("[csrf] token:", double.reason, pathname);
      }
    }
  }

  return NextResponse.next();
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/")) return handleApi(request);

  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtected && !hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if ((pathname === "/login" || pathname === "/register") && hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
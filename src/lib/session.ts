import { cookies, headers } from "next/headers";
import { prisma } from "./db";
import { hashToken, randomToken } from "./crypto";
import { CSRF_COOKIE, randomCsrfToken } from "./csrf";
import { resolveClientIp } from "./client-ip";

export const SESSION_COOKIE = process.env.SESSION_COOKIE || "kg_session";
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export type SessionMeta = { userAgent?: string; ip?: string };

export async function createSession(userId: string, meta: SessionMeta = {}) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + MAX_AGE_SECONDS * 1000);
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt,
      userAgent: (meta.userAgent || "").slice(0, 300),
      ip: (meta.ip || "").slice(0, 64),
    },
  });
  await setSessionCookies(token);
  return token;
}

/** 写入会话与 CSRF 双提交 Cookie；两步登录（TOTP）通过后也用它授予正式会话 */
export async function setSessionCookies(token: string) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
  // CSRF 双提交 token：非 HttpOnly，前端读取后写入 X-CSRF-Token；每次登录轮换
  jar.set(CSRF_COOKIE, randomCsrfToken(), {
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

/** 两步登录的中间会话：5 分钟内有效，完成验证码校验前不授予正式会话 */
export async function createPendingSession(userId: string, meta: SessionMeta = {}) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt,
      userAgent: (meta.userAgent || "").slice(0, 300),
      ip: (meta.ip || "").slice(0, 64),
      twoFactorPending: true,
    },
  });
  return token;
}

export async function destroyCurrentSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  jar.delete(SESSION_COOKIE);
  jar.delete(CSRF_COOKIE);
}

export async function readSessionToken() {
  const jar = await cookies();
  return jar.get(SESSION_COOKIE)?.value || null;
}

/** 记录请求来源信息（用于审计与登录记录） */
export async function requestMeta(): Promise<SessionMeta> {
  const h = await headers();
  const { ip } = resolveClientIp(h);
  return { ip, userAgent: h.get("user-agent") || "" };
}
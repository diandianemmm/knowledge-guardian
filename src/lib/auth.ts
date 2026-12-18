import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import { hashToken } from "./crypto";
import { readSessionToken } from "./session";
import { ApiError } from "./http";

export const getCurrentUser = cache(async () => {
  const token = await readSessionToken();
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  return session.user;
});

/** 页面级守卫：未登录跳转登录页 */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** API 级守卫：未登录抛 401，绝不依赖前端隐藏按钮 */
export async function requireApiUser() {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "未登录或会话已过期");
  return user;
}

/** 敏感操作守卫：邮箱未验证时拒绝导出、注销等操作（前端隐藏按钮不构成安全边界） */
export function assertEmailVerified(user: { emailVerifiedAt: Date | null }) {
  if (!user.emailVerifiedAt) {
    throw new ApiError(403, "请先在「设置 → 账户安全」验证邮箱，再进行该操作");
  }
}

export type SessionUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
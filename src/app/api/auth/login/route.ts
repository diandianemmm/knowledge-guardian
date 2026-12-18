import bcrypt from "bcryptjs";
import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { createPendingSession, createSession, requestMeta } from "@/lib/session";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";

export async function POST(request: Request) {
  return api(async () => {
    const meta = await requestMeta();
    const body = await readJson<{ email?: string; password?: string }>(request);
    const email = str(body.email, "邮箱", { required: true, max: 120 }).toLowerCase();
    const password = str(body.password, "密码", { required: true, max: 72 });

    // 双层限流：同 IP+邮箱 6 次/5 分钟，同 IP 30 次/15 分钟
    await enforce(request, "login", { extra: email });
    await enforce(request, "login-ip");

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw new ApiError(401, "邮箱或密码不正确");

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      await recordAudit({
        userId: user.id,
        action: "auth.login_failed",
        objectType: "user",
        objectId: user.id,
        result: "failure",
        summary: "密码校验失败",
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      throw new ApiError(401, "邮箱或密码不正确");
    }

    // 两步验证：密码通过后先发中间会话，验证码通过才授予正式会话
    if (user.totpEnabled) {
      const challengeToken = await createPendingSession(user.id, meta);
      await recordAudit({
        userId: user.id,
        action: "auth.login_2fa_required",
        objectType: "user",
        objectId: user.id,
        summary: "密码通过，等待两步验证码",
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return ok({ twoFactorRequired: true, challengeToken, expiresInSeconds: 300 });
    }

    await createSession(user.id, meta);
    await recordAudit({
      userId: user.id,
      action: "auth.login",
      objectType: "user",
      objectId: user.id,
      summary: "登录成功",
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return ok({
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: Boolean(user.emailVerifiedAt),
    });
  });
}
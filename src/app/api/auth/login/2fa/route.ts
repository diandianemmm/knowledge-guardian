import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { hashToken, decryptSecret } from "@/lib/crypto";
import { hashRecoveryCode, verifyTotp } from "@/lib/totp";
import { setSessionCookies } from "@/lib/session";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";

const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** 两步登录第二步：校验 TOTP 或一次性恢复码，通过后把中间会话提升为正式会话 */
export async function POST(request: Request) {
  return api(async () => {
    await enforce(request, "login");
    const body = await readJson<{ challengeToken?: string; code?: string }>(request);
    const challengeToken = str(body.challengeToken, "登录挑战令牌", { required: true, max: 200 });
    const code = str(body.code, "验证码", { required: true, max: 20 }).trim();

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(challengeToken) },
      include: { user: true },
    });
    if (!session || !session.twoFactorPending) {
      throw new ApiError(401, "登录挑战已失效，请重新登录");
    }
    if (session.expiresAt.getTime() < Date.now()) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      throw new ApiError(401, "登录挑战已过期，请重新登录");
    }

    const user = session.user;
    let matched = false;
    let recoveryUsed = false;

    if (user.totpSecret) {
      try {
        matched = verifyTotp(decryptSecret(user.totpSecret), code);
      } catch {
        matched = false;
      }
    }

    if (!matched) {
      const hashes = JSON.parse(user.totpRecoveryCodes || "[]") as string[];
      const candidate = hashRecoveryCode(code);
      if (hashes.includes(candidate)) {
        matched = true;
        recoveryUsed = true;
        // 恢复码一次性消费
        await prisma.user.update({
          where: { id: user.id },
          data: {
            totpRecoveryCodes: JSON.stringify(hashes.filter((item) => item !== candidate)),
          },
        });
      }
    }

    if (!matched) {
      await recordAudit({
        userId: user.id,
        action: "auth.login_2fa_failed",
        objectType: "user",
        objectId: user.id,
        result: "failure",
        summary: "两步验证码校验失败",
      });
      throw new ApiError(401, "动态验证码不正确");
    }

    await prisma.session.update({
      where: { id: session.id },
      data: { twoFactorPending: false, expiresAt: new Date(Date.now() + SESSION_MAX_AGE_MS) },
    });
    await setSessionCookies(challengeToken);
    await recordAudit({
      userId: user.id,
      action: "auth.login",
      objectType: "user",
      objectId: user.id,
      summary: recoveryUsed ? "登录成功（使用恢复码）" : "登录成功（两步验证）",
    });

    return ok({
      id: user.id,
      email: user.email,
      name: user.name,
      recoveryUsed,
      recoveryCodesLeft: recoveryUsed
        ? (JSON.parse(user.totpRecoveryCodes || "[]") as string[]).length - 1
        : (JSON.parse(user.totpRecoveryCodes || "[]") as string[]).length,
    });
  });
}
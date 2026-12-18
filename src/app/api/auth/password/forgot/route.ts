import { api, ok, readJson, str } from "@/lib/http";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";
import { deliverToken, emailTransportMode, issueOneTimeToken } from "@/lib/auth-tokens";

const MIN_RESPONSE_MS = 200;

/**
 * 申请找回密码：无论邮箱是否存在都返回相同结果与近似耗时（防枚举）。
 * 开发模式把一次性令牌写入 storage/dev/tokens.log。
 */
export async function POST(request: Request) {
  return api(async () => {
    await enforce(request, "login-ip");
    const startedAt = Date.now();
    const body = await readJson<{ email?: string }>(request);
    const email = str(body.email, "邮箱", { required: true, max: 120 }).toLowerCase();

    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      const { token, hash, expiresAt } = issueOneTimeToken();
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordTokenHash: hash, passwordTokenExpires: expiresAt },
      });
      await deliverToken("reset-password", user.email, token);
      await recordAudit({
        userId: user.id,
        action: "auth.password_reset_requested",
        objectType: "user",
        objectId: user.id,
        summary: "申请找回密码（一次性令牌，15 分钟有效）",
      });
    }

    const elapsed = Date.now() - startedAt;
    if (elapsed < MIN_RESPONSE_MS) {
      await new Promise((resolve) => setTimeout(resolve, MIN_RESPONSE_MS - elapsed));
    }

    return ok({
      sent: true,
      mode: emailTransportMode(),
      hint: "如果该邮箱已注册，重置令牌已写入服务端 storage/dev/tokens.log（开发模式，未配置 SMTP）",
    });
  });
}
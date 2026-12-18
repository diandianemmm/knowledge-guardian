import { api, ok, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { enforce } from "@/lib/guards";
import { deliverToken, emailTransportMode, issueOneTimeToken } from "@/lib/auth-tokens";

/** 重新发送邮箱验证令牌（开发模式写入 storage/dev/tokens.log） */
export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "write", { userId: user.id });
    const full = await prisma.user.findUnique({ where: { id: user.id } });
    if (!full) throw new ApiError(401, "登录状态已失效");
    if (full.emailVerifiedAt) throw new ApiError(400, "邮箱已验证，无需重复发送");
    const { token, hash, expiresAt } = issueOneTimeToken();
    await prisma.user.update({
      where: { id: user.id },
      data: { emailTokenHash: hash, emailTokenExpires: expiresAt },
    });
    await deliverToken("verify-email", full.email, token);
    return ok({
      sent: true,
      mode: emailTransportMode(),
      expiresInMinutes: 15,
      hint: "开发模式：验证令牌已写入服务端 storage/dev/tokens.log（未配置 SMTP）",
    });
  });
}
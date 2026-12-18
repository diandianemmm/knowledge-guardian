import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { hashToken } from "@/lib/crypto";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";

/** 校验邮箱验证令牌：一次性（用后清空），15 分钟过期 */
export async function POST(request: Request) {
  return api(async () => {
    await enforce(request, "login-ip");
    const body = await readJson<{ token?: string }>(request);
    const token = str(body.token, "验证令牌", { required: true, max: 200 });
    const hash = hashToken(token);
    const user = await prisma.user.findFirst({ where: { emailTokenHash: hash } });
    if (!user) throw new ApiError(400, "验证令牌无效或已被使用");
    if (!user.emailTokenExpires || user.emailTokenExpires.getTime() < Date.now()) {
      throw new ApiError(400, "验证令牌已过期，请重新发送");
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: new Date(), emailTokenHash: "", emailTokenExpires: null },
    });
    await recordAudit({
      userId: user.id,
      action: "auth.email_verified",
      objectType: "user",
      objectId: user.id,
      summary: "邮箱验证通过（一次性令牌）",
    });
    return ok({ verified: true, email: user.email });
  });
}
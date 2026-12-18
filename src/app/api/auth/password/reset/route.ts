import bcrypt from "bcryptjs";
import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { hashToken } from "@/lib/crypto";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";

/** 用一次性令牌重置密码：令牌用后失效，且该用户所有会话立即失效 */
export async function POST(request: Request) {
  return api(async () => {
    await enforce(request, "login-ip");
    const body = await readJson<{ token?: string; password?: string }>(request);
    const token = str(body.token, "重置令牌", { required: true, max: 200 });
    const password = str(body.password, "新密码", { required: true, min: 8, max: 72 });

    const hash = hashToken(token);
    const user = await prisma.user.findFirst({ where: { passwordTokenHash: hash } });
    if (!user) throw new ApiError(400, "重置令牌无效或已被使用");
    if (!user.passwordTokenExpires || user.passwordTokenExpires.getTime() < Date.now()) {
      throw new ApiError(400, "重置令牌已过期，请重新申请");
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, passwordTokenHash: "", passwordTokenExpires: null },
      }),
      prisma.session.deleteMany({ where: { userId: user.id } }),
    ]);

    await recordAudit({
      userId: user.id,
      action: "auth.password_reset",
      objectType: "user",
      objectId: user.id,
      summary: "通过一次性令牌重置密码，所有登录会话已失效",
    });
    return ok({ reset: true, email: user.email });
  });
}
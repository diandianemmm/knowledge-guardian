import bcrypt from "bcryptjs";
import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { generateTotpSecret, otpauthUri } from "@/lib/totp";
import { enforce } from "@/lib/guards";

/** 生成 TOTP 密钥（未启用）：密码确认后返回 secret 与 otpauth URI，供用户录入验证器 */
export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "password", { userId: user.id });
    const body = await readJson<{ password?: string }>(request);
    const password = str(body.password, "密码", { required: true, max: 72 });

    const full = await prisma.user.findUnique({ where: { id: user.id } });
    if (!full) throw new ApiError(401, "登录状态已失效");
    if (!(await bcrypt.compare(password, full.passwordHash))) {
      throw new ApiError(400, "密码不正确");
    }
    if (full.totpEnabled) throw new ApiError(409, "两步验证已启用");

    const secret = generateTotpSecret();
    await prisma.user.update({
      where: { id: user.id },
      data: { totpSecret: encryptSecret(secret), totpEnabled: false },
    });

    return ok({
      secret,
      uri: otpauthUri(secret, full.email),
      issuer: "Knowledge Guardian",
      algorithm: "SHA1",
      digits: 6,
      period: 30,
    });
  });
}
import bcrypt from "bcryptjs";
import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { hashRecoveryCode, verifyTotp } from "@/lib/totp";
import { decryptSecret } from "@/lib/crypto";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";

/** 关闭两步验证：需要密码 + 当前动态码或一个恢复码；关闭后清除密钥与恢复码 */
export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "password", { userId: user.id });
    const body = await readJson<{ password?: string; code?: string }>(request);
    const password = str(body.password, "密码", { required: true, max: 72 });
    const code = str(body.code, "动态验证码", { required: true, max: 20 }).trim();

    const full = await prisma.user.findUnique({ where: { id: user.id } });
    if (!full) throw new ApiError(401, "登录状态已失效");
    if (!(await bcrypt.compare(password, full.passwordHash))) {
      throw new ApiError(400, "密码不正确");
    }
    if (!full.totpEnabled) throw new ApiError(400, "两步验证尚未启用");

    let matched = false;
    if (full.totpSecret) {
      try {
        matched = verifyTotp(decryptSecret(full.totpSecret), code);
      } catch {
        matched = false;
      }
    }
    if (!matched) {
      const hashes = JSON.parse(full.totpRecoveryCodes || "[]") as string[];
      matched = hashes.includes(hashRecoveryCode(code));
    }
    if (!matched) throw new ApiError(400, "动态验证码不正确");

    await prisma.user.update({
      where: { id: user.id },
      data: { totpEnabled: false, totpSecret: "", totpRecoveryCodes: "[]" },
    });
    await recordAudit({
      userId: user.id,
      action: "auth.2fa_disabled",
      objectType: "user",
      objectId: user.id,
      summary: "关闭两步验证，已清除密钥与恢复码",
    });
    return ok({ enabled: false });
  });
}
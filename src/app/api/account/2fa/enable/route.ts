import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { generateRecoveryCodes, hashRecoveryCode, verifyTotp } from "@/lib/totp";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";
import { notify } from "@/lib/notify";

/** 用一次正确动态码启用 2FA，并返回 10 个一次性恢复码（仅本次明文返回，库里只存 hash） */
export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "password", { userId: user.id });
    const body = await readJson<{ code?: string }>(request);
    const code = str(body.code, "动态验证码", { required: true, max: 20 }).trim();

    const full = await prisma.user.findUnique({ where: { id: user.id } });
    if (!full) throw new ApiError(401, "登录状态已失效");
    if (full.totpEnabled) throw new ApiError(409, "两步验证已启用");
    if (!full.totpSecret) throw new ApiError(400, "请先生成密钥");

    let secret = "";
    try {
      secret = decryptSecret(full.totpSecret);
    } catch {
      throw new ApiError(400, "密钥损坏，请重新生成");
    }
    if (!verifyTotp(secret, code)) throw new ApiError(400, "动态验证码不正确，请校准时间后重试");

    const recoveryCodes = generateRecoveryCodes(10);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        totpEnabled: true,
        totpRecoveryCodes: JSON.stringify(recoveryCodes.map(hashRecoveryCode)),
      },
    });
    await recordAudit({
      userId: user.id,
      action: "auth.2fa_enabled",
      objectType: "user",
      objectId: user.id,
      summary: "启用两步验证（TOTP），生成 10 个恢复码",
    });
    await notify(user.id, {
      kind: "security",
      title: "两步验证已启用",
      body: "已生成 10 个一次性恢复码，请妥善保存；今后登录需要动态验证码。",
      href: "/settings#security",
    });

    return ok({ enabled: true, recoveryCodes });
  });
}
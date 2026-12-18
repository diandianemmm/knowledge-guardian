import bcrypt from "bcryptjs";
import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { hashToken } from "@/lib/crypto";
import { readSessionToken } from "@/lib/session";
import { enforce } from "@/lib/guards";

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "password", { userId: user.id });

    const body = await readJson<{ currentPassword?: string; newPassword?: string }>(request);
    const currentPassword = str(body.currentPassword, "当前密码", { required: true, max: 72 });
    const newPassword = str(body.newPassword, "新密码", { required: true, min: 8, max: 72 });

    if (currentPassword === newPassword) throw new ApiError(400, "新密码不能与当前密码相同");

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) throw new ApiError(400, "当前密码不正确");

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });

    // 使其他设备的会话失效，仅保留当前会话
    const token = await readSessionToken();
    if (token) {
      await prisma.session.deleteMany({
        where: { userId: user.id, NOT: { tokenHash: hashToken(token) } },
      });
    }

    await recordAudit({
      userId: user.id,
      action: "auth.password",
      objectType: "user",
      objectId: user.id,
      summary: "修改登录密码，其他设备会话已退出",
    });

    return ok({ updated: true });
  });
}
import bcrypt from "bcryptjs";
import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { createSession, requestMeta } from "@/lib/session";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";
import { deliverToken, issueOneTimeToken } from "@/lib/auth-tokens";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const COLORS = ["#6366F1", "#22C55E", "#8B5CF6"];

export async function POST(request: Request) {
  return api(async () => {
    const meta = await requestMeta();
// 注册限流：同 IP 8 次/10 分钟 + 20 次/24 小时
    await enforce(request, "register");
    await enforce(request, "register-day");

    const body = await readJson<{ email?: string; name?: string; password?: string }>(request);
    const email = str(body.email, "邮箱", { required: true, max: 120 }).toLowerCase();
    const name = str(body.name, "昵称", { required: true, min: 2, max: 40 });
    const password = str(body.password, "密码", { required: true, min: 8, max: 72 });

    if (!EMAIL_RE.test(email)) throw new ApiError(400, "邮箱格式不正确");

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw new ApiError(409, "该邮箱已注册，请直接登录");

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
        avatarColor: COLORS[Math.floor(Math.random() * COLORS.length)],
        settings: { create: {} },
      },
    });

// 注册即发出一封邮箱验证令牌（开发模式写服务端日志文件），未验证前限制导出与注销
    const { token, hash, expiresAt } = issueOneTimeToken();
    await prisma.user.update({
      where: { id: user.id },
      data: { emailTokenHash: hash, emailTokenExpires: expiresAt },
    });
    await deliverToken("verify-email", user.email, token);

    await createSession(user.id, meta);
    await recordAudit({
      userId: user.id,
      action: "auth.register",
      objectType: "user",
      objectId: user.id,
      summary: `注册账户 ${email}，已发送邮箱验证令牌`,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return ok({
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: false,
      verificationHint: "开发模式：验证令牌已写入服务端 storage/dev/tokens.log（未配置 SMTP）",
    });
  });
}
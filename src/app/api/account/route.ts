import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { assertEmailVerified, requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";
import { removeStoredFile } from "@/lib/storage-cleanup";

export async function GET() {
  return api(async () => {
    const user = await requireApiUser();
    const [knowledge, links, memories] = await Promise.all([
      prisma.knowledge.count({ where: { userId: user.id, deletedAt: null } }),
      prisma.link.count({ where: { userId: user.id } }),
      prisma.memory.count({ where: { userId: user.id } }),
    ]);
    return ok({
      id: user.id,
      email: user.email,
      name: user.name,
      bio: user.bio,
      avatarColor: user.avatarColor,
      createdAt: user.createdAt,
      counts: { knowledge, links, memories },
    });
  });
}

export async function PATCH(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await readJson<{ name?: string; bio?: string; avatarColor?: string }>(request);
    const data: Record<string, unknown> = {};
    if (body.name !== undefined) data.name = str(body.name, "昵称", { required: true, min: 2, max: 40 });
    if (body.bio !== undefined) data.bio = str(body.bio, "简介", { max: 300 });
    if (body.avatarColor !== undefined && /^#[0-9a-fA-F]{6}$/.test(body.avatarColor)) {
      data.avatarColor = body.avatarColor;
    }
    if (Object.keys(data).length === 0) throw new ApiError(400, "没有需要更新的字段");

    const updated = await prisma.user.update({ where: { id: user.id }, data });
    await recordAudit({
      userId: user.id,
      action: "profile.update",
      objectType: "user",
      objectId: user.id,
      summary: `更新个人资料（${Object.keys(data).join("、")}）`,
    });
    return ok({ id: updated.id, name: updated.name, bio: updated.bio, avatarColor: updated.avatarColor });
  });
}

const DELETE_PHRASE = "注销账号";

function maskEmail(email: string) {
  const [name, domain] = email.split("@");
  if (!domain) return "***";
  const head = name.slice(0, 1);
  return `${head}${"*".repeat(Math.max(3, name.length - 1))}@${domain}`;
}

/** 账号注销：先确认已导出 → 密码 + 确认短语 → 留存最小记录 → 级联删除全部数据 */
export async function DELETE(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    assertEmailVerified(user);
    await enforce(request, "write", { userId: user.id });
    const body = await readJson<{
      password?: string;
      confirmPhrase?: string;
      acknowledgedExport?: boolean;
      reason?: string;
    }>(request);
    const password = str(body.password, "密码", { required: true, max: 100 });
    const phrase = str(body.confirmPhrase, "确认短语", { required: true, max: 20 });
    if (phrase !== DELETE_PHRASE) {
      throw new ApiError(400, `确认短语不正确，请输入「${DELETE_PHRASE}」`);
    }
    if (body.acknowledgedExport !== true) {
      throw new ApiError(400, "请先导出完整数据包，并勾选「我已导出数据」后再注销");
    }

    const full = await prisma.user.findUnique({ where: { id: user.id } });
    if (!full) throw new ApiError(401, "登录状态已失效，请重新登录");
    const valid = await bcrypt.compare(password, full.passwordHash);
    if (!valid) throw new ApiError(400, "密码不正确");

    const [knowledgeCount, linkCount, memoryCount, files, modelCount] = await Promise.all([
      prisma.knowledge.count({ where: { userId: user.id } }),
      prisma.link.count({ where: { userId: user.id } }),
      prisma.memory.count({ where: { userId: user.id } }),
      prisma.fileAsset.findMany({ where: { userId: user.id }, select: { storageKey: true } }),
      prisma.aIModel.count({ where: { userId: user.id } }),
    ]);

    const removed = await Promise.all(files.map((file) => removeStoredFile(file.storageKey)));

    await prisma.accountDeletion.create({
      data: {
        emailHash: crypto.createHash("sha256").update(full.email.toLowerCase()).digest("hex"),
        emailMasked: maskEmail(full.email),
        knowledgeCount,
        linkCount,
        memoryCount,
        fileCount: removed.filter(Boolean).length,
        modelCount,
        reason: str(body.reason, "注销原因", { max: 120 }),
      },
    });

    // User 删除会级联清除 Session / 知识 / 文件 / 模型与服务商密钥 / 审计等全部个人数据
    await prisma.user.delete({ where: { id: user.id } });

    return ok({
      deleted: true,
      counts: { knowledgeCount, linkCount, memoryCount, fileCount: files.length, modelCount },
    });
  });
}
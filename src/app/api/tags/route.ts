import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";

export async function GET() {
  return api(async () => {
    const user = await requireApiUser();
    const tags = await prisma.tag.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      include: { _count: { select: { knowledge: true } } },
    });
    return ok({ items: tags });
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await readJson<{ name?: string; color?: string }>(request);
    const name = str(body.name, "标签名称", { required: true, max: 24 });
    const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || "")) ? String(body.color) : "#8B5CF6";

    const exists = await prisma.tag.findUnique({ where: { userId_name: { userId: user.id, name } } });
    if (exists) throw new ApiError(409, "标签已存在");

    const tag = await prisma.tag.create({ data: { userId: user.id, name, color } });
    await recordAudit({
      userId: user.id,
      action: "tag.create",
      objectType: "tag",
      objectId: tag.id,
      summary: `创建标签「${name}」`,
    });
    return ok({ id: tag.id });
  });
}
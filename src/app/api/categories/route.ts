import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";

export async function GET() {
  return api(async () => {
    const user = await requireApiUser();
    const categories = await prisma.knowledgeCategory.findMany({
      where: { userId: user.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        _count: { select: { knowledge: true, links: true, memories: true } },
      },
    });
    return ok({ items: categories });
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await readJson<{ name?: string; color?: string; parentId?: string | null; icon?: string }>(
      request,
    );
    const name = str(body.name, "分类名称", { required: true, max: 24 });
    const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || "")) ? String(body.color) : "#6366F1";

    let parentId: string | null = null;
    if (body.parentId) {
      const parent = await prisma.knowledgeCategory.findFirst({
        where: { id: body.parentId, userId: user.id },
      });
      if (!parent) throw new ApiError(400, "上级分类不存在");
      if (parent.parentId) throw new ApiError(400, "分类最多支持两级");
      parentId = parent.id;
    }

    const duplicate = await prisma.knowledgeCategory.findFirst({
      where: { userId: user.id, name, parentId },
    });
    if (duplicate) throw new ApiError(409, "同级下已存在同名分类");

    const category = await prisma.knowledgeCategory.create({
      data: { userId: user.id, name, color, parentId, icon: str(body.icon, "图标", { max: 20 }) || "folder" },
    });
    await recordAudit({
      userId: user.id,
      action: "category.create",
      objectType: "category",
      objectId: category.id,
      summary: `创建分类「${name}」`,
    });
    return ok({ id: category.id });
  });
}
import { api, ok, readJson, str, int, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { parseJson, z } from "@/lib/core/validate";

const memoryCreateSchema = z.object({
  title: z.string({ error: "不能为空" }).trim().min(1, "不能为空").max(200, "最多 200 个字符"),
  content: z.string({ error: "不能为空" }).trim().min(1, "不能为空").max(5000, "最多 5000 个字符"),
  categoryId: z.string().max(64).nullable().optional(),
  importance: z.coerce.number().int().min(1).max(5).optional(),
  origin: z.enum(["manual", "distilled", "ai_assisted"]).optional(),
  source: z.string().max(300, "最多 300 个字符").optional(),
});

export async function GET(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const url = new URL(request.url);
    const query = (url.searchParams.get("q") || "").trim();
    const rawStatus = url.searchParams.get("status") || "active";
    const status = ["all", "pending", "active", "archived", "rejected"].includes(rawStatus)
      ? rawStatus
      : "active";
    const page = int(url.searchParams.get("page"), 1, 1, 10_000);
    const pageSize = int(url.searchParams.get("pageSize"), 12, 1, 50);

    const where = {
      userId: user.id,
      ...(status === "all" ? {} : { status }),
      ...(query
        ? { OR: [{ title: { contains: query } }, { content: { contains: query } }] }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.memory.count({ where }),
      prisma.memory.findMany({
        where,
        orderBy: [{ importance: "desc" }, { updatedAt: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { category: true },
      }),
    ]);

    return ok({ total, page, pageSize, items });
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await parseJson(request, memoryCreateSchema, "记忆");

    const title = body.title;
    const content = body.content;
    const origin = body.origin ?? "manual";

    let categoryId: string | null = null;
    if (body.categoryId) {
      const category = await prisma.knowledgeCategory.findFirst({
        where: { id: body.categoryId, userId: user.id },
      });
      if (!category) throw new ApiError(400, "分类不存在或无权使用");
      categoryId = category.id;
    }

const memory = await prisma.memory.create({
      data: {
        userId: user.id,
        title,
        content,
        categoryId,
        importance: body.importance ?? 3,
        origin,
        // 长期记忆必须由用户确认：AI 辅助生成的一律待确认，且不进入检索范围
        confirmedByUser: origin !== "ai_assisted",
        status: origin === "ai_assisted" ? "pending" : "active",
        confidence: origin === "ai_assisted" ? 55 : 80,
        lastVerifiedAt: origin === "ai_assisted" ? null : new Date(),
        sourceType: origin === "ai_assisted" ? "manual" : "manual",
        source: body.source ?? "",
      },
    });

    await recordAudit({
      userId: user.id,
      action: "memory.create",
      objectType: "memory",
      objectId: memory.id,
      summary: `创建记忆「${title}」（来源：${origin}）`,
    });

    return ok({ id: memory.id });
  });
}
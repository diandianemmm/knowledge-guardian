import { api, ok } from "@/lib/http";
import { parseJson, z } from "@/lib/core/validate";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { NOTIFY_KINDS } from "@/lib/notify";

/**
 * 通知中心接口（P10.6）
 * GET  /api/notifications  最近 20 条 + 未读数 + 分类计数
 * POST /api/notifications  { id } 单条已读 / { all: true } 全部已读
 */
export async function GET() {
  return api(async () => {
    const user = await requireApiUser();
    const [items, unread, grouped] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { id: true, kind: true, title: true, body: true, href: true, readAt: true, createdAt: true },
      }),
      prisma.notification.count({ where: { userId: user.id, readAt: null } }),
      prisma.notification.groupBy({
        by: ["kind"],
        where: { userId: user.id, readAt: null },
        _count: { _all: true },
      }),
    ]);
    const counts: Record<string, number> = { system: 0, ai: 0, security: 0, data: 0 };
    for (const row of grouped) {
      if ((NOTIFY_KINDS as readonly string[]).includes(row.kind)) counts[row.kind] = row._count._all;
    }
    return ok({
      items: items.map((item) => ({
        id: item.id,
        kind: item.kind,
        title: item.title,
        body: item.body,
        href: item.href,
        read: Boolean(item.readAt),
        createdAt: item.createdAt.toISOString(),
      })),
      unread,
      counts,
    });
  });
}

const markSchema = z.object({ id: z.string().min(1).optional(), all: z.boolean().optional() });

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await parseJson(request, markSchema, "通知");
    const where = body.all
      ? { userId: user.id, readAt: null }
      : { userId: user.id, readAt: null, ...(body.id ? { id: body.id } : {}) };
    if (!body.all && !body.id) {
      return ok({ updated: 0, unread: await prisma.notification.count({ where: { userId: user.id, readAt: null } }) });
    }
    const result = await prisma.notification.updateMany({ where, data: { readAt: new Date() } });
    const unread = await prisma.notification.count({ where: { userId: user.id, readAt: null } });
    return ok({ updated: result.count, unread });
  });
}
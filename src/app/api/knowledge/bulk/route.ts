import { api, ok, readJson, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";

const ACTIONS = new Set(["favorite", "unfavorite", "archive", "unarchive", "delete", "restore"]);

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await readJson<{ ids?: string[]; action?: string }>(request);
    const ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === "string") : [];
    const action = String(body.action || "");
    if (ids.length === 0) throw new ApiError(400, "请至少选择一条知识");
    if (ids.length > 200) throw new ApiError(400, "单次批量操作最多 200 条");
    if (!ACTIONS.has(action)) throw new ApiError(400, "不支持的批量操作");

    const owned = await prisma.knowledge.findMany({
      where: { id: { in: ids }, userId: user.id },
      select: { id: true, title: true },
    });
    if (owned.length === 0) throw new ApiError(404, "没有可操作的知识");
    const ownedIds = owned.map((item) => item.id);

    const data: Record<string, unknown> = {};
    if (action === "favorite") data.isFavorite = true;
    if (action === "unfavorite") data.isFavorite = false;
    if (action === "archive") data.isArchived = true;
    if (action === "unarchive") data.isArchived = false;
    if (action === "delete") data.deletedAt = new Date();
    if (action === "restore") data.deletedAt = null;

    const result = await prisma.knowledge.updateMany({
      where: { id: { in: ownedIds }, userId: user.id },
      data,
    });

    await recordAudit({
      userId: user.id,
      action: "knowledge.bulk",
      objectType: "knowledge",
      objectId: ownedIds.slice(0, 5).join(","),
      summary: `批量${action}：${result.count} 条（${owned
        .slice(0, 3)
        .map((item) => item.title)
        .join("、")}${owned.length > 3 ? " 等" : ""}）`,
    });

    return ok({ count: result.count, skipped: ids.length - owned.length });
  });
}
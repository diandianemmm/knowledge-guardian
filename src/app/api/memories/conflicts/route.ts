import { api, ok } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { findConflicts } from "@/lib/memory-lifecycle";

/** 冲突检测建议：传入标题/正文（编辑已有记忆时传 id 排除自身），返回同库 active 记忆的候选 */
export async function GET(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const url = new URL(request.url);
    const id = (url.searchParams.get("id") || "").trim();
    let title = (url.searchParams.get("title") || "").trim();
    let content = (url.searchParams.get("content") || "").trim();

    if (id) {
      const existing = await prisma.memory.findFirst({ where: { id, userId: user.id } });
      if (!existing) return ok({ items: [] });
      title = title || existing.title;
      content = content || existing.content;
    }
    if (!title || !content) return ok({ items: [] });

    const items = await findConflicts(user.id, { title, content, excludeId: id || undefined });
    return ok({ items: items.map((item) => ({ ...item, updatedAt: item.updatedAt.toISOString() })) });
  });
}
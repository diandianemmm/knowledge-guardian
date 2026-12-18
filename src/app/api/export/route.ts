import { api, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { assertEmailVerified, requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";

function csvEscape(value: unknown) {
  const text = String(value ?? "").replace(/"/g, '""');
  return `"${text}"`;
}

export async function GET(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    assertEmailVerified(user);
    await enforce(request, "export", { userId: user.id });
    const url = new URL(request.url);
    const format = (url.searchParams.get("format") || "json").toLowerCase();
    if (!["json", "md", "csv"].includes(format)) {
      throw new ApiError(400, "仅支持 json / md / csv 三种导出格式");
    }

    const [knowledge, links, memories, categories, tags] = await Promise.all([
      prisma.knowledge.findMany({
        where: { userId: user.id, deletedAt: null },
        include: { category: true, tags: { include: { tag: true } } },
        orderBy: { createdAt: "asc" },
      }),
      prisma.link.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
      prisma.memory.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
      prisma.knowledgeCategory.findMany({ where: { userId: user.id } }),
      prisma.tag.findMany({ where: { userId: user.id } }),
    ]);

    const stamp = new Date().toISOString().slice(0, 10);
    const filenameBase = `knowledge-guardian-backup-${stamp}`;

    await recordAudit({
      userId: user.id,
      action: "data.export",
      objectType: "export",
      summary: `导出完整数据（${format.toUpperCase()}）：知识 ${knowledge.length}、链接 ${links.length}、记忆 ${memories.length}`,
    });

    if (format === "json") {
      const payload = {
        exportedAt: new Date().toISOString(),
        app: "Knowledge Guardian",
        version: 1,
        account: { email: user.email, name: user.name },
        categories: categories.map((item) => ({
          id: item.id,
          name: item.name,
          color: item.color,
          parentId: item.parentId,
        })),
        tags: tags.map((item) => ({ id: item.id, name: item.name, color: item.color })),
        knowledge: knowledge.map((item) => ({
          id: item.id,
          title: item.title,
          type: item.type,
          customType: item.customType,
          content: item.content,
          summary: item.summary,
          source: item.source,
          sourceUrl: item.sourceUrl,
          category: item.category?.name ?? "",
          tags: item.tags.map((entry) => entry.tag.name),
          isFavorite: item.isFavorite,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        })),
        links: links.map((item) => ({
          id: item.id,
          url: item.url,
          title: item.title,
          description: item.description,
          note: item.note,
          domain: item.domain,
          isFavorite: item.isFavorite,
          createdAt: item.createdAt,
        })),
        memories: memories.map((item) => ({
          id: item.id,
          title: item.title,
          content: item.content,
          importance: item.importance,
          origin: item.origin,
          status: item.status,
          source: item.source,
          createdAt: item.createdAt,
        })),
      };
      return new Response(JSON.stringify(payload, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename*=UTF-8''${filenameBase}.json`,
        },
      });
    }

    if (format === "md") {
      const parts: string[] = [
        `# 知识管家数据备份`,
        ``,
        `导出时间：${new Date().toLocaleString("zh-CN")}`,
        `账户：${user.email}`,
        `知识 ${knowledge.length} 条 · 链接 ${links.length} 条 · 记忆 ${memories.length} 条`,
        ``,
      ];
      for (const item of knowledge) {
        parts.push(`---`, ``, `## ${item.title}`, ``);
        parts.push(`> 类型：${item.type}${item.category ? `｜分类：${item.category.name}` : ""}${
          item.tags.length ? `｜标签：${item.tags.map((entry) => entry.tag.name).join("、")}` : ""
        }`, ``);
        parts.push(item.content || item.summary || "（无正文）", ``);
        if (item.sourceUrl) parts.push(`来源：${item.sourceUrl}`, ``);
      }
      parts.push(`---`, ``, `## 链接收藏`, ``);
      for (const item of links) {
        parts.push(`- [${item.title}](${item.url})${item.note ? ` — ${item.note}` : ""}`);
      }
      parts.push(``, `## 长期记忆`, ``);
      for (const item of memories) {
        parts.push(`- **${item.title}**（重要度 ${item.importance}）：${item.content}`);
      }
      return new Response(parts.join("\n"), {
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename*=UTF-8''${filenameBase}.md`,
        },
      });
    }

    const header = ["标题", "类型", "分类", "标签", "正文", "来源", "创建时间", "更新时间"];
    const rows = knowledge.map((item) =>
      [
        csvEscape(item.title),
        csvEscape(item.type),
        csvEscape(item.category?.name ?? ""),
        csvEscape(item.tags.map((entry) => entry.tag.name).join(";")),
        csvEscape(item.content.replace(/\r?\n/g, "\\n").slice(0, 20000)),
        csvEscape(item.sourceUrl || item.source),
        csvEscape(item.createdAt.toISOString()),
        csvEscape(item.updatedAt.toISOString()),
      ].join(","),
    );
    const csv = [header.join(","), ...rows].join("\n");
    return new Response(`\uFEFF${csv}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename*=UTF-8''${filenameBase}.csv`,
      },
    });
  });
}
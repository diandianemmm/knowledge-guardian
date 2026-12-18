import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { countWords } from "@/lib/utils";
import { enforce } from "@/lib/guards";

type ImportItem = { title: string; content: string; type: string; source: string; sourceUrl: string };

function parseCsv(text: string): ImportItem[] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let quoted = false;
  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
    row = [];
  };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") pushField();
    else if (char === "\n") pushRow();
    else if (char !== "\r") field += char;
  }
  pushRow();

  if (rows.length === 0) return [];
  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const titleIndex = header.findIndex((cell) => ["标题", "title", "名称", "name"].includes(cell));
  const contentIndex = header.findIndex((cell) => ["正文", "内容", "content", "body"].includes(cell));
  const body = rows.slice(1);
  return body
    .map((cells, index) => ({
      title:
        (titleIndex >= 0 ? cells[titleIndex] : cells[0])?.trim() ||
        `导入内容 ${index + 1}`,
      content: (contentIndex >= 0 ? cells[contentIndex] : cells.slice(1).join(",")) || "",
      type: "note",
      source: "CSV 导入",
      sourceUrl: "",
    }))
    .filter((item) => item.content.trim() || item.title.trim());
}

function parseMarkdown(text: string): ImportItem[] {
  const chunks = text.split(/\n-{3,}\s*\n/).filter((chunk) => chunk.trim());
  if (chunks.length <= 1) {
    const headingMatch = text.match(/^#\s+(.+)$/m);
    return [
      {
        title: headingMatch?.[1]?.trim() || "导入的文本",
        content: text.replace(/^#\s+.+$/m, "").trim(),
        type: "markdown",
        source: "Markdown 导入",
        sourceUrl: "",
      },
    ];
  }
  return chunks.map((chunk, index) => {
    const heading = chunk.match(/^#{1,3}\s+(.+)$/m);
    return {
      title: heading?.[1]?.trim() || `导入文档 ${index + 1}`,
      content: chunk.replace(/^#{1,3}\s+.+$/m, "").trim(),
      type: "markdown",
      source: "Markdown 导入",
      sourceUrl: "",
    };
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "import", { userId: user.id });
    const body = await readJson<{
      content?: string;
      format?: string;
      strategy?: string;
      preview?: boolean;
    }>(request);

    const raw = typeof body.content === "string" ? body.content : "";
    if (!raw.trim()) throw new ApiError(400, "导入内容为空");
    if (raw.length > 5_000_000) throw new ApiError(413, "导入内容过大（上限 5MB 文本）");

    const format = str(body.format, "格式") || "json";
    if (!["json", "md", "txt", "csv"].includes(format)) {
      throw new ApiError(400, "仅支持 json / md / txt / csv 格式");
    }
    const strategy = str(body.strategy, "重复处理") || "skip";
    if (!["skip", "duplicate", "overwrite"].includes(strategy)) {
      throw new ApiError(400, "重复处理策略只能是 skip / duplicate / overwrite");
    }

    let items: ImportItem[] = [];
    if (format === "json") {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new ApiError(400, "JSON 解析失败，请检查文件格式");
      }
      const source = Array.isArray(parsed)
        ? parsed
        : ((parsed as { knowledge?: unknown[]; items?: unknown[] }).knowledge ??
          (parsed as { items?: unknown[] }).items ??
          []);
      if (!Array.isArray(source)) throw new ApiError(400, "JSON 中没有可导入的 knowledge 数组");
      items = source
        .map((entry) => {
          const record = entry as Record<string, unknown>;
          return {
            title: String(record.title ?? record.name ?? "").trim(),
            content: String(record.content ?? record.body ?? ""),
            type: String(record.type ?? "note"),
            source: String(record.source ?? "JSON 导入"),
            sourceUrl: String(record.sourceUrl ?? ""),
          };
        })
        .filter((item) => item.title || item.content);
    } else if (format === "csv") {
      items = parseCsv(raw);
    } else {
      items = parseMarkdown(raw);
    }

    if (items.length === 0) throw new ApiError(400, "没有解析出可导入的条目");
    if (items.length > 1000) throw new ApiError(413, "单次最多导入 1000 条");

    const titles = items.map((item) => item.title.slice(0, 200));
    const existing = await prisma.knowledge.findMany({
      where: { userId: user.id, deletedAt: null, title: { in: titles } },
      select: { id: true, title: true },
    });
    const existingTitles = new Set(existing.map((item) => item.title));
    const duplicates = items.filter((item) => existingTitles.has(item.title.slice(0, 200)));

    if (body.preview) {
      return ok({
        preview: true,
        total: items.length,
        duplicates: duplicates.length,
        items: items.slice(0, 20).map((item) => ({
          title: item.title,
          type: item.type,
          length: item.content.length,
          duplicate: existingTitles.has(item.title.slice(0, 200)),
        })),
      });
    }

    let created = 0;
    let skipped = 0;
    let updated = 0;

    for (const item of items) {
      const title = (item.title || "未命名内容").slice(0, 200);
      const isDuplicate = existingTitles.has(title);
      if (isDuplicate && strategy === "skip") {
        skipped += 1;
        continue;
      }
      if (isDuplicate && strategy === "overwrite") {
        const target = existing.find((entry) => entry.title === title);
        if (target) {
          await prisma.knowledge.update({
            where: { id: target.id },
            data: {
              content: item.content.slice(0, 200_000),
              wordCount: countWords(item.content),
              source: item.source.slice(0, 300),
              sourceUrl: item.sourceUrl.slice(0, 1000),
            },
          });
          updated += 1;
          continue;
        }
      }
      const knowledge = await prisma.knowledge.create({
        data: {
          userId: user.id,
          title,
          type: ["text", "markdown", "link", "pdf", "image", "office", "note", "excerpt", "custom"].includes(
            item.type,
          )
            ? item.type
            : "note",
          content: item.content.slice(0, 200_000),
          wordCount: countWords(item.content),
          source: item.source.slice(0, 300),
          sourceUrl: item.sourceUrl.slice(0, 1000),
        },
      });
      await prisma.knowledgeVersion.create({
        data: {
          knowledgeId: knowledge.id,
          userId: user.id,
          version: 1,
          title,
          content: knowledge.content,
          changeNote: "导入创建",
        },
      });
      created += 1;
    }

    await recordAudit({
      userId: user.id,
      action: "data.import",
      objectType: "import",
      summary: `导入 ${format.toUpperCase()}：新建 ${created}、覆盖 ${updated}、跳过 ${skipped}（策略 ${strategy}）`,
    });
    await notify(user.id, {
      kind: "data",
      title: `导入完成（${format.toUpperCase()}）`,
      body: `新建 ${created} 条、覆盖 ${updated} 条、跳过 ${skipped} 条（策略 ${strategy}）`,
      href: "/knowledge",
    });

    return ok({ preview: false, total: items.length, created, updated, skipped });
  });
}
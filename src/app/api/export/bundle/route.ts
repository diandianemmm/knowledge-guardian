import crypto from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { api, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { assertEmailVerified, requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";
import { storageRoot } from "@/lib/storage-cleanup";

export const runtime = "nodejs";

function csvEscape(value: unknown) {
  const text = String(value ?? "").replace(/"/g, '""');
  return `"${text}"`;
}

function csvRow(values: unknown[]) {
  return values.map(csvEscape).join(",");
}

/**
 * 完整数据包导出：JSON / MD / CSV + 附件，附带 manifest.json（逐文件 SHA-256）。
 * 支持 Range 请求（206 + Content-Range），便于断点续传。
 */
export async function GET(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    assertEmailVerified(user);
    await enforce(request, "export", { userId: user.id });

    const [knowledge, links, memories, categories, tags, files] = await Promise.all([
      prisma.knowledge.findMany({
        where: { userId: user.id, deletedAt: null },
        include: { category: true, tags: { include: { tag: true } } },
        orderBy: { createdAt: "asc" },
      }),
      prisma.link.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
      prisma.memory.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
      prisma.knowledgeCategory.findMany({ where: { userId: user.id } }),
      prisma.tag.findMany({ where: { userId: user.id } }),
      prisma.fileAsset.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
    ]);

    const zip = new JSZip();
    const entries: { path: string; size: number; sha256: string }[] = [];
    const add = (entryPath: string, content: string | Buffer) => {
      const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
      zip.file(entryPath, buffer);
      entries.push({
        path: entryPath,
        size: buffer.length,
        sha256: crypto.createHash("sha256").update(buffer).digest("hex"),
      });
    };

    add(
      "knowledge.json",
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          account: { email: user.email, name: user.name },
          categories,
          tags,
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
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
          })),
          links,
          memories,
        },
        null,
        2,
      ),
    );

    add(
      "knowledge.md",
      knowledge
        .map((item) => `# ${item.title}\n\n> 类型：${item.type} · 更新：${item.updatedAt.toISOString()}\n\n${item.content ?? ""}\n`)
        .join("\n---\n\n"),
    );

    add(
      "links.csv",
      [
        csvRow(["title", "url", "status", "note", "createdAt"]),
        ...links.map((item) =>
          csvRow([item.title, item.url, item.fetchStatus, item.note, item.createdAt.toISOString()]),
        ),
      ].join("\r\n"),
    );

    add(
      "memories.csv",
      [
        csvRow(["title", "content", "source", "confidence", "createdAt"]),
        ...memories.map((item) =>
          csvRow([item.title, item.content, item.source, item.confidence, item.createdAt.toISOString()]),
        ),
      ].join("\r\n"),
    );

    const root = path.resolve(storageRoot());
    const skipped: { path: string; reason: string }[] = [];
    for (const file of files) {
      const absolute = path.resolve(root, file.storageKey);
      if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`)) {
        skipped.push({ path: `files/${file.filename}`, reason: "路径越界，已跳过" });
        continue;
      }
      try {
        const buffer = await fs.readFile(absolute);
        add(`files/${file.id}-${file.filename}`, buffer);
      } catch {
        skipped.push({ path: `files/${file.id}-${file.filename}`, reason: "文件不存在或不可读" });
      }
    }

    add(
      "README.txt",
      [
        "Knowledge Guardian 完整数据包",
        `导出时间：${new Date().toISOString()}`,
        "内容：knowledge.json（结构化）、knowledge.md（正文）、links.csv、memories.csv、files/（附件）",
        "manifest.json 记录每个条目的字节数与 SHA-256，可用于校验完整性。",
        "说明：不包含 API Key、会话与登录凭据。",
        "",
      ].join("\n"),
    );

    const manifest = {
      exportedAt: new Date().toISOString(),
      account: { email: user.email, name: user.name },
      counts: {
        knowledge: knowledge.length,
        links: links.length,
        memories: memories.length,
        files: files.length,
        entries: entries.length,
      },
      entries,
      skipped,
    };
    zip.file("manifest.json", JSON.stringify(manifest, null, 2));

    const buffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });

    await recordAudit({
      userId: user.id,
      action: "data.export",
      objectType: "export",
      summary: `导出完整数据包（ZIP，含附件）：知识 ${knowledge.length}、链接 ${links.length}、记忆 ${memories.length}、附件 ${entries.filter((entry) => entry.path.startsWith("files/")).length}`,
    });

    const stamp = new Date().toISOString().slice(0, 10);
    const headers: Record<string, string> = {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="knowledge-guardian-bundle-${stamp}.zip"`,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
      "Content-Encoding": "identity",
    };

    const total = buffer.length;
    const range = request.headers.get("range");
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (!match) throw new ApiError(416, "Range 头不合法", { headers: { "Content-Range": `bytes */${total}` } });
      const startText = match[1];
      const endText = match[2];
      const start = startText ? Number.parseInt(startText, 10) : total - Number.parseInt(endText || "0", 10);
      const end = endText ? Number.parseInt(endText, 10) : total - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
        throw new ApiError(416, "Range 超出文件长度", { headers: { "Content-Range": `bytes */${total}` } });
      }
      const boundedEnd = Math.min(end, total - 1);
      const slice = buffer.subarray(start, boundedEnd + 1);
      return new Response(new Uint8Array(slice), {
        status: 206,
        headers: {
          ...headers,
          "Content-Range": `bytes ${start}-${boundedEnd}/${total}`,
          "Content-Length": String(slice.length),
        },
      });
    }

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: { ...headers, "Content-Length": String(total) },
    });
  });
}
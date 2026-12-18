import { promises as fs } from "node:fs";
import path from "node:path";
import { api, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";

const STORAGE_DIR = process.env.STORAGE_DIR || "storage/uploads";

// 审查 P0-2：只让图片走 inline（配合 nosniff 安全预览），其余一律按附件下载
const INLINE_MIME = new Set(["image/png", "image/jpeg", "image/webp"]);

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const asset = await prisma.fileAsset.findFirst({ where: { id, userId: user.id } });
    if (!asset) throw new ApiError(404, "文件不存在或无权访问");

    const target = path.join(process.cwd(), STORAGE_DIR, asset.storageKey);
    let buffer: Buffer;
    try {
      buffer = await fs.readFile(target);
    } catch {
      throw new ApiError(410, "文件已不在存储中（可能被清理），请重新上传");
    }

    const inline = INLINE_MIME.has(asset.mimeType);
    const encodedName = encodeURIComponent(asset.filename);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": asset.mimeType || "application/octet-stream",
        "Content-Length": String(buffer.byteLength),
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodedName}`,
        "X-Content-Type-Options": "nosniff",
        "X-Download-Options": "noopen",
        "Cache-Control": "private, max-age=60",
      },
    });
  });
}
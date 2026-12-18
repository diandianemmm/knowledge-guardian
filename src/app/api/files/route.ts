import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { api, ok, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { ALLOWED_MIME } from "@/lib/constants";
import { enforce } from "@/lib/guards";
import { PayloadTooLargeError, assertContentLength } from "@/lib/body-limit";
import { assertDeclaredMatches } from "@/lib/file-signature";

const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 10);
const STORAGE_DIR = process.env.STORAGE_DIR || "storage/uploads";

const EXT_BY_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "text/markdown": "md",
  "text/plain": "txt",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "upload", { userId: user.id });

    // P0-1：解析 multipart 之前先卡请求体总大小（留 512KB 给分隔符与表单字段）
    try {
      assertContentLength(request, MAX_MB * 1024 * 1024 + 512 * 1024);
    } catch (error) {
      if (error instanceof PayloadTooLargeError) throw new ApiError(413, error.message);
      throw error;
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiError(400, "请求必须是 multipart/form-data");
    }

    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "没有收到文件");
    if (file.size === 0) throw new ApiError(400, "文件为空");
    if (file.size > MAX_MB * 1024 * 1024)
      throw new ApiError(413, `文件超过 ${MAX_MB} MB 限制`);

    const mime = file.type || "application/octet-stream";
    if (!ALLOWED_MIME.includes(mime)) {
      throw new ApiError(
        415,
        `不支持的文件类型：${mime || "未知"}。允许：PDF、PNG、JPG、WEBP、MD、TXT、DOCX、XLSX、PPTX`,
      );
    }

    const knowledgeId = form.get("knowledgeId");
    if (typeof knowledgeId === "string" && knowledgeId) {
      const knowledge = await prisma.knowledge.findFirst({
        where: { id: knowledgeId, userId: user.id },
      });
      if (!knowledge) throw new ApiError(400, "关联的知识不存在或无权访问");
    }

    const ext = EXT_BY_MIME[mime] ?? "bin";
    const storageKey = `${user.id}/${crypto.randomUUID()}.${ext}`;
    const target = path.join(process.cwd(), STORAGE_DIR, storageKey);
    await fs.mkdir(path.dirname(target), { recursive: true });
    const buffer = Buffer.from(await file.arrayBuffer());
    // P0-2：按文件头校验真实类型，声明与内容不一致直接拒绝
    assertDeclaredMatches(mime, buffer);
    await fs.writeFile(target, buffer);

    const asset = await prisma.fileAsset.create({
      data: {
        userId: user.id,
        knowledgeId: typeof knowledgeId === "string" && knowledgeId ? knowledgeId : null,
        filename: file.name.slice(0, 200) || `upload.${ext}`,
        mimeType: mime,
        size: file.size,
        storageKey,
      },
    });

    await recordAudit({
      userId: user.id,
      action: "file.upload",
      objectType: "file",
      objectId: asset.id,
      summary: `上传文件 ${asset.filename}（${(file.size / 1024).toFixed(1)} KB）`,
    });

    return ok({
      id: asset.id,
      filename: asset.filename,
      mimeType: asset.mimeType,
      size: asset.size,
      url: `/api/files/${asset.id}`,
    });
  });
}
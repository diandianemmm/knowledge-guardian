import { promises as fs } from "node:fs";
import path from "node:path";
import { api, ok, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { enforce } from "@/lib/guards";
import { EXTRACTABLE_MIMES, extractText } from "@/lib/extract";
import { indexKnowledge } from "@/lib/indexer";
import { resolveEmbedding } from "@/lib/embedding";
import { countWords } from "@/lib/utils";
import { logger, errorFields } from "@/lib/core/logger";

const STORAGE_DIR = process.env.STORAGE_DIR || "storage/uploads";

/**
 * 3.0 · 附件文本抽取 + 建索引
 *
 * 流程：读取原文件 → 解析文本 → 生成/更新一条「附件文本」知识（type=excerpt）
 *      → 与原知识建立 derived_from 关系 → 分块 + 向量（若已配置 Embedding）。
 * 结果写回 FileAsset.extractStatus / extractedKnowledgeId，扫描件等空文本标记 skipped。
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    await enforce(request, "upload", { userId: user.id });

    const { id } = await ctx.params;
    const asset = await prisma.fileAsset.findFirst({ where: { id, userId: user.id } });
    if (!asset) throw new ApiError(404, "附件不存在或无权访问");

    if (!EXTRACTABLE_MIMES.has(asset.mimeType)) {
      throw new ApiError(
        400,
        "该类型不支持文本提取（支持 PDF / DOCX / XLSX / PPTX / TXT / MD）",
      );
    }

    const filePath = path.join(process.cwd(), STORAGE_DIR, asset.storageKey);
    let buffer: Buffer;
    try {
      buffer = await fs.readFile(filePath);
    } catch {
      await prisma.fileAsset.update({
        where: { id: asset.id },
        data: { extractStatus: "failed", extractError: "原始文件不存在或不可读" },
      });
      throw new ApiError(410, "原始文件不存在或不可读，可能已被清理");
    }

    let text = "";
    let pages = 0;
    let warning = "";
    try {
      const result = await extractText(asset.mimeType, buffer, asset.filename);
      text = result.text;
      pages = result.pages;
      warning = result.warning;
    } catch (error) {
      logger.error("file.extract.failed", { userId: user.id, fileId: asset.id, ...errorFields(error) });
      await prisma.fileAsset.update({
        where: { id: asset.id },
        data: { extractStatus: "failed", extractError: (error as Error).message.slice(0, 300) },
      });
      throw new ApiError(422, `文本提取失败：${(error as Error).message.slice(0, 120)}`);
    }

    if (!text.trim()) {
      await prisma.fileAsset.update({
        where: { id: asset.id },
        data: {
          extractStatus: "skipped",
          extractError: warning || "未提取到文本（可能是扫描件或空文档）",
          extractedAt: new Date(),
        },
      });
      return ok({
        status: "skipped",
        fileId: asset.id,
        chars: 0,
        pages,
        message: warning || "未提取到文本（可能是扫描件或空文档），未生成索引",
      });
    }

    const title = `附件文本：${asset.filename}`.slice(0, 200);
    const summary = text.replace(/\s+/g, " ").slice(0, 200);

    let knowledgeId = asset.extractedKnowledgeId || "";
    let created = false;

    if (knowledgeId) {
      const existing = await prisma.knowledge.findFirst({
        where: { id: knowledgeId, userId: user.id, deletedAt: null },
      });
      if (!existing) knowledgeId = "";
    }

    if (!knowledgeId) {
      const knowledge = await prisma.knowledge.create({
        data: {
          userId: user.id,
          title,
          type: "excerpt",
          content: text,
          summary,
          source: `附件抽取 · ${asset.filename}`,
          wordCount: countWords(text),
          versions: {
            create: { userId: user.id, version: 1, title, content: text, changeNote: "附件文本抽取" },
          },
        },
      });
      knowledgeId = knowledge.id;
      created = true;
    } else {
      const last = await prisma.knowledgeVersion.findFirst({
        where: { knowledgeId },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      await prisma.knowledge.update({
        where: { id: knowledgeId },
        data: { content: text, summary, wordCount: countWords(text) },
      });
      await prisma.knowledgeVersion.create({
        data: {
          knowledgeId,
          userId: user.id,
          version: (last?.version ?? 0) + 1,
          title,
          content: text,
          changeNote: "重新抽取附件文本",
        },
      });
    }

    // 与原知识建立 derived_from 关系（去重）
    if (asset.knowledgeId && asset.knowledgeId !== knowledgeId) {
      const exists = await prisma.knowledgeRelation.findFirst({
        where: {
          userId: user.id,
          sourceType: "knowledge",
          sourceId: knowledgeId,
          targetType: "knowledge",
          targetId: asset.knowledgeId,
          relationType: "derived_from",
        },
      });
      if (!exists) {
        await prisma.knowledgeRelation.create({
          data: {
            userId: user.id,
            sourceType: "knowledge",
            sourceId: knowledgeId,
            targetType: "knowledge",
            targetId: asset.knowledgeId,
relationType: "derived_from",
            note: `附件「${asset.filename}」抽取文本`,
            origin: "extract",
            status: "confirmed",
            confidence: 100,
          },
        });
      }
    }

    const provider = await resolveEmbedding(user.id);
    const index = await indexKnowledge(user.id, knowledgeId, provider);

    await prisma.fileAsset.update({
      where: { id: asset.id },
      data: {
        extractStatus: "done",
        extractedKnowledgeId: knowledgeId,
        extractError: "",
        extractedAt: new Date(),
      },
    });

    await recordAudit({
      userId: user.id,
      action: "file.extract",
      objectType: "file",
      objectId: asset.id,
      summary: `抽取附件「${asset.filename}」文本 ${text.length} 字，分块 ${index.chunks}，向量 ${index.embedded}`,
    });

    return ok({
      status: "done",
      fileId: asset.id,
      knowledgeId,
      created,
      chars: text.length,
      pages,
      chunks: index.chunks,
      embedded: index.embedded,
      warning,
    });
  });
}
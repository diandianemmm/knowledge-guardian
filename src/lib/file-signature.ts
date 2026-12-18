import { ApiError } from "./http";

/**
 * 上传文件内容鉴定（审查 P0-2）：不信任客户端声明的 MIME，
 * 按文件头/容器结构判定真实类型，与声明不一致直接拒绝。
 */

export type SignatureKind = "pdf" | "png" | "jpeg" | "webp" | "zip" | "text" | "unknown";

const ZIP_MIMES = new Set([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

const MIME_KIND: Record<string, SignatureKind> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpeg",
  "image/webp": "webp",
  "text/markdown": "text",
  "text/plain": "text",
};

function isMostlyText(buffer: Buffer) {
  const sample = buffer.subarray(0, 512);
  if (sample.includes(0)) return false;
  let printable = 0;
  for (const byte of sample) {
    if (byte === 9 || byte === 10 || byte === 13 || (byte >= 32 && byte !== 127)) printable += 1;
  }
  return sample.length > 0 && printable / sample.length >= 0.9;
}

export function detectSignature(buffer: Buffer): SignatureKind {
  if (buffer.length < 4) return isMostlyText(buffer) ? "text" : "unknown";
  const head = buffer.subarray(0, 8);
  if (head.subarray(0, 4).toString("latin1") === "%PDF") return "pdf";
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return "png";
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpeg";
  if (head.subarray(0, 4).toString("latin1") === "RIFF" && buffer.subarray(8, 12).toString("latin1") === "WEBP") {
    return "webp";
  }
  if (head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05 || head[2] === 0x07)) return "zip";
  if (isMostlyText(buffer)) return "text";
  return "unknown";
}

const KIND_LABEL: Record<SignatureKind, string> = {
  pdf: "PDF",
  png: "PNG",
  jpeg: "JPEG",
  webp: "WEBP",
  zip: "ZIP 容器（DOCX/XLSX/PPTX）",
  text: "纯文本",
  unknown: "无法识别的二进制",
};

/**
 * 校验声明的 MIME 与实际文件头是否一致；不一致抛 415。
 * Office 三种格式同为 ZIP 容器，只校验「确实是 ZIP」，不再解析内部结构。
 */
export function assertDeclaredMatches(mime: string, buffer: Buffer) {
  const expected: SignatureKind = ZIP_MIMES.has(mime) ? "zip" : (MIME_KIND[mime] ?? "unknown");
  const actual = detectSignature(buffer);
  if (expected === "unknown") {
    throw new ApiError(415, `不支持的文件类型：${mime || "未知"}`);
  }
  if (actual !== expected) {
    throw new ApiError(
      415,
      `文件内容与声明类型不一致：声明 ${mime}，实际检测为${KIND_LABEL[actual]}，已拒绝保存`,
    );
  }
}
/**
 * 请求体大小限制（审查 P0-1 / P1-5）。
 * 先看 Content-Length 尽早拒绝，再对无长度或长度不可信的分块请求做流式计数上限。
 * 为避免与 http.ts 形成循环依赖，这里用独立错误类型，由调用方转成 ApiError。
 */

export class PayloadTooLargeError extends Error {
  status = 413;
  constructor(message: string) {
    super(message);
    this.name = "PayloadTooLargeError";
  }
}

export const JSON_BODY_LIMIT = Number(process.env.JSON_BODY_LIMIT_BYTES || 2 * 1024 * 1024);

export function formatMb(bytes: number) {
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

/** 有 Content-Length 时直接判定，避免把超大请求读进内存 */
export function assertContentLength(request: Request, maxBytes: number) {
  const raw = request.headers.get("content-length");
  if (!raw) return;
  const size = Number(raw);
  if (Number.isFinite(size) && size > maxBytes) {
    throw new PayloadTooLargeError(`请求体超过 ${formatMb(maxBytes)} 限制`);
  }
}

/** 流式读取文本请求体，累计字节超限立即中断（不依赖 Content-Length） */
export async function readBodyLimited(request: Request, maxBytes = JSON_BODY_LIMIT): Promise<string> {
  assertContentLength(request, maxBytes);
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new PayloadTooLargeError(`请求体超过 ${formatMb(maxBytes)} 限制`);
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
}
import { NextResponse } from "next/server";
import { JSON_BODY_LIMIT, PayloadTooLargeError, readBodyLimited } from "./body-limit";
import { logger, errorFields } from "./core/logger";

export class ApiError extends Error {
  status: number;
  extra: Record<string, unknown>;

  constructor(status: number, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.name = "ApiError";
    this.extra = extra;
  }
}

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

export function fail(message: string, status = 400, extra: Record<string, unknown> = {}) {
  const { headers: rawHeaders, ...rest } = extra as { headers?: Record<string, string> } & Record<string, unknown>;
  return NextResponse.json({ ok: false, error: message, ...rest }, { status, headers: rawHeaders });
}

/** 统一异常收敛：业务异常返回真实原因，未知异常返回 500 且不泄露堆栈 */
export async function api(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status, error.extra);
    logger.error("api.unhandled", errorFields(error));
    return fail("服务器内部错误，请稍后重试", 500);
  }
}

/** 统一 JSON 请求体上限：先查 Content-Length，再流式计数，避免超大 JSON 直接进内存 */
export async function readJson<T>(request: Request, maxBytes = JSON_BODY_LIMIT): Promise<T> {
  let text: string;
  try {
    text = await readBodyLimited(request, maxBytes);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) throw new ApiError(413, error.message);
    throw new ApiError(400, "读取请求体失败");
  }
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError(400, "请求体不是合法 JSON");
  }
}

export function str(value: unknown, field: string, opts: { required?: boolean; max?: number; min?: number } = {}) {
  if (value === undefined || value === null) {
    if (opts.required) throw new ApiError(400, `${field} 不能为空`);
    return "";
  }
  if (typeof value !== "string") throw new ApiError(400, `${field} 必须是字符串`);
  const trimmed = value.trim();
  if (opts.required && !trimmed) throw new ApiError(400, `${field} 不能为空`);
  if (opts.min && trimmed.length < opts.min) throw new ApiError(400, `${field} 至少 ${opts.min} 个字符`);
  if (opts.max && trimmed.length > opts.max) throw new ApiError(400, `${field} 最多 ${opts.max} 个字符`);
  return trimmed;
}

export function bool(value: unknown, fallback = false) {
  return typeof value === "boolean" ? value : fallback;
}

export function int(value: unknown, fallback: number, min: number, max: number) {
  const n = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}
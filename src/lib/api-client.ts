"use client";

/**
 * 前端 API 调用包装：
 * - 写请求自动带上 X-CSRF-Token（从 kg_csrf Cookie 读取，与服务端双提交比对）
 * - 统一处理 403（会话/来源校验失败）与 429（超限，带 Retry-After）
 * - 不改变响应体格式，调用方仍按 { ok, data | error } 解析
 */

const CSRF_COOKIE = "kg_csrf";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function readCookie(name: string) {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : "";
}

export class ApiClientError extends Error {
  status: number;
  retryAfter: number;

  constructor(status: number, message: string, retryAfter = 0) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method || "GET").toUpperCase();
  const headers = new Headers(init.headers);

  if (!SAFE_METHODS.has(method)) {
    const token = readCookie(CSRF_COOKIE);
    if (token) headers.set("X-CSRF-Token", token);
  }

  return fetch(input, { ...init, method, headers });
}

/** 读取 JSON 并把非 2xx 转成带状态码的错误，便于统一提示 */
export async function apiJson<T>(input: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(input, init);
  const text = await response.text();
  let payload: { ok?: boolean; data?: T; error?: string; retryAfter?: number } = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = {};
  }
  if (!response.ok) {
    const message =
      payload.error ||
      (response.status === 403
        ? "会话校验失败，请刷新页面后重试"
        : response.status === 429
          ? "请求过于频繁，请稍后重试"
          : `请求失败（${response.status}）`);
    throw new ApiClientError(response.status, message, payload.retryAfter ?? 0);
  }
  return payload.data as T;
}
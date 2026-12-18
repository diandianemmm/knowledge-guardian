import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { ApiError } from "./http";
import { ipFamily, isPrivateAddress, stripBrackets } from "./ip";

/**
 * 服务端出口安全层（统一收口链接抓取与模型请求的 SSRF 风险）。
 *
 * 修复审查报告 P0：模型 baseUrl 曾可填任意地址（127.0.0.1、169.254.169.254 等）。
 * 修复审查报告 P1：校验与实际请求之间存在 DNS 重绑定窗口。
 *
 * 做法：每次请求前重新解析并校验目标地址，然后把连接的 lookup 固定到校验通过的 IP，
 * 域名不再参与寻址，因此「校验后把 DNS 改到内网」无法生效；重定向由调用方逐跳校验。
 */

export type EndpointPolicy = {
  /** 是否允许内网地址（本地抓取 / 本地大模型需要显式开启） */
  allowPrivate: boolean;
  /** 报错文案里的对象名，例如「模型地址」「链接地址」 */
  label: string;
};

export type ResolvedEndpoint = {
  url: URL;
  address: string;
  family: 4 | 6;
};

export type PinnedResponse = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
  address: string;
};

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata",
  "metadata.google.internal",
  "instance-data",
  "metadata.tencentyun.com",
]);

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".localdomain", ".lan"];

export function normalizeHttpUrl(raw: string, label = "URL"): string {
  const value = (raw || "").trim();
  if (!value) throw new ApiError(400, `${label}不能为空`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ApiError(400, `${label}必须是合法的 http/https URL`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ApiError(400, `${label}仅支持 http / https 协议`);
  }
  if (url.username || url.password) {
    throw new ApiError(400, `${label}不能包含用户名或密码`);
  }
  return url.toString();
}

/**
 * 解析并校验目标地址；返回首个可用地址供后续连接固定使用。
 * 域名解析结果中只要有一个内网 / 保留地址就整体拒绝。
 */
export async function resolveEndpoint(raw: string, policy: EndpointPolicy): Promise<ResolvedEndpoint> {
  const normalized = normalizeHttpUrl(raw, policy.label);
  const url = new URL(normalized);
  const host = stripBrackets(url.hostname);

  if (!host) throw new ApiError(400, `${policy.label}缺少主机名`);

  if (policy.allowPrivate) {
    if (net.isIP(host)) return { url, address: host, family: ipFamily(host) };
    const resolved = await dns.lookup(host, { all: false }).catch(() => null);
    if (!resolved) throw new ApiError(400, `${policy.label}的域名无法解析：${host}`);
    return { url, address: resolved.address, family: ipFamily(resolved.address) };
  }

  if (BLOCKED_HOSTNAMES.has(host) || BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    throw new ApiError(
      400,
      `出于安全考虑，${policy.label}不能指向本机、内网或云元数据地址（localhost / *.local / metadata 等）`,
    );
  }

  if (net.isIP(host)) {
    if (isPrivateAddress(host)) {
      throw new ApiError(
        400,
        `${policy.label}不能指向内网或保留 IP（如 127.0.0.1、10.x、192.168.x、169.254.169.254、::1）`,
      );
    }
    return { url, address: host, family: ipFamily(host) };
  }

  const records = await dns.lookup(host, { all: true, verbatim: true }).catch(() => []);
  if (records.length === 0) {
    throw new ApiError(400, `${policy.label}的域名无法解析：${host}，请检查拼写或网络`);
  }
  for (const record of records) {
    if (isPrivateAddress(record.address)) {
      throw new ApiError(400, `域名 ${host} 解析到内网地址（${record.address}），已拒绝访问`);
    }
  }
  const first = records[0];
  return { url, address: first.address, family: ipFamily(first.address) };
}

function assertHeaderSafe(headers: Record<string, string>) {
  for (const [key, value] of Object.entries(headers)) {
    if (!/^[A-Za-z0-9-]+$/.test(key) || /[\r\n]/.test(value)) {
      throw new ApiError(400, "请求头包含非法字符，已阻止发送");
    }
  }
}

export const MODEL_ENDPOINT_POLICY: EndpointPolicy = {
  allowPrivate: process.env.ALLOW_PRIVATE_MODEL_URL === "true",
  label: "模型地址",
};

/**
 * 以「校验过的 IP」发起请求，不跟随重定向（3xx 原样返回由调用方处理）。
 * 响应体超过 maxBytes 立即中断，避免被超大响应拖住。
 */
export async function requestPinned(options: {
  url: URL | string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs: number;
  maxBytes: number;
  policy: EndpointPolicy;
}): Promise<PinnedResponse> {
  const target = typeof options.url === "string" ? options.url : options.url.toString();
  const endpoint = await resolveEndpoint(target, options.policy);
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  assertHeaderSafe(headers);
  if (options.body !== undefined) headers["Content-Length"] = String(Buffer.byteLength(options.body));

  const transport = endpoint.url.protocol === "https:" ? https : http;
  const hostname = stripBrackets(endpoint.url.hostname);

  return await new Promise<PinnedResponse>((resolve, reject) => {
    let settled = false;
    const finish = (error: Error | null, value?: PinnedResponse) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else if (value) resolve(value);
    };

    const request = transport.request(
      {
        protocol: endpoint.url.protocol,
        hostname,
        port: endpoint.url.port || undefined,
        path: `${endpoint.url.pathname}${endpoint.url.search}`,
        method,
        headers,
        servername: hostname,
        timeout: options.timeoutMs,
        rejectUnauthorized: true,
        // DNS 重绑定防护：连接阶段固定使用刚刚校验过的地址
        lookup: ((_host: string, lookupOptions: unknown, callback: (
            err: Error | null,
            address?: string | { address: string; family: number } | Array<{ address: string; family: number }>,
            family?: number,
          ) => void) => {
          const wantsAll = Boolean((lookupOptions as { all?: boolean } | undefined)?.all);
          if (wantsAll) callback(null, [{ address: endpoint.address, family: endpoint.family }]);
          else callback(null, endpoint.address, endpoint.family);
        }) as unknown as undefined,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let total = 0;
        const limit = options.maxBytes;
        response.on("data", (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > limit) {
            request.destroy();
            finish(new ApiError(502, `${options.policy.label}返回内容过大，已中断`));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          finish(null, {
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks),
            address: endpoint.address,
          });
        });
        response.on("error", (error) => finish(error));
      },
    );

    request.on("timeout", () => {
      request.destroy();
      finish(new ApiError(504, `${options.policy.label}响应超时（${options.timeoutMs} 毫秒）`));
    });
    request.on("error", (error) => {
      finish(new ApiError(502, `无法连接${options.policy.label}：${error.message}`));
    });
    request.end(options.body);
  });
}

/** 模型地址专用：校验 + 固定 IP 的 POST JSON 请求，拒绝重定向。 */
export async function postJsonToModel(options: {
  baseUrl: string;
  path: string;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
}): Promise<{ status: number; text: string }> {
  const baseUrl = normalizeHttpUrl(options.baseUrl, "API 地址");
  const base = new URL(baseUrl);
  const path = `${base.pathname.replace(/\/+$/, "")}${options.path.startsWith("/") ? options.path : `/${options.path}`}`;
  const response = await requestPinned({
    url: `${base.origin}${path}`,
    method: "POST",
    headers: options.headers,
    body: options.body,
    timeoutMs: options.timeoutMs,
    maxBytes: 1024 * 1024,
    policy: MODEL_ENDPOINT_POLICY,
  });
  if (response.status >= 300 && response.status < 400) {
    throw new ApiError(400, `模型地址返回了重定向（${response.status}），已阻止跟随，请直接填写最终地址`);
  }
  return { status: response.status, text: response.body.toString("utf8") };
}

export type ModelStream = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: http.IncomingMessage;
  address: string;
  /** 主动关闭连接（客户端中断 / 超时） */
  close: () => void;
};

/**
 * 模型专用：带流式响应体的请求。安全策略与 requestPinned 一致
 * （每次解析 + 校验，连接固定到已校验 IP，不跟随重定向），只是响应体不缓冲。
 */
export async function openModelStream(options: {
  baseUrl: string;
  path: string;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<ModelStream> {
  const baseUrl = normalizeHttpUrl(options.baseUrl, "API 地址");
  const base = new URL(baseUrl);
  const path = `${base.pathname.replace(/\/+$/, "")}${options.path.startsWith("/") ? options.path : `/${options.path}`}`;
  const endpoint = await resolveEndpoint(`${base.origin}${path}`, MODEL_ENDPOINT_POLICY);
  const headers: Record<string, string> = { ...options.headers };
  assertHeaderSafe(headers);
  headers["Content-Length"] = String(Buffer.byteLength(options.body));

  const transport = endpoint.url.protocol === "https:" ? https : http;
  const hostname = stripBrackets(endpoint.url.hostname);

  return await new Promise<ModelStream>((resolve, reject) => {
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    const request = transport.request(
      {
        protocol: endpoint.url.protocol,
        hostname,
        port: endpoint.url.port || undefined,
        path: `${endpoint.url.pathname}${endpoint.url.search}`,
        method: "POST",
        headers,
        servername: hostname,
        timeout: options.timeoutMs,
        rejectUnauthorized: true,
        lookup: ((_host: string, lookupOptions: unknown, callback: (
            err: Error | null,
            address?: string | { address: string; family: number } | Array<{ address: string; family: number }>,
            family?: number,
          ) => void) => {
          const wantsAll = Boolean((lookupOptions as { all?: boolean } | undefined)?.all);
          if (wantsAll) callback(null, [{ address: endpoint.address, family: endpoint.family }]);
          else callback(null, endpoint.address, endpoint.family);
        }) as unknown as undefined,
      },
      (response) => {
        const status = response.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          response.destroy();
          request.destroy();
          fail(new ApiError(400, `模型地址返回了重定向（${status}），已阻止跟随，请直接填写最终地址`));
          return;
        }
        if (status < 200 || status >= 300) {
          // 错误体通常很小：读满 64KB 后按真实原因返回
          const chunks: Buffer[] = [];
          let total = 0;
          response.on("data", (chunk: Buffer) => {
            total += chunk.byteLength;
            if (total <= 64 * 1024) chunks.push(chunk);
          });
          response.on("end", () => {
            const text = Buffer.concat(chunks).toString("utf8");
            let message = text.slice(0, 200) || `HTTP ${status}`;
            try {
              const parsed = JSON.parse(text) as { error?: { message?: string }; message?: string };
              message = parsed.error?.message || parsed.message || message;
            } catch {
              /* 保留原始文本 */
            }
            fail(
              new ApiError(
                status === 401 ? 401 : 502,
                status === 401
                  ? `模型服务拒绝认证（401）：请检查 API Key。原始信息：${message}`
                  : `模型服务返回错误（${status}）：${message}`,
              ),
            );
          });
          response.on("error", (error) => fail(new ApiError(502, `读取模型错误响应失败：${error.message}`)));
          return;
        }
        settled = true;
        const close = () => {
          response.destroy();
          request.destroy();
        };
        if (options.signal) {
          if (options.signal.aborted) close();
          else options.signal.addEventListener("abort", close, { once: true });
        }
        resolve({ status, headers: response.headers, body: response, address: endpoint.address, close });
      },
    );

    request.on("timeout", () => {
      request.destroy();
      fail(new ApiError(504, `模型响应超时（${options.timeoutMs} 毫秒）`));
    });
    request.on("error", (error) => fail(new ApiError(502, `无法连接模型服务：${error.message}`)));
    request.end(options.body);
  });
}

/** 兼容旧调用点：模型地址校验 */
export async function assertModelEndpoint(raw: string): Promise<ResolvedEndpoint> {
  return await resolveEndpoint(raw, MODEL_ENDPOINT_POLICY);
}
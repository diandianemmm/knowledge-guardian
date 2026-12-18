import dns from "node:dns/promises";
import net from "node:net";
import { ApiError } from "./http";
import { isPrivateAddress, stripBrackets } from "./ip";
import { requestPinned, type EndpointPolicy } from "./outbound";

const TIMEOUT_MS = Number(process.env.FETCH_TIMEOUT_MS || 8000);
const MAX_BYTES = Number(process.env.FETCH_MAX_BYTES || 512 * 1024);
const MAX_REDIRECTS = Number(process.env.FETCH_MAX_REDIRECTS || 3);
const ALLOW_PRIVATE = process.env.ALLOW_PRIVATE_FETCH === "true";

const FETCH_POLICY: EndpointPolicy = { allowPrivate: ALLOW_PRIVATE, label: "链接地址" };

/** 保存阶段的快速校验：仅允许公网 http/https，本机/内网/保留地址一律拒绝 */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError(400, "URL 格式不正确，请包含 http:// 或 https://");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ApiError(400, "仅支持 http / https 链接");
  }
  if (ALLOW_PRIVATE) return url;

  const hostname = stripBrackets(url.hostname);
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new ApiError(400, "出于安全考虑，不允许访问本机或内网地址");
  }
  if (net.isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw new ApiError(400, "不允许访问内网 IP 地址");
    return url;
  }
  const records = await dns.lookup(hostname, { all: true, verbatim: true }).catch(() => []);
  if (records.length === 0) throw new ApiError(400, "域名解析失败，无法抓取该链接");
  for (const record of records) {
    if (isPrivateAddress(record.address)) {
      throw new ApiError(400, "该域名解析到内网地址，已阻止抓取");
    }
  }
  return url;
}

/** 按 charset 解码抓取到的 HTML（未声明时按 UTF-8，失败回退 latin1，绝不吞错丢字） */
function decodeHtml(buffer: Buffer) {
  const charsetMatch = buffer.toString("latin1", 0, 2000).match(/charset=["']?([\w-]+)/i);
  const charset = charsetMatch?.[1]?.toLowerCase() || "utf-8";
  try {
    return new TextDecoder(charset).decode(buffer);
  } catch {
    return buffer.toString("utf8");
  }
}

function pick(pattern: RegExp, html: string) {
  const match = pattern.exec(html);
  return match?.[1]?.trim() ?? "";
}

function decodeEntities(text: string) {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)));
}

export type PageMeta = {
  finalUrl: string;
  title: string;
  description: string;
  image: string;
  domain: string;
  fetchedAt: string;
};

/**
 * 抓取网页标题 / 描述 / 封面。
 *
 * P1 修复：不再使用「先 assertPublicUrl 校验、再 fetch 请求」的两段式流程。
 * 每一跳（含每一次重定向）都在 requestPinned 内重新解析并校验目标地址，
 * 连接通过 lookup 固定到刚校验过的 IP，DNS 在校验与连接之间被改写也无法生效。
 */
export async function fetchPageMeta(rawUrl: string): Promise<PageMeta> {
  let current = new URL(rawUrl);

  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
    const response = await requestPinned({
      url: current,
      method: "GET",
      headers: {
        "User-Agent": "KnowledgeGuardianBot/1.0 (+personal knowledge collection)",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      },
      timeoutMs: TIMEOUT_MS,
      maxBytes: MAX_BYTES,
      policy: FETCH_POLICY,
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.location;
      const target = Array.isArray(location) ? location[0] : location;
      if (!target) throw new ApiError(502, "目标网站返回重定向但缺少跳转地址");
      if (redirect === MAX_REDIRECTS) throw new ApiError(400, "重定向次数过多，已停止抓取");
      current = new URL(target, current);
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      throw new ApiError(502, `目标网站返回 ${response.status}，可手动补充标题与描述`);
    }
    const rawType = response.headers["content-type"];
    const contentType = Array.isArray(rawType) ? rawType.join(";") : rawType || "";
    if (!contentType.includes("html") && !contentType.includes("xml")) {
      throw new ApiError(400, "目标不是网页（Content-Type 非 HTML），请直接补充信息");
    }

    const html = decodeHtml(response.body);
    const title =
      decodeEntities(pick(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i, html)) ||
      decodeEntities(pick(/<title[^>]*>([\s\S]*?)<\/title>/i, html)) ||
      current.hostname;
    const description =
      decodeEntities(
        pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i, html),
      ) ||
      decodeEntities(
        pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i, html),
      );
    const rawImage = pick(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i, html);
    let image = "";
    if (rawImage) {
      try {
        const resolved = new URL(rawImage, current);
        if (resolved.protocol === "https:" || resolved.protocol === "http:") image = resolved.toString();
      } catch {
        image = "";
      }
    }

    return {
      finalUrl: current.toString(),
      title: title.slice(0, 300),
      description: description.slice(0, 600),
      image,
      domain: current.hostname.replace(/^www\./, ""),
      fetchedAt: new Date().toISOString(),
    };
  }

  throw new ApiError(400, "抓取失败：重定向异常");
}
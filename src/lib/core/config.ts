/**
 * 3.0 · 统一配置
 *
 * 所有运行期开关集中在这里读取，避免散落 process.env（易漏、易拼错）。
 * 数值都有上下界，超过范围按边界收敛，并在读取时不抛错。
 */

function num(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

function flag(name: string, fallback = false): boolean {
  const raw = (process.env[name] || "").toLowerCase();
  if (!raw) return fallback;
  return raw === "true" || raw === "1" || raw === "yes";
}

export const config = {
  jsonBodyLimitBytes: num("JSON_BODY_LIMIT_BYTES", 2 * 1024 * 1024, 64 * 1024, 16 * 1024 * 1024),
  uploadMb: num("MAX_UPLOAD_MB", 10, 1, 200),
  trustProxyHeaders: flag("TRUST_PROXY_HEADERS", false),
  trustedProxyHops: num("TRUSTED_PROXY_HOPS", 1, 1, 10),
  aiConcurrencyLimit: num("AI_CONCURRENCY_LIMIT", 2, 1, 32),
  aiConcurrencyTtlMs: num("AI_CONCURRENCY_TTL_MS", 120_000, 10_000, 900_000),
  csrfMode: (process.env.CSRF_MODE || "enforce").toLowerCase(),
  embeddingProvider: (process.env.EMBEDDING_PROVIDER || "").toLowerCase(),
  embeddingModel: process.env.OPENAI_EMBEDDING_MODEL || "",
  embeddingBaseUrl: process.env.OPENAI_EMBEDDING_BASE_URL || "",
  embeddingApiKey: process.env.OPENAI_EMBEDDING_API_KEY || "",
  // 向量召回最低余弦（0–1，默认 0.05）；hash 向量噪声大时可调到 0.1–0.2
  searchVectorMinScore: (() => {
    const raw = Number(process.env.SEARCH_VECTOR_MIN_SCORE ?? "0.05");
    if (!Number.isFinite(raw)) return 0.05;
    return Math.min(1, Math.max(0, raw));
  })(),
  // 预留 rerank 提供方；为空表示不启用（接口如实返回 off，不伪装已重排）
  rerankProvider: (process.env.RERANK_PROVIDER || "").toLowerCase(),
  nodeEnv: process.env.NODE_ENV || "development",
} as const;

export type AppConfig = typeof config;
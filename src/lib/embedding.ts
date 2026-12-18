import { prisma } from "./db";
import { decryptSecret } from "./crypto";
import { ApiError } from "./http";
import { postJsonToModel } from "./outbound";
import { config } from "./core/config";

/**
 * 3.0 · Embedding 提供方
 *
 * 解析顺序：
 * 1) 用户在「AI 模型」中配置、purpose 含 embedding 的模型（OpenAI 兼容 /embeddings）；
 * 2) 环境变量 OPENAI_EMBEDDING_MODEL + OPENAI_EMBEDDING_BASE_URL / OPENAI_EMBEDDING_API_KEY（回退 OPENAI_*）；
 * 3) EMBEDDING_PROVIDER=hash 时使用本地哈希向量（确定性、无外部依赖，仅作零配置兜底，语义能力弱）。
 *
 * 检索侧必须把 kind 原样暴露给 UI：hash 不能被说成"语义模型"。
 */

export type EmbeddingProvider =
  | { kind: "remote"; model: string; baseUrl: string; apiKey: string; source: "user" | "env" }
  | { kind: "hash"; model: string; dim: number; source: "local" };

export const HASH_MODEL = "local-hash-256";
const HASH_DIM = 256;
const REMOTE_TIMEOUT_MS = 30_000;
const BATCH = 16;

export async function resolveEmbedding(userId: string): Promise<EmbeddingProvider | null> {
  if (config.embeddingProvider === "hash") {
    return { kind: "hash", model: HASH_MODEL, dim: HASH_DIM, source: "local" };
  }

  const model = await prisma.aIModel.findFirst({
    where: { userId, purpose: { contains: "embedding" } },
    include: { provider: true },
    orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
  });
  if (model?.provider?.baseUrl) {
    try {
      return {
        kind: "remote",
        model: model.modelId,
        baseUrl: model.provider.baseUrl.replace(/\/+$/, ""),
        apiKey: decryptSecret(model.provider.apiKeyEnc),
        source: "user",
      };
    } catch {
      // 密钥无法解密时不阻断检索，继续尝试环境变量
    }
  }

  const envModel = config.embeddingModel;
  const envKey = config.embeddingApiKey || process.env.OPENAI_API_KEY || "";
  if (envModel && envKey) {
    return {
      kind: "remote",
      model: envModel,
      baseUrl: (
        config.embeddingBaseUrl ||
        process.env.OPENAI_BASE_URL ||
        "https://api.openai.com/v1"
      ).replace(/\/+$/, ""),
      apiKey: envKey,
      source: "env",
    };
  }

  return null;
}

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function hashTokens(text: string): string[] {
  const lower = text.toLowerCase();
  const tokens: string[] = [];
  for (const word of lower.match(/[a-z0-9]+/g) || []) tokens.push(`w:${word}`);
  for (const run of lower.match(/[\u4e00-\u9fff]+/g) || []) {
    for (let i = 0; i < run.length; i += 1) {
      if (run.length >= 2) tokens.push(`b:${run.slice(i, i + 2)}`);
    }
  }
  return tokens;
}

/** 本地哈希向量：TF + 桶哈希 + L2 归一化（确定性，可复现） */
export function hashEmbedding(text: string, dim = HASH_DIM): Float32Array {
  const vector = new Float32Array(dim);
  const counts = new Map<string, number>();
  for (const token of hashTokens(text)) counts.set(token, (counts.get(token) || 0) + 1);
  for (const [token, count] of counts) {
    const slot = fnv1a(token) % dim;
    vector[slot] += 1 + Math.log(count);
  }
  let norm = 0;
  for (let i = 0; i < dim; i += 1) norm += vector[i] * vector[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < dim; i += 1) vector[i] /= norm;
  return vector;
}

async function remoteEmbed(provider: Extract<EmbeddingProvider, { kind: "remote" }>, texts: string[]) {
  const vectors: Float32Array[] = [];
  for (let start = 0; start < texts.length; start += BATCH) {
    const batch = texts.slice(start, start + BATCH);
    const response = await postJsonToModel({
      baseUrl: provider.baseUrl,
      path: "/embeddings",
      timeoutMs: REMOTE_TIMEOUT_MS,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${provider.apiKey}`,
      },
      body: JSON.stringify({ model: provider.model, input: batch, encoding_format: "float" }),
    });

    if (response.status < 200 || response.status >= 300) {
      throw new ApiError(
        502,
        `Embedding 服务返回 ${response.status}：${response.text.slice(0, 200)}`,
      );
    }

    let payload: { data?: { embedding?: number[] }[] } = {};
    try {
      payload = JSON.parse(response.text) as typeof payload;
    } catch {
      throw new ApiError(502, "Embedding 服务返回了非 JSON 内容");
    }
    const rows = payload.data || [];
    if (rows.length !== batch.length) {
      throw new ApiError(502, `Embedding 返回条数不符（期望 ${batch.length}，实际 ${rows.length}）`);
    }
    for (const row of rows) {
      const raw = row.embedding || [];
      if (raw.length === 0) throw new ApiError(502, "Embedding 返回了空向量");
      let norm = 0;
      const vector = new Float32Array(raw.length);
      raw.forEach((value, i) => {
        vector[i] = value;
        norm += value * value;
      });
      norm = Math.sqrt(norm) || 1;
      for (let i = 0; i < vector.length; i += 1) vector[i] /= norm;
      vectors.push(vector);
    }
  }
  return vectors;
}

export async function embedTexts(provider: EmbeddingProvider, texts: string[]): Promise<Float32Array[]> {
  if (texts.length === 0) return [];
  if (provider.kind === "hash") return texts.map((text) => hashEmbedding(text, provider.dim));
  return await remoteEmbed(provider, texts);
}

export function embeddingLabel(provider: EmbeddingProvider | null): string {
  if (!provider) return "未配置（关键词检索）";
  if (provider.kind === "hash") return `本地哈希向量（${provider.model}）`;
  return `${provider.model}（${provider.source === "user" ? "用户模型" : "环境变量"}）`;
}
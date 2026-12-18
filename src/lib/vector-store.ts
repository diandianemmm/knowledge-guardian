/**
 * 3.0 · 向量存取与相似度
 *
 * SQLite 默认部署：向量以 float32 小端 BLOB 存 `ChunkEmbedding.vector`，
 * 检索时在内存中做余弦（分块规模在数万级以内可接受）。
 * PostgreSQL 可后续替换为 pgvector，接口保持不变。
 */

export function packVector(vector: Float32Array): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(vector.length * 4));
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < vector.length; i += 1) view.setFloat32(i * 4, vector[i], true);
  return bytes;
}

export function unpackVector(input: Uint8Array | Buffer, dim: number): Float32Array {
  const bytes = Buffer.isBuffer(input) ? new Uint8Array(input) : input;
  const length = Math.min(dim, Math.floor(bytes.byteLength / 4));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const vector = new Float32Array(length);
  for (let i = 0; i < length; i += 1) vector[i] = view.getFloat32(i * 4, true);
  return vector;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  const length = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** Reciprocal Rank Fusion：把多路排名融合成统一分数（k=60 为常用默认值） */
export function rrf(rank: number, k = 60): number {
  return 1 / (k + Math.max(rank, 1));
}
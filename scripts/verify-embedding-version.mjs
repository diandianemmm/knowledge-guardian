/**
 * 3.0.2 P1-4 · 索引版本与 stale 提示验证
 * 需 EMBEDDING_PROVIDER=hash 运行（当前指纹 hash:local-hash-256:256）
 */
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const prisma = new PrismaClient();
const codeOf = (res) => (typeof res.status === "function" ? res.status() : res.status);

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext();
await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: EMAIL, password: "DemoKnowledge#2026" },
});
const cookies = await context.cookies();
await context.addCookies(cookies.map((c) => ({ ...c, secure: false })));
const csrf = cookies.find((c) => c.name === "kg_csrf")?.value ?? "";
const headers = { "X-CSRF-Token": csrf, Origin: BASE, "Content-Type": "application/json" };

const status = async () => {
  const res = await context.request.get(`${BASE}/api/ai/index`, { headers });
  return (await res.json())?.data ?? {};
};
const indexDoc = (knowledgeId) =>
  context.request.post(`${BASE}/api/ai/index`, { headers, data: { action: "index", knowledgeId } });

let st = await status();
check("状态返回当前索引版本", /^hash:/.test(st.indexVersion ?? ""), st.indexVersion);

// 加列前写入的历史向量（indexVersion 为空）应如实判为 stale
if (st.stale) {
  check("历史向量被标记 stale 并给出数量", st.staleCount > 0, `staleCount=${st.staleCount}`);
}

// 逐篇重建，直到没有非当前版本的向量（最多 3 轮，每轮 40 篇）
for (let round = 0; round < 5; round += 1) {
  const staleRows = await prisma.chunkEmbedding.findMany({
    where: { NOT: { indexVersion: st.indexVersion } },
    select: { chunk: { select: { knowledgeId: true } } },
    take: 200,
  });
  const staleDocs = [...new Set(staleRows.map((row) => row.chunk.knowledgeId))].slice(0, 20);
  if (staleDocs.length === 0) break;
  for (const knowledgeId of staleDocs) await indexDoc(knowledgeId);
  st = await status();
}
check("重建后 stale 清除", st.stale === false && st.staleCount === 0, `stale=${st.stale}/${st.staleCount}`);
check(
  "版本分布只含当前版本",
  (st.versions ?? []).every((v) => v.version === st.indexVersion) && st.versions.length >= 1,
  JSON.stringify(st.versions),
);

// 模拟切换模型：把某篇文档的向量改成旧版本
const target = await prisma.chunkEmbedding.findFirst({
  where: {
    indexVersion: st.indexVersion,
    chunk: { user: { email: EMAIL }, knowledge: { deletedAt: null, isArchived: false } },
  },
  include: { chunk: { select: { knowledgeId: true } } },
});
check("库中存在当前版本的向量行", Boolean(target?.chunk?.knowledgeId), target?.chunk?.knowledgeId);
if (target?.chunk?.knowledgeId) {
  const knowledgeId = target.chunk.knowledgeId;
  await prisma.chunkEmbedding.updateMany({
    where: { chunk: { knowledgeId } },
    data: { indexVersion: "remote:legacy-model-x" },
  });
  st = await status();
  check("模拟切换模型后标记 stale", st.stale === true && st.staleCount >= 1, `stale=${st.stale} staleCount=${st.staleCount}`);
  check("版本分布包含旧版本", (st.versions ?? []).some((v) => v.version === "remote:legacy-model-x"));

  const rebuilt = await indexDoc(knowledgeId);
  check("按文档重建返回 200", codeOf(rebuilt) === 200, `status=${codeOf(rebuilt)}`);
  const after = (await rebuilt.json())?.data?.status ?? {};
  check("重建后 stale 清除且计数归零", after.stale === false && after.staleCount === 0, `stale=${after.stale}/${after.staleCount}`);

  const current = await prisma.chunkEmbedding.findMany({
    where: { chunk: { knowledgeId } },
    select: { indexVersion: true, updatedAt: true },
  });
  check("重建后该文档向量均为当前版本", current.length > 0 && current.every((row) => row.indexVersion === after.indexVersion), `rows=${current.length}`);
  check("updatedAt 已写入", current.every((row) => Boolean(row.updatedAt)));
}

const rebuild = await context.request.post(`${BASE}/api/ai/index`, { headers, data: { action: "rebuild", limit: 5 } });
check("全量重建接口回归可用", codeOf(rebuild) === 200);

await prisma.$disconnect();
await browser.close();
console.log(`\n[verify-embedding-version] PASS ${pass} / FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);
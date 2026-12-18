/**
 * 3.0 · 检索链路验证：分块 / 索引 / 向量 + 关键词混合 / 降级模式
 *
 * 用法：
 *   MODE=hybrid  node scripts/verify-retrieval.mjs   # 服务需带 EMBEDDING_PROVIDER=hash 启动
 *   MODE=keyword node scripts/verify-retrieval.mjs   # 服务不带 Embedding（验证如实降级）
 */
const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const MODE = process.env.MODE || "hybrid";

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const login = await fetch(`${BASE}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
const cookie = (login.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
const csrf = /(?:^|;\s*)kg_csrf=([^;]+)/.exec(cookie)?.[1] ?? "";
check("登录成功", login.status === 200 && Boolean(csrf), `status=${login.status}`);

const auth = { Cookie: cookie, "X-CSRF-Token": csrf };
async function call(pathname, init = {}) {
  const res = await fetch(`${BASE}${pathname}`, { ...init, headers: { ...auth, ...(init.headers || {}) } });
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, json };
}
const postJson = (pathname, body) =>
  call(pathname, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const FILLER = "这一节用于验证分块边界：当段落长度逼近上限时，切分点应落在句末而不是句中，重叠窗口保证跨块问题仍能命中相邻上下文。为避免碎片化，短于 120 字的尾块会并入前一块，但每个分块都保留所属标题，引用可以回溯到章节。";
const LONG = `## 分块策略
3.0 的检索先把正文按 Markdown 标题切节，再按空行切段，超过 900 字的段落按句切开，相邻分块保留 120 字重叠，避免答案被切断在边界上。${FILLER}${FILLER}

## 向量召回
每个分块生成 embedding 后写入 ChunkEmbedding，检索时对问题向量与分块向量做余弦相似度排序，取前 300 名参与融合。${FILLER}${FILLER}

## 混合融合
关键词路与向量路分别排序，用 RRF（k=60）融合，同一篇知识只保留得分最高的片段，保证引用来源多样。${FILLER}${FILLER}`;

let knowledgeId = "";
if (MODE === "hybrid") {
  const created = await postJson("/api/knowledge", {
    title: `3.0 检索验证 ${Date.now()}`,
    content: LONG,
    type: "note",
  });
  knowledgeId = created.json?.data?.id ?? "";
  check("创建知识成功", created.status === 200 && Boolean(knowledgeId), `status=${created.status}`);

  if (knowledgeId) {
    const indexed = await postJson("/api/ai/index", { action: "index", knowledgeId });
    const summary = indexed.json?.data?.summary;
    check("单篇索引完成", indexed.status === 200 && summary?.chunks >= 2, `chunks=${summary?.chunks} embedded=${summary?.embedded}`);
    check("分块已生成向量", (summary?.embedded ?? 0) >= 2, `embedded=${summary?.embedded}`);

    const status = await call("/api/ai/index");
    const s = status.json?.data;
    check("索引状态可查（哈希提供方）", status.status === 200 && s?.providerKind === "hash" && s?.chunkCount > 0, `kind=${s?.providerKind} chunks=${s?.chunkCount} embedded=${s?.embeddedCount}`);
  }
}

const retrieved = await postJson("/api/ai/retrieve", { question: "分块重叠与向量融合怎么做的", limit: 8 });
const r = retrieved.json?.data;
check("检索接口返回结果", retrieved.status === 200 && Array.isArray(r?.items) && r.items.length > 0, `status=${retrieved.status} items=${r?.items?.length}`);
check(
  MODE === "hybrid" ? "模式为 hybrid/vector" : "模式如实降级为 keyword",
  MODE === "hybrid" ? ["hybrid", "vector"].includes(r?.mode) : r?.mode === "keyword",
  `mode=${r?.mode} provider=${r?.providerLabel}`,
);

if (MODE === "hybrid") {
  const hit = r?.items?.some((item) => item.knowledgeId === knowledgeId);
  check("新知识被召回", Boolean(hit), `knowledgeId=${knowledgeId}`);
  const scored = r?.items?.find((item) => item.vectorScore > 0);
  check("向量相似度非零", Boolean(scored), scored ? `vectorScore=${scored.vectorScore}` : "no vector score");
  check("关键词与向量排名均有记录", Boolean(r?.items?.some((item) => item.keywordRank && item.vectorRank)), "");
}

console.log(`\n结果：${pass} 通过，${fail} 失败（mode=${MODE}）`);
process.exit(fail === 0 ? 0 : 1);
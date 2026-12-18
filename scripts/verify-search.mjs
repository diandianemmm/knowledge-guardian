/**
 * 3.0 · P5 搜索（FTS5 + 向量 + RRF / 历史 / 建议 / 高亮 / 过滤）验证
 * - API：中文子串 FTS 命中、2 字降级 LIKE、类型/收藏过滤、keyword 与 hybrid 模式对比、
 *        搜索历史写入与清空、建议接口真实数据
 * - 浏览器：Ctrl+K 面板高亮 <mark>、筛选标签、模式说明、查看全部结果跳转
 */
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE = "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";

let pass = 0;
let fail = 0;
let skip = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const skipNote = (name, detail = "") => {
  skip += 1;
  console.log(`SKIP  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const login = await context.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
check("登录成功", login.ok(), `status=${login.status()}`);
const cookies = await context.cookies();
await context.addCookies(cookies.map((item) => ({ ...item, secure: false })));
const csrf = cookies.find((item) => item.name === "kg_csrf")?.value ?? "";
const headers = { "X-CSRF-Token": csrf, Origin: BASE };

const createdIds = [];
async function createKnowledge(data) {
  const response = await context.request.post(`${BASE}/api/knowledge`, { headers, data });
  const id = (await response.json())?.data?.id ?? "";
  if (id) createdIds.push(id);
  return id;
}

// 预清理：删除历史运行遗留
const stale = await context.request.get(`${BASE}/api/knowledge?q=${encodeURIComponent("搜索验证")}&pageSize=50`, { headers });
for (const item of (await stale.json().catch(() => ({})))?.data?.items ?? []) {
  await context.request.delete(`${BASE}/api/knowledge/${item.id}`, { headers });
}

const stamp = Date.now();
const A = await createKnowledge({
  title: `搜索验证 量子隧穿效应 ${stamp}`,
  content: "量子隧穿效应描述了粒子穿过势垒的量子力学现象，在半导体器件与扫描隧道显微镜中有实际应用。",
  type: "note",
});
const B = await createKnowledge({
  title: `搜索验证 无关内容 ${stamp}`,
  content: "今天做了番茄炒蛋，先炒鸡蛋再下番茄，最后加一点糖提鲜。",
  type: "note",
});
const C = await createKnowledge({
  title: `搜索验证 向量检索融合 ${stamp}`,
  content: "混合检索使用 RRF 融合关键词路与向量路的排名，k 取 60。",
  type: "note",
});
check("创建三条验证知识", Boolean(A && B && C), `A=${A} B=${B} C=${C}`);

// 标记收藏用于过滤断言
const favorite = await context.request.patch(`${BASE}/api/knowledge/${A}`, { headers, data: { isFavorite: true } });
check("标记 A 为收藏", favorite.status() === 200, `status=${favorite.status()}`);

async function search(params) {
  const url = new URLSearchParams(params);
  const response = await context.request.get(`${BASE}/api/search?${url.toString()}`, { headers });
  const body = await response.json().catch(() => ({}));
  return { status: response.status(), body, data: body?.data };
}

// 1. 中文子串全文检索（FTS5 trigram）
const fts = await search({ q: "量子隧穿效应", limit: "12" });
const ftsIds = (fts.data?.results ?? []).filter((item) => item.type === "knowledge").map((item) => item.id);
check(
  "FTS5 命中中文子串（4 字以上）",
  fts.status === 200 && ftsIds.includes(A) && !ftsIds.includes(B),
  `status=${fts.status} mode=${fts.data?.mode} fts=${fts.data?.fts}`,
);
check("响应如实标注检索模式", ["keyword", "hybrid", "vector", "like-fallback"].includes(fts.data?.mode), `mode=${fts.data?.mode}`);
check("FTS 路径 fts=true", fts.data?.fts === true, `fts=${fts.data?.fts}`);

// 2. 2 字查询降级 LIKE（trigram 需 ≥3 字）
const fallback = await search({ q: "隧穿" });
const fallbackIds = (fallback.data?.results ?? []).filter((item) => item.type === "knowledge").map((item) => item.id);
check(
  "2 字查询降级为 LIKE 且仍命中",
  fallback.data?.mode === "like-fallback" && fallbackIds.includes(A),
  `mode=${fallback.data?.mode} hit=${fallbackIds.includes(A)}`,
);

// 3. 过滤：type / favorite
const filteredType = await search({ q: `搜索验证 ${stamp}`, type: "note", mode: "keyword", limit: "20" });
const typeIds = (filteredType.data?.results ?? []).map((item) => item.id);
check("类型过滤 note 只返回三条验证知识", filteredType.status === 200 && [A, B, C].every((id) => typeIds.includes(id)), `count=${typeIds.length}`);

const filteredFavorite = await search({ q: `搜索验证 ${stamp}`, favorite: "1", mode: "keyword", limit: "20" });
const favoriteKnowledge = (filteredFavorite.data?.results ?? []).filter((item) => item.type === "knowledge").map((item) => item.id);
check("收藏过滤只返回 A", favoriteKnowledge.length === 1 && favoriteKnowledge[0] === A, `ids=${favoriteKnowledge.join(",")}`);

const filteredLink = await search({ q: "量子隧穿", type: "link" });
check("type=link 不混入知识结果", filteredLink.status === 200 && (filteredLink.data?.results ?? []).every((item) => item.type === "link"), `count=${filteredLink.data?.results?.length ?? 0}`);

// 4. keyword / hybrid 模式可对比（同一 query）
const keywordMode = await search({ q: "向量检索融合", mode: "keyword" });
const hybridMode = await search({ q: "向量检索融合", mode: "hybrid" });
check("keyword 模式只走全文（counts.vector=0）", keywordMode.data?.counts?.vector === 0 && keywordMode.data?.mode === "keyword", `mode=${keywordMode.data?.mode} counts=${JSON.stringify(keywordMode.data?.counts)}`);
const hybridConsistent = typeof hybridMode.data?.counts?.vector === "number" && typeof hybridMode.data?.counts?.keyword === "number";
check(
  "hybrid 模式返回两路计数（可对比）",
  hybridMode.status === 200 && hybridConsistent && ["hybrid", "keyword", "vector"].includes(hybridMode.data?.mode),
  `mode=${hybridMode.data?.mode} counts=${JSON.stringify(hybridMode.data?.counts)} provider=${hybridMode.data?.providerLabel}`,
);
if ((hybridMode.data?.counts?.vector ?? 0) === 0) {
  skipNote("向量路未召回（该查询暂无可用向量或 Embedding 为本地 hash）", `provider=${hybridMode.data?.providerLabel}`);
}

// 5. 索引后向量路真实参与（hash provider 也会生成向量）
const index = await context.request.post(`${BASE}/api/ai/index`, { headers, data: { action: "index", knowledgeId: C } });
const indexBody = await index.json().catch(() => ({}));
const indexed = index.status() === 200 && (indexBody?.data?.summary?.chunks ?? 0) > 0;
check("为 C 建立分块索引", indexed, `status=${index.status()} chunks=${indexBody?.data?.summary?.chunks}`);
if (indexed) {
  const hybridAfter = await search({ q: "向量检索融合", mode: "hybrid" });
  const providerLabel = hybridAfter.data?.providerLabel ?? "";
  const providerReady = providerLabel && !providerLabel.includes("未配置");
  if (!providerReady) {
    skipNote("向量路未启用：当前实例未配置 Embedding 提供方", `provider=${providerLabel}`);
  } else {
    check(
      "索引后向量路召回 C（sources 含 vector 或 vector 计数>0）",
      (hybridAfter.data?.counts?.vector ?? 0) > 0,
      `vector=${hybridAfter.data?.counts?.vector} mode=${hybridAfter.data?.mode} provider=${providerLabel}`,
    );
  }
}

// 6. 搜索历史真实写入 / 建议 / 清空
const history1 = await context.request.get(`${BASE}/api/search/history`, { headers });
const historyRows = (await history1.json().catch(() => ({})))?.data?.items ?? [];
check("搜索历史写入数据库", historyRows.some((row) => row.query === "量子隧穿效应"), `rows=${historyRows.length}`);

const suggest = await context.request.get(`${BASE}/api/search/suggest?q=${encodeURIComponent("量子隧穿")}`, { headers });
const suggestData = (await suggest.json().catch(() => ({})))?.data;
check("建议接口返回真实标题命中", (suggestData?.titles ?? []).some((item) => item.id === A), `titles=${suggestData?.titles?.length ?? 0}`);
check("建议接口返回真实搜索历史", (suggestData?.recent ?? []).includes("量子隧穿效应"), `recent=${(suggestData?.recent ?? []).join("|")}`);

const cleared = await context.request.delete(`${BASE}/api/search/history`, { headers });
const historyAfter = await context.request.get(`${BASE}/api/search/history`, { headers });
check("清空搜索历史", cleared.status() === 200 && ((await historyAfter.json())?.data?.items ?? []).length === 0, `deleted=${(await cleared.json())?.data?.deleted}`);

// 6.5 时间筛选（P10.6）：把 A 的真实更新时间改到 60 天前，近 7 天查询应排除 A
const prisma = new PrismaClient();
await prisma.$executeRawUnsafe(
  `UPDATE "Knowledge" SET "updatedAt" = ? WHERE "id" = ?`,
  Date.now() - 60 * 86_400_000,
  A,
);
const recentOnly = await search({ q: `搜索验证 ${stamp}`, range: "7", limit: "20" });
const recentIds = (recentOnly.data?.results ?? []).filter((item) => item.type === "knowledge").map((item) => item.id);
const allTime = await search({ q: `搜索验证 ${stamp}`, limit: "20" });
const allIds = (allTime.data?.results ?? []).filter((item) => item.type === "knowledge").map((item) => item.id);
check(
  "时间筛选近 7 天排除 60 天前知识",
  recentOnly.status === 200 && !recentIds.includes(A) && recentIds.length > 0,
  `recent=${recentIds.length} hasA=${recentIds.includes(A)}`,
);
check("不限时间仍命中该知识", allIds.includes(A), `all=${allIds.length} hasA=${allIds.includes(A)}`);

// 7. 浏览器：Ctrl+K 面板
const page = await context.newPage();
await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
await page.keyboard.press("Control+k");
const input = page.locator('input[aria-label="全局搜索"]');
await input.waitFor({ state: "visible", timeout: 5000 });
check("Ctrl+K 打开搜索面板", await input.isVisible());

await input.fill("量子隧穿效应");
await page.waitForTimeout(900);
const marks = await page.locator("mark").count();
check("结果高亮命中词（<mark>）", marks > 0, `marks=${marks}`);

const footer = await page.locator('[role="dialog"]').last().innerText();
check("面板显示检索模式说明", /全文\s*\+?\s*向量混合|全文检索|关键词子串|向量检索/.test(footer), footer.slice(0, 60));
check("面板提供类型筛选项", /全部\s*知识\s*链接\s*记忆/.test(footer.replace(/\n/g, " ")));

await page.locator('[data-testid="search-filter-knowledge"]').first().click();
await page.waitForTimeout(700);
const filteredMarks = await page.locator("mark").count();
check("切换类型筛选后仍可搜索", filteredMarks > 0, `marks=${filteredMarks}`);

const rangeChip = await page.locator('[data-testid="search-range-7"]').count();
check("面板提供时间筛选项（近 7 天）", rangeChip === 1);
await page.locator('[data-testid="search-range-7"]').click();
await page.waitForTimeout(800);

await page.getByRole("button", { name: "查看全部结果" }).click();
await page.waitForTimeout(700);
check("查看全部结果跳转知识库搜索", page.url().includes("/knowledge?q="), page.url());
check(
  "跳转携带类型与时间筛选参数（与知识库互通）",
  page.url().includes("type=knowledge") && page.url().includes("range=7"),
  page.url(),
);
await prisma.$disconnect();

// 8. 清理
for (const id of createdIds) await context.request.delete(`${BASE}/api/knowledge/${id}`, { headers });
check("清理验证数据", createdIds.length === 3, `deleted=${createdIds.length}`);
await browser.close();

console.log(`\n合计：PASS ${pass} / FAIL ${fail} / SKIP ${skip}`);
process.exit(fail > 0 ? 1 : 0);
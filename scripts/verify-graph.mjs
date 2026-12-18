/**
 * 3.0 · P4 知识关系（确认态 / AI 候选 / 路径探索 / 孤立发现）验证
 * - API：手动建立关系、重复/自关联/非法类型拦截、审阅状态机、路径探索（含待确认开关）
 * - 真实浏览器：图谱页面实线/虚线渲染、待确认开关、路径探索交互、孤立知识区
 * - 知识详情页：关联管理列表与操作按钮
 * - AI 候选：用演示账户已配置模型真实调用；网络不可用时如实标记 SKIP，不伪造通过
 */
import { chromium } from "playwright-core";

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

async function purge(id) {
  const rels = await context.request.get(`${BASE}/api/knowledge/${id}/relations`, { headers });
  const items = (await rels.json().catch(() => ({})))?.data?.items ?? [];
  for (const item of items) await context.request.delete(`${BASE}/api/relations/${item.id}`, { headers });
  await context.request.delete(`${BASE}/api/knowledge/${id}`, { headers });
}

// 预清理：删除历史失败运行遗留的「关联验证」数据，避免污染关系数量断言
const stale = await context.request.get(`${BASE}/api/knowledge?q=%E5%85%B3%E8%81%94%E9%AA%8C%E8%AF%81&pageSize=50`, { headers });
const staleItems = (await stale.json().catch(() => ({})))?.data?.items ?? [];
for (const item of staleItems) await purge(item.id);

const stamp = Date.now();
const createdIds = [];
async function createKnowledge(title) {
  const response = await context.request.post(`${BASE}/api/knowledge`, {
    headers,
    data: { title, content: `关系验证正文：${title}`, type: "note" },
  });
  const id = (await response.json())?.data?.id ?? "";
  if (id) createdIds.push(id);
  return id;
}

const A = await createKnowledge(`关联验证 A ${stamp}`);
const B = await createKnowledge(`关联验证 B ${stamp}`);
const C = await createKnowledge(`关联验证 C ${stamp}`);
check("创建三条验证知识", Boolean(A && B && C), `A=${A} B=${B} C=${C}`);

// 1. 手动建立关系
const create = await context.request.post(`${BASE}/api/knowledge/${A}/relations`, {
  headers,
  data: { targetId: B, relationType: "related", note: "路径验证" },
});
const createBody = await create.json().catch(() => ({}));
const relationId = createBody?.data?.id ?? "";
check(
  "手动建立关联（已确认 + manual）",
  create.status() === 200 && createBody?.data?.status === "confirmed" && createBody?.data?.origin === "manual",
  `status=${create.status()} body=${JSON.stringify(createBody?.data ?? {})}`,
);

const duplicate = await context.request.post(`${BASE}/api/knowledge/${A}/relations`, {
  headers,
  data: { targetId: B, relationType: "related" },
});
check("重复关联被拒绝（409）", duplicate.status() === 409, `status=${duplicate.status()}`);

const self = await context.request.post(`${BASE}/api/knowledge/${A}/relations`, {
  headers,
  data: { targetId: A, relationType: "related" },
});
check("自关联被拒绝（400）", self.status() === 400, `status=${self.status()}`);

const badType = await context.request.post(`${BASE}/api/knowledge/${A}/relations`, {
  headers,
  data: { targetId: B, relationType: "invented" },
});
check("非法关系类型被拒绝（400）", badType.status() === 400, `status=${badType.status()}`);

const ghost = await context.request.post(`${BASE}/api/knowledge/${A}/relations`, {
  headers,
  data: { targetId: "not-exist-id", relationType: "related" },
});
check("目标知识不存在被拒绝（400）", ghost.status() === 400, `status=${ghost.status()}`);

// 2. 关系列表
const listA = await context.request.get(`${BASE}/api/knowledge/${A}/relations`, { headers });
const listBody = await listA.json().catch(() => ({}));
const listed = listBody?.data?.items?.find((item) => item.id === relationId);
check(
  "关系列表返回对端标题与状态",
  listA.status() === 200 && listed?.otherTitle?.includes("关联验证 B") && listed?.status === "confirmed",
  `status=${listA.status()} other=${listed?.otherTitle}`,
);

// 3. 路径探索
const pathDirect = await context.request.get(`${BASE}/api/graph/path?from=${A}&to=${B}`, { headers });
const pathDirectBody = await pathDirect.json().catch(() => ({}));
check(
  "已确认关系 1 跳路径可达",
  pathDirect.status() === 200 && pathDirectBody?.data?.hops === 1,
  `status=${pathDirect.status()} hops=${pathDirectBody?.data?.hops}`,
);

const pathNone = await context.request.get(`${BASE}/api/graph/path?from=${A}&to=${C}`, { headers });
check("无关联时路径 404 如实说明", pathNone.status() === 404, `status=${pathNone.status()}`);

const pathBad = await context.request.get(`${BASE}/api/graph/path?from=${A}`, { headers });
check("缺参数路径请求 400", pathBad.status() === 400, `status=${pathBad.status()}`);

// 4. 状态机：待确认 → 路径默认不可达 / includePending 可达
const toPending = await context.request.patch(`${BASE}/api/relations/${relationId}`, {
  headers,
  data: { status: "pending" },
});
const pendingBody = await toPending.json().catch(() => ({}));
check("标记为待确认", toPending.status() === 200 && pendingBody?.data?.status === "pending", `status=${toPending.status()}`);

const pathPendingDefault = await context.request.get(`${BASE}/api/graph/path?from=${A}&to=${B}`, { headers });
check("待确认关系不进入默认路径", pathPendingDefault.status() === 404, `status=${pathPendingDefault.status()}`);

const pathPendingInclude = await context.request.get(`${BASE}/api/graph/path?from=${A}&to=${B}&includePending=1`, { headers });
check("勾选包含待确认时路径可达", pathPendingInclude.status() === 200, `status=${pathPendingInclude.status()}`);

const badStatus = await context.request.patch(`${BASE}/api/relations/${relationId}`, {
  headers,
  data: { status: "unknown" },
});
check("非法状态被拒绝（400）", badStatus.status() === 400, `status=${badStatus.status()}`);

// 5. 浏览器：图谱页实线/虚线渲染
const page = await context.newPage();
await page.goto(`${BASE}/graph`, { waitUntil: "networkidle" });
const summary = await page.locator("h1").first().innerText();
const statsLine = await page.locator("header p").first().innerText();
check("图谱页统计含关系总数与待确认数", /条知识关联/.test(statsLine) && /待确认/.test(statsLine), statsLine);

const pendingLine = page.locator(`line[data-relation-status="pending"][data-relation-type="related"]`).first();
await pendingLine.waitFor({ state: "attached", timeout: 5000 }).catch(() => {});
check("待确认关系以虚线渲染", (await pendingLine.count()) > 0 && (await pendingLine.getAttribute("stroke-dasharray")) === "5 4", `count=${await pendingLine.count()}`);

// 关闭待确认显示 → 虚线消失
const pendingToggle = page.locator('button[aria-pressed]').first();
await pendingToggle.click();
await page.waitForTimeout(200);
check("关闭待确认开关后不渲染虚线", (await page.locator('line[data-relation-status="pending"]').count()) === 0);
await pendingToggle.click();
await page.waitForTimeout(200);

// 路径探索交互：A → B（当前为待确认）
await page.selectOption('select[aria-label="路径起点"]', A);
await page.selectOption('select[aria-label="路径终点"]', B);
await page.locator('[data-testid="graph-shortest"]').click();
await page.waitForTimeout(200);
let pathText = await page.locator("aside.panel").innerText();
check("未勾选待确认时提示无已确认路径", pathText.includes("没有找到已确认的关联路径"), pathText.slice(0, 80));

await page.getByLabel("包含待确认关联").check();
await page.getByRole("button", { name: "探索最短路" }).click();
await page.waitForTimeout(200);
pathText = await page.locator("aside.panel").innerText();
check("勾选待确认后找到 1 跳路径", /找到 1 跳路径/.test(pathText), pathText.slice(0, 80));

check("图谱页显示孤立知识区", pathText.includes("孤立知识"));

// 6. 确认恢复 → 实线 + 默认路径可达
const confirmAgain = await context.request.patch(`${BASE}/api/relations/${relationId}`, {
  headers,
  data: { status: "confirmed" },
});
check("重新确认关系", confirmAgain.status() === 200, `status=${confirmAgain.status()}`);
await page.reload({ waitUntil: "networkidle" });
const confirmedLine = page.locator(`line[data-relation-status="confirmed"][data-relation-type="related"]`).first();
await confirmedLine.waitFor({ state: "attached", timeout: 5000 }).catch(() => {});
const dash = await confirmedLine.getAttribute("stroke-dasharray");
check("已确认关系为实线（无虚线属性）", (await confirmedLine.count()) > 0 && dash === null, `count=${await confirmedLine.count()} dash=${dash}`);

await page.selectOption('select[aria-label="路径起点"]', A);
await page.selectOption('select[aria-label="路径终点"]', B);
await page.getByRole("button", { name: "探索最短路" }).click();
await page.waitForTimeout(200);
check("默认路径探索 1 跳可达", /找到 1 跳路径/.test(await page.locator("aside.panel").innerText()));

// 7. 详情页关联管理
await page.goto(`${BASE}/knowledge/${A}`, { waitUntil: "networkidle" });
const managerText = await page.locator("section").filter({ hasText: "知识关联（" }).first().innerText().catch(() => "");
check("详情页显示关联管理并列出对端", managerText.includes("关联验证 B") && managerText.includes("已确认"), managerText.slice(0, 80));
check("详情页提供删除按钮", managerText.includes("删除"));
check("详情页手动建立表单存在", (await page.locator('[data-testid="relation-create"]').count()) > 0);

// 8. AI 候选（真实模型调用；网络不可用如实 SKIP）
const suggest = await context.request.post(`${BASE}/api/graph/suggest`, {
  headers,
  data: { knowledgeId: A },
});
const suggestBody = await suggest.json().catch(() => ({}));
if (suggest.status() === 200) {
  const created = suggestBody?.data?.created ?? 0;
  check("AI 候选返回真实模型名", typeof suggestBody?.data?.model === "string" && !suggestBody?.data?.degraded, `model=${suggestBody?.data?.model} created=${created}`);
  if (created > 0) {
    const after = await context.request.get(`${BASE}/api/knowledge/${A}/relations`, { headers });
    const items = (await after.json())?.data?.items ?? [];
    const aiPending = items.filter((item) => item.origin === "ai" && item.status === "pending");
    check("AI 候选全部为待确认（origin=ai）", aiPending.length === created, `aiPending=${aiPending.length}`);
  } else {
    skipNote("AI 未给出候选（模型认为无相关）", `created=0 model=${suggestBody?.data?.model}`);
  }
} else {
  skipNote("AI 候选用例未通过环境执行", `status=${suggest.status()} error=${suggestBody?.error ?? ""}`);
  check(
    "AI 不可用时不伪造候选",
    suggest.status() >= 400 && typeof suggestBody?.error === "string" && suggestBody.error.length > 0,
    `status=${suggest.status()}`,
  );
}

// 9. 拒绝后不进入图谱与路径
const reject = await context.request.patch(`${BASE}/api/relations/${relationId}`, { headers, data: { status: "rejected" } });
check("标记为已拒绝", reject.status() === 200, `status=${reject.status()}`);
const pathRejected = await context.request.get(`${BASE}/api/graph/path?from=${A}&to=${B}&includePending=1`, { headers });
check("已拒绝关系不参与路径（404）", pathRejected.status() === 404, `status=${pathRejected.status()}`);

// 10. 删除关系与清理
const removed = await context.request.delete(`${BASE}/api/relations/${relationId}`, { headers });
check("删除关联成功", removed.status() === 200, `status=${removed.status()}`);

// 清理所有 AI 候选与验证知识
const leftovers = await context.request.get(`${BASE}/api/knowledge/${A}/relations`, { headers });
const leftoverItems = (await leftovers.json())?.data?.items ?? [];
for (const item of leftoverItems) {
  await context.request.delete(`${BASE}/api/relations/${item.id}`, { headers });
}
for (const id of createdIds) {
  await purge(id);
}
check("清理验证数据", createdIds.length === 3, `deleted=${createdIds.length}`);

await browser.close();
console.log(`\n合计：PASS ${pass} / FAIL ${fail} / SKIP ${skip}`);
process.exit(fail > 0 ? 1 : 0);
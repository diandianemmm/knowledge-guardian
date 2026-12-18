/**
 * P10.0 · 证据补洞验收
 *
 * 覆盖 3.1 TEST-REPORT §5 的七项未取证：
 * 1) 模型成功延迟（本地 OpenAI 兼容 mock，120ms 固定延迟）
 * 2) 远程 Embedding 分支（mock /v1/embeddings 返回 8 维向量）
 * 3) ≥300 节点降级横幅 + 拖拽帧率采样
 * 4) 骨架真实出现（拦截 /audit 请求延迟 1.2s）
 * 5) error.tsx 真实崩溃（/__fault，KG_TEST_FAULT=1 专用路由）
 * 6) 浅色 axe 扫描（critical/serious = 0）
 * 7) CSV 5000 行边界（5100 条审计仅导出 5000 行）
 *
 * 前置：服务以 ALLOW_PRIVATE_MODEL_URL=true + ALLOW_RATE_LIMIT_BYPASS=true + KG_TEST_FAULT=1 启动（默认 3101）。
 */
import http from "node:http";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");

const BASE = process.env.P10_BASE || "http://127.0.0.1:3101";
const MOCK_PORT = 3199;
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const STAMP = Date.now();

let pass = 0;
let fail = 0;
const skips = [];
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

// ============ 本地 mock：OpenAI 兼容 chat + embeddings ============
function embed(text) {
  const dim = 8;
  const out = new Array(dim).fill(0);
  for (let i = 0; i < text.length; i += 1) {
    out[(text.charCodeAt(i) + i) % dim] += 1;
  }
  const norm = Math.sqrt(out.reduce((sum, v) => sum + v * v, 0)) || 1;
  return out.map((v) => Number((v / norm).toFixed(6)));
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        resolve({});
      }
    });
  });
}

const mock = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${MOCK_PORT}`);
  const send = (code, payload) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(payload));
  };

  if (req.method === "GET" && url.pathname.endsWith("/models")) {
    return send(200, { object: "list", data: [{ id: "mock-chat" }, { id: "mock-embed" }] });
  }
  if (req.method === "POST" && url.pathname.endsWith("/chat/completions")) {
    const body = await readBody(req);
    await new Promise((resolve) => setTimeout(resolve, 120));
    if (String(body.model ?? "").includes("fail")) {
      return send(500, { error: { message: "mock upstream failed", type: "server_error" } });
    }
    return send(200, {
      id: "mock-cmpl-1",
      object: "chat.completion",
      model: body.model ?? "mock-chat",
      choices: [{ index: 0, message: { role: "assistant", content: "mock ok" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
    });
  }
  if (req.method === "POST" && url.pathname.endsWith("/embeddings")) {
    const body = await readBody(req);
    const inputs = Array.isArray(body.input) ? body.input : [String(body.input ?? "")];
    return send(200, { object: "list", data: inputs.map((text) => ({ embedding: embed(String(text)), index: 0 })) });
  }
  send(404, { error: { message: "mock route not found" } });
});
await new Promise((resolve) => mock.listen(MOCK_PORT, "127.0.0.1", resolve));

// ============ 登录与 API helper ============
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
const loginRes = await page.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
if (!loginRes.ok()) {
  console.error(`[verify-p10-evidence] 登录失败 status=${loginRes.status()}：请确认服务以 ALLOW_RATE_LIMIT_BYPASS=true 启动。`);
  process.exit(2);
}
await context.addCookies((await context.cookies()).map((c) => ({ ...c, secure: false })));
const csrf = (await context.cookies()).find((c) => c.name === "kg_csrf")?.value ?? "";
const api = (path, init = {}) =>
  page.request.fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, ...(init.headers ?? {}) },
  });

const prisma = new PrismaClient();
const demo = await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true } });
const userId = demo?.id ?? "";
const createdModels = [];
const createdTags = [];

// ============ 1. 模型成功延迟 ============
const chatName = `P10 mock chat ${STAMP}`;
const chatModel = await api("/api/models", {
  method: "POST",
  data: {
    name: chatName,
    service: "mock-openai",
    baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`,
    modelId: "mock-chat",
    apiKey: "sk-mock-p10-123456",
    purpose: "通用问答",
    isDefault: false,
    temperature: 0.3,
    maxTokens: 512,
  },
});
const chatId = (await chatModel.json().catch(() => null))?.data?.id;
if (chatId) createdModels.push(chatId);
check("mock 模型创建成功", chatModel.status() === 200 && Boolean(chatId), `status=${chatModel.status()}`);

await page.goto(`${BASE}/ai/models`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
const chatRow = page.locator('[data-testid="ai-model-table"] tr', { hasText: chatName }).first();
check("mock 模型出现在表格", (await chatRow.count()) === 1);
let latencyText = "";
if ((await chatRow.count()) === 1) {
  await chatRow.getByRole("button", { name: "测试连接" }).click();
  const cell = chatRow.locator("td").nth(5);
  for (let i = 0; i < 40; i += 1) {
    await page.waitForTimeout(400);
    latencyText = (await cell.innerText()).trim();
    if (/^\d+ms$/.test(latencyText) || latencyText.length > 4) break;
  }
}
check("行内显示成功延迟（NNNms）", /^\d+ms$/.test(latencyText), `cell=${latencyText.slice(0, 40)}`);

// 失败路径仍显示错误文本（复用同一 mock 的 fail 模型）
const failName = `P10 mock fail ${STAMP}`;
const failModel = await api("/api/models", {
  method: "POST",
  data: {
    name: failName,
    service: "mock-openai",
    baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`,
    modelId: "mock-fail",
    apiKey: "sk-mock-p10-123456",
    purpose: "通用问答",
    isDefault: false,
    temperature: 0.3,
    maxTokens: 512,
  },
});
const failId = (await failModel.json().catch(() => null))?.data?.id;
if (failId) createdModels.push(failId);
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(600);
const failRow = page.locator('[data-testid="ai-model-table"] tr', { hasText: failName }).first();
let failText = "";
if ((await failRow.count()) === 1) {
  await failRow.getByRole("button", { name: "测试连接" }).click();
  const cell = failRow.locator("td").nth(5);
  for (let i = 0; i < 40; i += 1) {
    await page.waitForTimeout(400);
    failText = (await cell.innerText()).trim();
    if (failText.length > 4) break;
  }
}
check("失败路径显示真实错误", failText.length > 4 && !/^\d+ms$/.test(failText), `cell=${failText.slice(0, 50)}`);

// ============ 2. 远程 Embedding ============
const embedName = `P10 mock embed ${STAMP}`;
const embedModel = await api("/api/models", {
  method: "POST",
  data: {
    name: embedName,
    service: "mock-openai",
    baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`,
    modelId: "mock-embed",
    apiKey: "sk-mock-p10-123456",
    purpose: "embedding",
    isDefault: false,
    temperature: 0.3,
    maxTokens: 512,
  },
});
const embedId = (await embedModel.json().catch(() => null))?.data?.id;
if (embedId) createdModels.push(embedId);
check("embedding 用途模型创建成功", Boolean(embedId));

let statusData = null;
if (embedId) {
  const queued = await api("/api/ai/index", { method: "POST", data: { action: "queue" } });
  const taskId = (await queued.json().catch(() => null))?.data?.taskId ?? "";
  check("远程 Embedding 重建任务入队", Boolean(taskId), taskId ? `taskId=${taskId.slice(0, 10)}…` : "无 taskId");
  for (let i = 0; i < 40; i += 1) {
    await page.waitForTimeout(1500);
    const statusRes = await api("/api/ai/index");
    statusData = (await statusRes.json().catch(() => null))?.data ?? null;
    const task = statusData?.lastTask;
    if (task && task.id === taskId && (task.status === "done" || task.status === "failed")) break;
  }
}
check(
  "索引状态切换到远程提供方",
  statusData?.providerKind === "remote" && statusData?.model === "mock-embed" && Number(statusData?.dim) === 8,
  `kind=${statusData?.providerKind} model=${statusData?.model} dim=${statusData?.dim}`,
);
check("远程向量真实写入", Number(statusData?.embeddedCount ?? 0) > 0, `embedded=${statusData?.embeddedCount}`);

await page.goto(`${BASE}/ai/models`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
const panelText = await page.locator('[data-testid="embedding-panel"]').innerText();
check(
  "面板显示远程模型与 8 维",
  panelText.includes("远程模型") && /8\b/.test(panelText) && !panelText.includes("本地哈希（非语义）"),
  panelText.split("\n").slice(0, 2).join(" / "),
);

// 清理 embedding 模型，避免影响后续检索口径
if (embedId) await api(`/api/models/${embedId}`, { method: "DELETE" });

// ============ 3. ≥300 节点降级 + 帧率 ============
const tagPrefix = `P10Tag-${STAMP}`;
const tagRows = Array.from({ length: 310 }).map((_, index) => ({
  userId,
  name: `${tagPrefix}-${index}`,
  color: "#6366F1",
}));
await prisma.tag.createMany({ data: tagRows });
createdTags.push(tagPrefix);
// 标签只有挂在知识上才会成为图谱节点：全部绑定到 demo 最新一篇知识
const anchor = await prisma.knowledge.findFirst({
  where: { userId, deletedAt: null },
  orderBy: { updatedAt: "desc" },
  select: { id: true },
});
const tagIds = (
  await prisma.tag.findMany({ where: { userId, name: { startsWith: tagPrefix } }, select: { id: true } })
).map((row) => row.id);
if (anchor && tagIds.length > 0) {
  await prisma.knowledgeTag.createMany({ data: tagIds.map((tagId) => ({ knowledgeId: anchor.id, tagId })) });
}
check("310 个标签已绑定到基准知识", tagIds.length === 310, `tags=${tagIds.length}`);

await page.goto(`${BASE}/graph`, { waitUntil: "networkidle" });
await page.waitForTimeout(1200);
const nodeCount = await page.locator('[data-testid="graph-canvas"] g.cursor-pointer').count();
check("图谱节点 ≥300", nodeCount >= 300, `nodes=${nodeCount}`);
check("≥300 节点显示降级横幅", (await page.locator('[data-testid="graph-degrade"]').count()) === 1);

const box = await page.locator('[data-testid="graph-canvas"]').boundingBox();
let fps = 0;
if (box) {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const sample = page.evaluate(
    () =>
      new Promise((resolve) => {
        let frames = 0;
        const start = performance.now();
        const loop = () => {
          frames += 1;
          if (performance.now() - start < 1200) requestAnimationFrame(loop);
          else resolve(frames / ((performance.now() - start) / 1000));
        };
        requestAnimationFrame(loop);
      }),
  );
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 0; i < 24; i += 1) {
    await page.mouse.move(cx + i * 6, cy + i * 3);
    await page.waitForTimeout(45);
  }
  await page.mouse.up();
  fps = Math.round(await sample);
}
check("≥300 节点拖拽帧率 ≥45fps", fps >= 45, `fps=${fps}`);

// ============ 4. 骨架真实出现 ============
await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
await page.route("**/audit*", async (route) => {
  try {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.continue();
  } catch {
    // 导航完成或取消后 route 可能已被处理，忽略
  }
});
await page.locator('a[href="/audit"]').first().click();
let skeletonSeen = false;
for (let i = 0; i < 20; i += 1) {
  await page.waitForTimeout(100);
  if ((await page.locator('[aria-busy="true"]').count()) > 0) {
    skeletonSeen = true;
    break;
  }
}
check("软导航期间应用级骨架真实出现", skeletonSeen);
await page.waitForURL(/\/audit/, { timeout: 15000 }).catch(() => null);
await page.waitForTimeout(800);
await page.unroute("**/audit*").catch(() => null);

// ============ 5. error.tsx 真实崩溃 ============
await page.goto(`${BASE}/p10-fault?boom=1`, { waitUntil: "networkidle" });
await page.waitForTimeout(500);
const errorVisible = await page.locator('[data-testid="app-error"]').count();
const errorText = errorVisible ? await page.locator('[data-testid="app-error"]').innerText() : "";
check(
  "error.tsx 真实渲染（role=alert + 重试入口）",
  errorVisible === 1 && errorText.includes("页面加载失败") && errorText.includes("重新加载"),
  errorText.replace(/\s+/g, " ").slice(0, 50),
);

// ============ 6. 浅色 axe ============
await api("/api/settings", { method: "PATCH", data: { theme: "light" } });
const axePages = ["/dashboard", "/knowledge", "/ai", "/ai/models", "/graph", "/memories", "/links", "/taxonomy", "/audit", "/settings"];
const axeTotals = { critical: 0, serious: 0, moderate: 0, minor: 0 };
for (const path of axePages) {
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  await page.addScriptTag({ path: axePath });
  const result = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    return await axe.run(document, { resultTypes: ["violations"] });
  });
  for (const violation of result.violations) {
    axeTotals[violation.impact] = (axeTotals[violation.impact] ?? 0) + violation.nodes.length;
  }
}
check(
  "浅色下 axe critical/serious 均为 0",
  axeTotals.critical === 0 && axeTotals.serious === 0,
  `critical=${axeTotals.critical} serious=${axeTotals.serious} moderate=${axeTotals.moderate} minor=${axeTotals.minor}`,
);
await api("/api/settings", { method: "PATCH", data: { theme: "dark" } });

// ============ 7. CSV 5000 行边界 ============
const summaryPrefix = `P10.0 CSV 边界 ${STAMP}`;
const auditRows = Array.from({ length: 5100 }).map((_, index) => ({
  userId,
  action: "data.export",
  objectType: "boundary",
  result: "success",
  summary: `${summaryPrefix} #${index}`,
}));
await prisma.auditLog.createMany({ data: auditRows });
const exported = await page.request.get(`${BASE}/api/audit/export?group=data`);
const csv = await exported.text();
const lines = csv.split("\r\n").filter((line) => line.length > 0);
check("CSV 导出上限 5000 行（含表头 5001）", exported.status() === 200 && lines.length === 5001, `status=${exported.status()} lines=${lines.length}`);
await prisma.auditLog.deleteMany({ where: { summary: { startsWith: summaryPrefix } } });

// ============ 清理 ============
for (const id of createdModels) {
  await api(`/api/models/${id}`, { method: "DELETE" }).catch(() => null);
}
for (const prefix of createdTags) {
  const rows = await prisma.tag.findMany({ where: { userId, name: { startsWith: prefix } }, select: { id: true } });
  const ids = rows.map((row) => row.id);
  if (ids.length > 0) {
    await prisma.knowledgeTag.deleteMany({ where: { tagId: { in: ids } } });
    await prisma.tag.deleteMany({ where: { id: { in: ids } } });
  }
}
const leftovers = await prisma.auditLog.count({ where: { summary: { startsWith: summaryPrefix } } });
check("测试数据已清理", leftovers === 0 && createdTags.length > 0, `leftoverAudit=${leftovers}`);

await prisma.$disconnect();
await browser.close();
await new Promise((resolve) => mock.close(resolve));

console.log(`\n[verify-p10-evidence] PASS ${pass} / FAIL ${fail}${skips.length ? ` / SKIP ${skips.length}` : ""}`);
process.exit(fail === 0 ? 0 : 1);
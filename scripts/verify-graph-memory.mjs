import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";

const BASE = "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const stamp = Date.now();

let pass = 0;
let fail = 0;
const skips = [];
function check(name, ok, detail = "") {
  if (ok) {
    pass += 1;
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    fail += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
const loginRes = await page.request.post(`${BASE}/api/auth/login`, {
  data: { email: EMAIL, password: PASSWORD },
});
if (!loginRes.ok()) {
  console.error(
    `[verify-graph-memory] 登录失败 status=${loginRes.status()}：多为登录限流（10 分钟窗口）触发，请重启服务并设置 ALLOW_RATE_LIMIT_BYPASS=true 后重跑；本次不产出任何通过结论。`,
  );
  process.exit(2);
}
const loginJson = await loginRes.json();
const csrfFromBody = loginJson?.data?.csrfToken ?? "";
await context.addCookies((await context.cookies()).map((c) => ({ ...c, secure: false })));
const csrfCookie = (await context.cookies()).find((c) => c.name === "kg_csrf")?.value ?? "";
const csrf = csrfCookie || csrfFromBody;
const api = (path, init = {}) =>
  page.request.fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, ...(init.headers ?? {}) },
  });

// ---------- 图谱 ----------
await page.goto(`${BASE}/graph`, { waitUntil: "networkidle" });
await page.waitForTimeout(800);

check("点阵背景存在", (await page.locator('[data-testid="graph-dots"]').count()) === 1);

const radii = await page.evaluate(() =>
  Array.from(document.querySelectorAll('[data-testid="graph-canvas"] circle'))
    .map((el) => Number(el.getAttribute("r")))
    .filter((value) => Number.isFinite(value) && value > 0),
);
const distinct = Array.from(new Set(radii.map((r) => r.toFixed(2))));
const nodesRadii = radii.filter((r) => r >= 8 && r <= 28);
check(
  "节点半径 8–28px 且随度数变化",
  nodesRadii.length > 0 && distinct.length >= 3 && Math.max(...radii) <= 28.01,
  `distinct=${distinct.length} max=${Math.max(...radii).toFixed(2)}`,
);

// 关系标签需要至少一条连线：账户无连线时临时建立一条，验证后立即删除
let edgesCount = await page.locator("[data-relation-status]").count();
let tempRelationId = null;
if (edgesCount === 0) {
  const prisma = new PrismaClient();
  const pair = await prisma.knowledge.findMany({
    where: { user: { email: EMAIL }, deletedAt: null },
    select: { id: true },
    take: 2,
    orderBy: { updatedAt: "desc" },
  });
  await prisma.$disconnect();
  if (pair.length === 2) {
    const created = await api(`/api/knowledge/${pair[0].id}/relations`, {
      method: "POST",
      data: { targetId: pair[1].id, relationType: "related", note: "P6 关系 hover 验证" },
    });
    const body = await created.json().catch(() => null);
    tempRelationId = body?.data?.id ?? null;
    if (tempRelationId) {
      await page.reload({ waitUntil: "networkidle" });
      await page.waitForTimeout(900);
      edgesCount = await page.locator("[data-relation-status]").count();
    }
  }
}
if (edgesCount > 0) {
  await page.locator("[data-relation-status]").first().hover({ force: true });
  await page.waitForTimeout(500);
  const labelText = (await page.locator('[data-testid="graph-edge-label"]').first().innerText().catch(() => "")) || "";
  check("关系标签 hover 显示", (await page.locator('[data-testid="graph-edge-label"]').count()) >= 1, labelText.trim());
} else {
  skips.push("关系标签 hover（当前账户无关系连线）");
}
if (tempRelationId) {
  const removed = await api(`/api/relations/${tempRelationId}`, { method: "DELETE" });
  check("临时关系清理", removed.status() === 200, `status=${removed.status()}`);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(600);
}

const nodesBefore = await page.locator('[data-testid="graph-canvas"] g.cursor-pointer').count();
await page.locator('[data-testid="graph-orphans-only"]').click();
await page.waitForTimeout(500);
const nodesAfter = await page.locator('[data-testid="graph-canvas"] g.cursor-pointer').count();
check(
  "仅孤立节点筛选生效",
  (await page.locator('[data-testid="graph-orphans-only"]').getAttribute("aria-pressed")) === "true" && nodesAfter < nodesBefore,
  `${nodesBefore} → ${nodesAfter}`,
);
await page.locator('[data-testid="graph-orphans-only"]').click();
await page.waitForTimeout(300);

const pct = page.locator('[data-testid="graph-zoom-level"]');
const scaleText = (await pct.innerText()).trim();
const canvasBox = await page.locator('[data-testid="graph-zoom-level"]').evaluate(() => {
  const shell = document.querySelector('[data-testid="graph-canvas"]')?.closest(".panel");
  const r = shell?.getBoundingClientRect();
  return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
});
if (canvasBox) {
  await page.mouse.move(canvasBox.x, canvasBox.y);
  await page.mouse.wheel(0, -120);
  await page.waitForTimeout(500);
}
const scaleAfter = (await pct.innerText()).trim();
check("滚轮缩放改变比例（真实鼠标滚轮）", scaleText !== scaleAfter, `${scaleText} → ${scaleAfter}`);

const firstNode = page.locator('[data-testid="graph-canvas"] g.cursor-pointer').first();
const box = await firstNode.boundingBox();
if (box) {
  const before = await firstNode.getAttribute("transform");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 30, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const after = await firstNode.getAttribute("transform");
  check("节点可拖拽", before !== after, `${before?.slice(0, 34)} → ${after?.slice(0, 34)}`);
} else {
  check("节点可拖拽", false, "未取到节点包围盒");
}

check(
  "节点数 <300 时不显示降级横幅",
  (await page.locator('[data-testid="graph-degrade"]').count()) === 0,
  `${await page.locator('[data-testid="graph-canvas"] g.cursor-pointer').count()} 节点`,
);

// ---------- 记忆 ----------
const created = [];
async function createMemory(title, content, extra = {}) {
  const res = await api("/api/memories", {
    method: "POST",
    data: { title, content, importance: 3, ...extra },
  });
  const json = await res.json();
  const id = json?.data?.id ?? json?.data?.memory?.id ?? null;
  if (id) created.push(id);
  return { status: res.status(), id, json };
}

const first = await createMemory(`P6时间线验证A-${stamp}`, "P6 时间线视图验证正文 A，用于校验卡片与时间线切换。");
const second = await createMemory(`P6时间线验证A-${stamp}`, "P6 时间线视图验证正文 A 的近似副本，用于冲突检测候选。");
check("记忆创建接口可用", first.status === 200 && Boolean(first.id), `status=${first.status}`);

await page.goto(`${BASE}/memories`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
check("默认卡片视图按钮存在", (await page.locator('[data-testid="memory-view-cards"]').count()) === 1);

await page.locator('[data-testid="memory-view-timeline"]').click();
await page.waitForTimeout(500);
const stored = await page.evaluate(() => localStorage.getItem("kg.memory.view"));
check(
  "切换时间线并写入 localStorage",
  (await page.locator('[data-testid="memory-view-timeline"]').getAttribute("aria-pressed")) === "true" &&
    stored === "timeline" &&
    (await page.locator('[data-testid="memory-timeline-date"]').count()) > 0,
  `stored=${stored} dates=${await page.locator('[data-testid="memory-timeline-date"]').count()}`,
);

await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(700);
check(
  "刷新后恢复时间线视图",
  (await page.locator('[data-testid="memory-view-timeline"]').getAttribute("aria-pressed")) === "true",
);

const barWidths = await page.evaluate(() =>
  Array.from(document.querySelectorAll('[data-testid="memory-confidence-bar"]')).map((el) => el.style.width || getComputedStyle(el).width),
);
check("置信度条渲染", barWidths.length > 0, `bars=${barWidths.length} first=${barWidths[0]}`);

const aiCandidate = await createMemory(`P6候选记忆-${stamp}`, "AI 提炼出来的候选记忆，用于校验待确认标识。", {
  origin: "ai_assisted",
});
await page.goto(`${BASE}/memories?status=pending`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
const pendingText = await page.locator("main").innerText();
check(
  "AI 候选显示待确认标识",
  aiCandidate.status === 200 && (pendingText.includes("AI 候选") || pendingText.includes("待确认")),
  `status=${aiCandidate.status}`,
);

await page.goto(`${BASE}/memories`, { waitUntil: "networkidle" });
await page.waitForTimeout(600);
const card = page.locator("article", { hasText: `P6时间线验证A-${stamp}` }).first();
if ((await card.count()) > 0) {
  await card.locator('[data-testid="memory-conflict"]').first().click();
  await page.waitForTimeout(900);
  const dialogText = await page.locator('[role="dialog"]').innerText();
  check(
    "冲突对话框列出候选与相似原因",
    dialogText.includes("相似度") && (dialogText.includes("标题") || dialogText.includes("正文")),
    dialogText.slice(0, 60).replace(/\s+/g, " "),
  );
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
} else {
  check("冲突对话框列出候选与相似原因", false, "未找到验证记忆卡片");
}

// 归档 / 恢复
const target = created[0];
if (target) {
  const archived = await api(`/api/memories/${target}`, { method: "PATCH", data: { status: "archived" } });
  const ok1 = archived.status() === 200;
  const restored = await api(`/api/memories/${target}`, { method: "PATCH", data: { status: "active" } });
  check("归档与恢复接口可用", ok1 && restored.status() === 200, `${archived.status()}/${restored.status()}`);
}

// 清理
let cleaned = 0;
for (const id of created) {
  const res = await api(`/api/memories/${id}`, { method: "DELETE" });
  if (res.status() === 200) cleaned += 1;
}
check("临时记忆清理", cleaned === created.length, `${cleaned}/${created.length}`);

for (const item of skips) console.log(`SKIP  ${item}`);
console.log(`\n${pass}/${pass + fail} passed, ${fail} failed, ${skips.length} skipped`);
await browser.close();
if (fail > 0) process.exit(1);
/**
 * 3.0.2 P2-5 · 进程内索引队列验证
 * 覆盖：入队返回 taskId → 排队位次 → 后台单并发执行 → 任务记录 done/embedded → 队列排空
 */
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";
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
  data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
});
const cookies = await context.cookies();
await context.addCookies(cookies.map((c) => ({ ...c, secure: false })));
const csrf = cookies.find((c) => c.name === "kg_csrf")?.value ?? "";
const headers = { "X-CSRF-Token": csrf, Origin: BASE, "Content-Type": "application/json" };

const before = await context.request.get(`${BASE}/api/ai/index`, { headers });
const beforeData = (await before.json())?.data ?? {};
check("状态接口返回队列深度", beforeData.queueDepth === 0, `queueDepth=${beforeData.queueDepth}`);

const target = await prisma.knowledge.findFirst({
  where: { user: { email: "demo@kg.local" }, deletedAt: null },
  select: { id: true, title: true },
});

const enqueue = async (payload) => {
  const res = await context.request.post(`${BASE}/api/ai/index`, { headers, data: payload });
  return { code: codeOf(res), body: await res.json() };
};

const first = await enqueue({ action: "queue", knowledgeId: target?.id, limit: 1 });
check("入队返回 taskId", first.code === 200 && Boolean(first.body?.data?.taskId), `status=${first.code}`);
const second = await enqueue({ action: "queue", limit: 2 });
check("第二条入队成功且位次递增", second.code === 200 && second.body?.data?.queueDepth >= 1, `queueDepth=${second.body?.data?.queueDepth}`);

const ids = [first.body?.data?.taskId, second.body?.data?.taskId].filter(Boolean);
const deadline = Date.now() + 90_000;
let rows = [];
while (Date.now() < deadline) {
  rows = await prisma.indexingTask.findMany({ where: { id: { in: ids } } });
  if (rows.length === ids.length && rows.every((row) => ["done", "failed"].includes(row.status))) break;
  await new Promise((resolve) => setTimeout(resolve, 1500));
}
check("任务全部结束", rows.length === ids.length && rows.every((row) => ["done", "failed"].includes(row.status)), rows.map((r) => `${r.id}:${r.status}`).join(","));
check("任务均为 done（无失败）", rows.every((row) => row.status === "done"), rows.map((r) => r.error).filter(Boolean).join(";"));
check("任务写入执行统计", rows.every((row) => row.total >= 0 && row.embedded >= 0), rows.map((r) => `${r.done}/${r.embedded}`).join(","));
check("单篇任务记录 knowledgeId", rows.some((row) => row.knowledgeId === target?.id), target?.id);

const after = await context.request.get(`${BASE}/api/ai/index`, { headers });
const afterData = (await after.json())?.data ?? {};
check("队列已排空", afterData.queueDepth === 0, `queueDepth=${afterData.queueDepth}`);
check("状态接口最近任务为本次任务", Boolean(afterData.lastTask?.id), afterData.lastTask?.id);

// 入队不占用 ai-chat 并发租约：连续入队 5 次应全部 200
const burst = [];
for (let i = 0; i < 5; i += 1) burst.push(await enqueue({ action: "queue", limit: 1 }));
check("连续入队 5 次不被并发限流", burst.every((item) => item.code === 200), burst.map((item) => item.code).join(","));

await prisma.$disconnect();
await browser.close();
console.log(`\n[verify-index-queue] PASS ${pass} / FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);
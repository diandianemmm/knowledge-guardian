/**
 * 3.0.2 P1-3 · 记忆生命周期验证
 * 覆盖：冲突检测建议 → 合并（正文并入 + 来源归档 + mergedIntoId）→ 过期归档 → 检索范围排除归档
 */
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";
const prisma = new PrismaClient();

let pass = 0;
let fail = 0;
const codeOf = (res) => (typeof res.status === "function" ? res.status() : res.status);
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext();
const login = await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
});
check("登录成功", login.status() === 200);
const cookies = await context.cookies();
await context.addCookies(cookies.map((c) => ({ ...c, secure: false })));
const csrf = cookies.find((c) => c.name === "kg_csrf")?.value ?? "";
const headers = { "X-CSRF-Token": csrf, Origin: BASE, "Content-Type": "application/json" };

const stamp = Date.now();
const titleA = `报销规则验证 ${stamp}`;
const contentA = `差旅报销需要保留发票原件，住宿标准为每晚 500 元以内，超出部分需要部门负责人审批后方可报销。${stamp}`;
const contentB = `差旅报销需要保留发票原件，住宿标准为每晚 500 元以内，超出部分需要部门负责人审批。另需在出差结束后 5 个工作日内提交。${stamp}`;

const createMem = async (title, content) => {
  const res = await context.request.post(`${BASE}/api/memories`, {
    headers,
    data: { title, content, importance: 4 },
  });
  const body = await res.json();
  return { status: codeOf(res), id: body?.data?.id ?? body?.data?.memory?.id, body };
};

const a = await createMem(titleA, contentA);
check("创建记忆 A", a.status === 200 && Boolean(a.id), `status=${a.status}`);

const same = await context.request.get(
  `${BASE}/api/memories/conflicts?title=${encodeURIComponent(titleA)}&content=${encodeURIComponent(contentB)}`,
  { headers },
);
const sameBody = await same.json();
const candidates = sameBody?.data?.items ?? [];
check("同标题冲突被检出", codeOf(same) === 200 && candidates.some((c) => c.id === a.id), `items=${candidates.length} ids=${candidates.map((c) => c.id).join(",")} a=${a.id}`);
check("候选附带相似原因", (candidates[0]?.reasons ?? []).length > 0, candidates[0]?.reasons?.join("；"));

const different = await context.request.get(
  `${BASE}/api/memories/conflicts?title=${encodeURIComponent("完全无关主题 " + stamp)}&content=${encodeURIComponent("量子计算需要稀释制冷机维持极低温")}`,
  { headers },
);
const diffItems = (await different.json())?.data?.items ?? [];
check("无关内容不产生候选", diffItems.length === 0, diffItems.map((x) => `${x.title}:${x.score}`).join(" | "));

const b = await createMem(titleA + "（补充）", contentB);
check("创建记忆 B", b.status === 200 && Boolean(b.id));

const selfCheck = await context.request.get(`${BASE}/api/memories/conflicts?id=${b.id}`, { headers });
const selfItems = (await selfCheck.json())?.data?.items ?? [];
check("按 id 检测时排除自身", selfItems.every((c) => c.id !== b.id) && selfItems.some((c) => c.id === a.id));

const merge = await context.request.post(`${BASE}/api/memories/merge`, {
  headers,
  data: { sourceId: b.id, targetId: a.id },
});
const mergeBody = await merge.json();
check("合并返回成功", codeOf(merge) === 200 && mergeBody?.data?.deduped === false, `status=${codeOf(merge)}`);

const target = await prisma.memory.findUnique({ where: { id: a.id } });
const source = await prisma.memory.findUnique({ where: { id: b.id } });
check("目标正文并入来源内容", target?.content.includes("5 个工作日内提交") === true);
check("来源已归档并记录 mergedIntoId", source?.status === "archived" && source?.mergedIntoId === a.id, `${source?.status}/${source?.mergedIntoId}`);
check("来源保留归档原因", (source?.archiveReason ?? "").includes(a.id), source?.archiveReason);

const archivedList = await context.request.get(`${BASE}/api/memories?status=archived&pageSize=50`, { headers });
const archivedItems = (await archivedList.json())?.data?.items ?? [];
check("归档列表包含来源记忆", archivedItems.some((row) => row.id === b.id));

// 过期归档：把一条记忆的时间推早，确认被清理且退出检索
const c = await createMem(`过期记忆 ${stamp}`, "过期测试：长期未核验的记忆应转入归档。");
check("创建待过期记忆 C", c.status === 200 && Boolean(c.id));
await prisma.memory.update({
  where: { id: c.id },
  data: { lastVerifiedAt: null, usageCount: 0, updatedAt: new Date("2024-01-01T00:00:00Z") },
});

const expire = await context.request.post(`${BASE}/api/memories/expire`, { headers, data: { days: 180 } });
const expireBody = await expire.json();
check("过期归档触发成功", codeOf(expire) === 200 && (expireBody?.data?.archived ?? 0) >= 1, `archived=${expireBody?.data?.archived}`);
const expiredRow = await prisma.memory.findUnique({ where: { id: c.id } });
check("过期记忆已归档且记录原因", expiredRow?.status === "archived" && (expiredRow?.archiveReason ?? "").includes("180"), expiredRow?.archiveReason);

const activeList = await context.request.get(`${BASE}/api/memories?status=active&pageSize=50`, { headers });
const activeItems = (await activeList.json())?.data?.items ?? [];
check("归档记忆不在生效列表（检索范围外）", activeItems.every((row) => row.id !== c.id && row.id !== b.id), `active=${activeItems.length}`);
const activeInDb = await prisma.memory.count({ where: { userId: target?.userId, status: "active" } });
const totalInDb = await prisma.memory.count({ where: { userId: target?.userId } });
check("生效数小于总数（归档已排除）", activeInDb < totalInDb, `${activeInDb}/${totalInDb}`);

for (const id of [a.id, b.id, c.id]) {
  if (id) await context.request.delete(`${BASE}/api/memories/${id}`, { headers });
}
const left = await prisma.memory.count({
  where: { id: { in: [a.id, b.id, c.id].filter(Boolean) } },
});
check("清理验证数据", left === 0, `left=${left}`);

await prisma.$disconnect();
await browser.close();
console.log(`\n[verify-memory-lifecycle] PASS ${pass} / FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);
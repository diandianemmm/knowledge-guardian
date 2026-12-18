/**
 * 3.0 · 记忆生命周期验证：待确认态 / 确认生效 / 拒绝 / 检索隔离 / 使用记录
 * 用法：node scripts/verify-memory.mjs（需服务已启动）
 */
const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";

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
async function request(pathname, init = {}) {
  const res = await fetch(`${BASE}${pathname}`, { ...init, headers: { ...auth, ...(init.headers || {}) } });
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 150) };
  }
  return { status: res.status, json };
}
const post = (path, body) =>
  request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const patch = (path, body) =>
  request(path, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const token = `p3${Date.now()}`;
const token2 = `p3r${Date.now()}`;

// 1) AI 辅助记忆 → 待确认
const created = await post("/api/memories", {
  title: `${token} 偏好记录`,
  content: "用户偏好用 SQLite 本地部署，跨设备时需要备份 dev.db。",
  origin: "ai_assisted",
  importance: 2,
});
const memoryId = created.json?.data?.id ?? "";
check("创建 AI 辅助记忆", created.status === 200 && Boolean(memoryId), `status=${created.status}`);

const pending = await request(`/api/memories?status=pending&q=${token}`);
const pendingItem = pending.json?.data?.items?.find((item) => item.id === memoryId);
check("新记忆进入待确认列表", Boolean(pendingItem), `status=${pending.status}`);
check("待确认记忆未确认且状态为 pending", pendingItem?.status === "pending" && pendingItem?.confirmedByUser === false, `status=${pendingItem?.status}`);
check("置信度为默认 55", pendingItem?.confidence === 55, `confidence=${pendingItem?.confidence}`);

// 2) 未确认时不得进入检索
const before = await post("/api/ai/chat", { question: `${token} 偏好 部署` });
const beforeCitations = before.json?.data?.citations ?? [];
check("问答请求成功（模型不可用时降级）", before.status === 200, `status=${before.status} degraded=${before.json?.data?.degraded}`);
check("待确认记忆不参与检索", !beforeCitations.some((item) => item.sourceType === "memory" && item.id === memoryId), `citations=${beforeCitations.length}`);

// 3) 确认 → 生效 + 记录核验时间
const confirmed = await patch(`/api/memories/${memoryId}`, { confirmedByUser: true });
check("确认操作成功", confirmed.status === 200, `status=${confirmed.status}`);
const active = await request(`/api/memories?status=active&q=${token}`);
const activeItem = active.json?.data?.items?.find((item) => item.id === memoryId);
check("确认后状态为 active", activeItem?.status === "active" && activeItem?.confirmedByUser === true, `status=${activeItem?.status}`);
check("确认后写入 lastVerifiedAt", Boolean(activeItem?.lastVerifiedAt), `lastVerifiedAt=${activeItem?.lastVerifiedAt}`);

// 4) 确认后进入检索，并记录使用
const after = await post("/api/ai/chat", { question: `${token} 偏好 部署` });
const afterCitations = after.json?.data?.citations ?? [];
check("确认后记忆被检索引用", afterCitations.some((item) => item.sourceType === "memory" && item.id === memoryId), `citations=${afterCitations.length}`);
const used = await request(`/api/memories?q=${token}`);
const usedItem = used.json?.data?.items?.find((item) => item.id === memoryId);
check("使用次数已累加", (usedItem?.usageCount ?? 0) >= 1, `usageCount=${usedItem?.usageCount}`);

// 5) 拒绝流程
const created2 = await post("/api/memories", {
  title: `${token2} 临时推测`,
  content: "可能喜欢夜间工作。",
  origin: "ai_assisted",
});
const memory2 = created2.json?.data?.id ?? "";
const rejected = await patch(`/api/memories/${memory2}`, { status: "rejected" });
check("拒绝操作成功", rejected.status === 200, `status=${rejected.status}`);
const rejectedList = await request(`/api/memories?status=rejected&q=${token2}`);
check("拒绝后进入已拒绝列表", Boolean(rejectedList.json?.data?.items?.some((item) => item.id === memory2)), `status=${rejectedList.status}`);
const afterReject = await post("/api/ai/chat", { question: `${token2} 夜间 工作` });
check("已拒绝记忆不参与检索", !(afterReject.json?.data?.citations ?? []).some((item) => item.sourceType === "memory" && item.id === memory2), "");

// 6) 提炼参数校验（不实际调用模型）
const emptyDistill = await post("/api/memories/distill", {});
check("提炼空参数返回 400", emptyDistill.status === 400, `status=${emptyDistill.status} msg=${emptyDistill.json?.error || ""}`);

// 7) 清理
for (const id of [memoryId, memory2]) {
  if (id) {
    const res = await fetch(`${BASE}/api/memories/${id}`, { method: "DELETE", headers: auth });
    check(`清理记忆 ${id.slice(-6)}`, res.status === 200, `status=${res.status}`);
  }
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
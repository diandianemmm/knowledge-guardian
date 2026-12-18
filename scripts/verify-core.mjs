/**
 * 3.0 · 基础架构验证：统一校验（zod）/ CSP / 参数污染剥离
 * 用法：node scripts/verify-core.mjs（需服务已启动）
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

// 1) CSP 响应头
const page = await fetch(`${BASE}/login`);
const csp = page.headers.get("content-security-policy") || "";
check("登录页返回 CSP", csp.includes("default-src 'self'"), csp.slice(0, 80));
check("CSP 禁用 object / frame 嵌入", csp.includes("object-src 'none'") && csp.includes("frame-ancestors 'none'"), "");

const login = await fetch(`${BASE}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
const cookie = (login.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
const csrf = /(?:^|;\s*)kg_csrf=([^;]+)/.exec(cookie)?.[1] ?? "";
check("登录成功", login.status === 200 && Boolean(csrf), `status=${login.status}`);

const auth = { Cookie: cookie, "X-CSRF-Token": csrf };
async function postJson(pathname, body) {
  const res = await fetch(`${BASE}${pathname}`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, json };
}

// 2) 缺字段 → 400 + 字段级中文提示
const missing = await postJson("/api/knowledge", {});
check("缺标题返回 400", missing.status === 400, `status=${missing.status}`);
check(
  "错误信息定位到字段",
  String(missing.json?.error || "").includes("title") && String(missing.json?.error || "").includes("不能为空"),
  missing.json?.error || "",
);

// 3) 类型错误 → 400（不再进入业务逻辑）
const wrongType = await postJson("/api/knowledge", { title: 123 });
check("标题类型错误返回 400", wrongType.status === 400, `status=${wrongType.status} msg=${wrongType.json?.error || ""}`);

// 4) 未声明字段被剥离
const extra = await postJson("/api/knowledge", {
  title: `架构验证 ${Date.now()}`,
  content: "校验用",
  hack: "should-be-stripped",
});
const createdId = extra.json?.data?.id ?? "";
check("带未声明字段仍可创建（字段被剥离）", extra.status === 200 && Boolean(createdId), `status=${extra.status}`);
check("响应不含未声明字段", !JSON.stringify(extra.json).includes("should-be-stripped"), "");

// 5) 记忆缺正文 → 400
const mem = await postJson("/api/memories", { title: "只给标题" });
check("记忆缺正文返回 400", mem.status === 400, `status=${mem.status} msg=${mem.json?.error || ""}`);

// 6) 检索参数为空 → 400
const empty = await postJson("/api/ai/retrieve", { question: "   " });
check("空问题返回 400", empty.status === 400, `status=${empty.status}`);

// 7) 枚举校验
const badAction = await postJson("/api/ai/index", { action: "destroy" });
check("非法 action 返回 400", badAction.status === 400, `status=${badAction.status} msg=${badAction.json?.error || ""}`);

// 清理：删除本次创建的知识
if (createdId) {
  const res = await fetch(`${BASE}/api/knowledge/${createdId}`, { method: "DELETE", headers: auth });
  check("清理测试知识", res.status === 200, `status=${res.status}`);
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
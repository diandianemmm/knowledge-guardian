/**
 * P0 验证：模型地址 SSRF 拦截（含历史数据在请求阶段被拦下的情况）
 * 用法：先启动服务（3100），再 node scripts/verify-model-ssrf.mjs
 */
import { PrismaClient } from "@prisma/client";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const prisma = new PrismaClient();

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
};

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const cookie = (res.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
  const csrf = /(?:^|;\s*)kg_csrf=([^;]+)/.exec(cookie)?.[1] ?? "";
  return { status: res.status, cookie, csrf };
}

const session = await login();
check("登录成功", session.status === 200 && Boolean(session.cookie), `status=${session.status}`);

const model = await prisma.aIModel.findFirst({
  where: { user: { email: EMAIL } },
  include: { provider: true },
  orderBy: { createdAt: "desc" },
});
if (!model?.provider) {
  console.log("SKIP  没有可用模型，无法做请求阶段拦截验证");
  await prisma.$disconnect();
  process.exit(0);
}
const original = model.provider.baseUrl;

// 直接改库模拟「修复前已经存下内网地址」的历史数据，绕过 API 校验
await prisma.aIProvider.update({ where: { id: model.provider.id }, data: { baseUrl: "http://127.0.0.1:9/v1" } });
const blocked = await fetch(`${BASE}/api/models/${model.id}/test`, {
  method: "POST",
  headers: { Cookie: session.cookie, "X-CSRF-Token": session.csrf },
});
const payload = await blocked.json().catch(() => ({}));
check(
  "历史内网地址在连接测试前被拦下（不发请求）",
  blocked.status === 400 && /内网|本机|元数据|保留/.test(JSON.stringify(payload)),
  `status=${blocked.status} msg=${(payload?.error?.message || payload?.message || "").slice(0, 60)}`,
);

// 模拟「域名解析到内网」：localhost 变体
await prisma.aIProvider.update({ where: { id: model.provider.id }, data: { baseUrl: "http://localhost:11434/v1" } });
const blockedLocal = await fetch(`${BASE}/api/models/${model.id}/test`, {
  method: "POST",
  headers: { Cookie: session.cookie, "X-CSRF-Token": session.csrf },
});
check(
  "localhost（本地大模型地址）默认被拦截",
  blockedLocal.status === 400,
  `status=${blockedLocal.status}`,
);

// 恢复原地址，保证演示数据可继续使用
await prisma.aIProvider.update({ where: { id: model.provider.id }, data: { baseUrl: original } });
const restored = await prisma.aIProvider.findUnique({ where: { id: model.provider.id } });
check("测试后已恢复原始地址", restored?.baseUrl === original, `baseUrl=${restored?.baseUrl}`);

await prisma.$disconnect();
console.log(`\n=== ${pass}/${pass + fail} 通过，${fail} 失败 ===`);

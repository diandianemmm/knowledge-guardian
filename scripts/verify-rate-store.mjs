/**
 * 3.0.2 P1-1 · 数据库限流存储验证（RATE_STORE=database）
 * PHASE=1：连续错误登录触发 429，并写 Database 桶；把邮箱写入 test-results/rate-store-phase.json
 * PHASE=2：重启服务后（同一数据库）再次尝试，必须仍被 429 拦截，证明窗口跨进程共享
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const BASE = "http://127.0.0.1:3100";
const PHASE = process.env.PHASE || "1";
const STATE = path.join(process.cwd(), "test-results", "rate-store-phase.json");

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

async function login(email) {
  const response = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "wrong-password-#2026" }),
  });
  return { status: response.status, headers: Object.fromEntries(response.headers) };
}

if (PHASE === "1") {
  const email = `ratelimit+${Date.now()}@kg.local`;
  const statuses = [];
  let last = null;
  for (let i = 0; i < 7; i += 1) {
    last = await login(email);
    statuses.push(last.status);
  }
  check("前 6 次错误登录返回 401", statuses.slice(0, 6).every((code) => code === 401), statuses.join(","));
  check("第 7 次被数据库限流拦截（429）", last.status === 429, `status=${last.status}`);
  check("429 携带 Retry-After", Boolean(last.headers["retry-after"]), last.headers["retry-after"]);
  check("429 携带 X-RateLimit-Limit", Boolean(last.headers["x-ratelimit-limit"]), last.headers["x-ratelimit-limit"]);

  const prisma = new PrismaClient();
  try {
    const rows = await prisma.rateLimitBucket.findMany({ where: { key: { contains: email } } });
    check("RateLimitBucket 写入共享桶", rows.length > 0 && Number(rows[0].count) >= 6, `rows=${rows.length} count=${rows[0]?.count}`);
  } finally {
    await prisma.$disconnect();
  }
  await fs.mkdir(path.dirname(STATE), { recursive: true });
  await fs.writeFile(STATE, JSON.stringify({ email, statuses, at: new Date().toISOString() }), "utf8");
} else {
  const state = JSON.parse(await fs.readFile(STATE, "utf8"));
  const result = await login(state.email);
  check("重启后同一邮箱仍被 429（跨进程共享）", result.status === 429, `status=${result.status}`);
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.rateLimitBucket.findMany({ where: { key: { contains: state.email } } });
    check("重启后桶计数保留", rows.length > 0 && Number(rows[0].count) >= 7, `count=${rows[0]?.count}`);
  } finally {
    await prisma.$disconnect();
  }
}

console.log(`\n合计：PASS ${pass} / FAIL ${fail}`);
process.exit(fail > 0 ? 1 : 0);
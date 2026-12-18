/**
 * 3.2 · P10.5 多实例共享限流验证（RATE_STORE=database）
 *
 * 目标：证明两个进程共享同一份计数，阈值不随实例数放大。
 * 做法：起 3190/3191 两个实例（均 RATE_STORE=database，关闭 bypass），
 *      用同一 IP + 邮箱交替打登录（错误密码），确认：
 *      - 前 6 次为 400（凭证错误），不是 429；
 *      - 第 7 次起 429，且带 Retry-After / X-RateLimit-*；
 *      - 在另一个实例上继续请求仍然 429（计数是共享的，不是各实例各算一份）；
 *      - RateLimitBucket 中该 key 只有一行且 count 已超阈值。
 *
 * 用法：node scripts/verify-multi-instance-rate.mjs
 */
import { spawn } from "node:child_process";
import { PrismaClient } from "@prisma/client";

const A = "http://127.0.0.1:3190";
const B = "http://127.0.0.1:3191";
const EMAIL = "multi-instance-probe@kg.local";
const PASSWORD = "WrongPassword#2026";
const LIMIT = 6;

const prisma = new PrismaClient();
let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const env = { ...process.env, RATE_STORE: "database", ALLOW_RATE_LIMIT_BYPASS: "false", NODE_ENV: "production" };
const children = [];
function start(port) {
  const child = spawn("npm", ["run", "start", "--", "-p", String(port)], {
    env,
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", () => undefined);
  child.stderr.on("data", () => undefined);
  children.push(child);
  return child;
}
async function waitReady(base, seconds = 90) {
  for (let i = 0; i < seconds; i += 1) {
    try {
      const response = await fetch(`${base}/login`);
      if (response.ok) return true;
    } catch {
      /* 尚未就绪 */
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return false;
}

async function attempt(base) {
  const response = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  return {
    status: response.status,
    retryAfter: response.headers.get("retry-after"),
    remaining: response.headers.get("x-ratelimit-remaining"),
    limit: response.headers.get("x-ratelimit-limit"),
  };
}

try {
  // 清理历史计数，保证本次从干净窗口开始
  await prisma.rateLimitBucket.deleteMany({
    where: { OR: [{ key: { startsWith: "login:" } }, { key: { startsWith: "global:" } }, { key: { startsWith: "write:" } }] },
  });

  start(3190);
  start(3191);
  const [readyA, readyB] = await Promise.all([waitReady(A), waitReady(B)]);
  check("两个实例均已就绪", readyA && readyB, `3190=${readyA} 3191=${readyB}`);
  if (!readyA || !readyB) throw new Error("实例未就绪，终止取证");

  const results = [];
  for (let i = 0; i < LIMIT; i += 1) {
    results.push(await attempt(i % 2 === 0 ? A : B));
  }
  check(
    `前 ${LIMIT} 次跨实例登录均未触发限流（400/401）`,
    results.every((item) => item.status === 400 || item.status === 401),
    results.map((item) => item.status).join(","),
  );

  const seventhOnA = await attempt(A);
  check("第 7 次请求 429", seventhOnA.status === 429, `status=${seventhOnA.status}`);
  check("429 带 Retry-After", Number(seventhOnA.retryAfter) > 0, `retry-after=${seventhOnA.retryAfter}`);
  check(
    "429 带 X-RateLimit-* 响应头",
    seventhOnA.limit === String(LIMIT) && seventhOnA.remaining === "0",
    `limit=${seventhOnA.limit} remaining=${seventhOnA.remaining}`,
  );

  const eighthOnB = await attempt(B);
  check("在另一实例上仍然 429（计数共享）", eighthOnB.status === 429, `status=${eighthOnB.status}`);

  const rows = await prisma.rateLimitBucket.findMany({
    where: { key: { startsWith: `login:` } },
    orderBy: { count: "desc" },
  });
  const row = rows.find((item) => item.key.includes(EMAIL.split("@")[0]) || true) ?? rows[0];
  check("共享计数表只记录一行该维度", rows.length === 1, `rows=${rows.length} key=${row?.key ?? "-"}`);
  check("计数行已累计到 ≥8（含被拒绝的请求）", Number(row?.count ?? 0) >= 8, `count=${row?.count ?? 0}`);
} catch (error) {
  check("脚本执行未中断", false, String(error?.message ?? error));
} finally {
  await prisma.rateLimitBucket
    .deleteMany({ where: { OR: [{ key: { startsWith: "login:" } }, { key: { startsWith: "global:" } }, { key: { startsWith: "write:" } }] } })
    .catch(() => undefined);
  const leftover = await prisma.rateLimitBucket.count({ where: { key: { contains: EMAIL.split("@")[0] } } });
  check("测试限流计数已清理", leftover === 0, `leftover=${leftover}`);
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      /* 已退出 */
    }
  }
  await prisma.$disconnect();
}

console.log(`\n[verify-multi-instance-rate] PASS ${pass} / FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);
/**
 * P10.2 · 账户完整性验收
 *
 * A 邮箱验证：注册即发一次性令牌（开发模式写 storage/dev/tokens.log）
 *   - 未验证时导出 / 完整包 / 注销均 403；验证后放行
 *   - 令牌重放 400；过期 400
 * B 找回密码：不存在邮箱与存在邮箱返回相同结果与近似耗时（防枚举）
 *   - 一次性重置令牌；重置后所有会话失效（旧 cookie 401）、旧密码失效、新密码可登录；重放 400
 * C 可选 TOTP 2FA：setup → 错误码拒绝 → 正确码启用（返回 10 个恢复码）
 *   - 登录分两步（twoFactorRequired + challengeToken）；错误码 401；正确码建立会话
 *   - 恢复码可登录且一次性（重放 401）；关闭后登录恢复单步
 * D UI 入口：登录页「忘记密码？」、/forgot-password、/reset-password、设置页账户安全区
 *
 * 前置：3101（ALLOW_RATE_LIMIT_BYPASS=true），已执行 npm run db:migrate。
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://127.0.0.1:3101";
const STAMP = Date.now();
const EMAIL = `account-${STAMP}@kg.local`;
const EMAIL2 = `account2-${STAMP}@kg.local`;
const PASSWORD = "Lifecycle#2026";
const NEW_PASSWORD = "Lifecycle#2026New";
const DEV_TOKENS = path.join(process.cwd(), "storage", "dev", "tokens.log");

const prisma = new PrismaClient();
let pass = 0;
let fail = 0;
let browser = null;

const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

// ---------------- TOTP（与 src/lib/totp.ts 同算法） ----------------
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Decode(text) {
  const clean = text.replace(/=+$/g, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const output = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}
function totpCode(secret) {
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buffer = Buffer.alloc(8);
  buffer.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buffer.writeUInt32BE(counter % 2 ** 32, 4);
  const hmac = crypto.createHmac("sha1", base32Decode(secret)).update(buffer).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

async function fetchJson(url, init = {}, cookie = "") {
  const headers = { "Content-Type": "application/json", ...(init.headers ?? {}) };
  if (cookie) headers.Cookie = cookie;
  const startedAt = Date.now();
  const response = await fetch(url, { ...init, headers });
  const elapsed = Date.now() - startedAt;
  const setCookie = (response.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
  const text = await response.text();
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = null;
  }
  return { status: response.status, payload, setCookie, elapsed };
}

function cookieValue(setCookie, name) {
  return (setCookie.match(new RegExp(`${name}=([^;]+)`)) ?? [])[1] ?? "";
}

async function readDevToken(email, kind) {
  try {
    const text = await fs.readFile(DEV_TOKENS, "utf8");
    const lines = text.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
    const match = lines
      .filter((row) => row.email === email && row.kind === kind)
      .sort((a, b) => String(a.at).localeCompare(String(b.at)))
      .pop();
    return match?.token ?? "";
  } catch {
    return "";
  }
}

async function cleanup() {
  try {
    await prisma.user.deleteMany({ where: { email: { in: [EMAIL, EMAIL2] } } });
    await prisma.accountDeletion.deleteMany({ where: { emailMasked: { contains: "account-" } } }).catch(() => null);
    // 清理本次写入的开发令牌行
    try {
      const text = await fs.readFile(DEV_TOKENS, "utf8");
      const kept = text
        .split(/\r?\n/)
        .filter(Boolean)
        .filter((line) => !line.includes(EMAIL))
        .join("\n");
      await fs.writeFile(DEV_TOKENS, kept ? `${kept}\n` : "", "utf8");
    } catch {
      /* 文件不存在时忽略 */
    }
    const leftover = await prisma.user.count({ where: { email: { in: [EMAIL, EMAIL2] } } });
    check("测试数据已清理", leftover === 0, `leftover=${leftover}`);
  } catch (error) {
    check("测试数据清理", false, String(error).slice(0, 140));
  }
}

async function main() {
  // ---------------- A. 邮箱验证 ----------------
  const register = await fetchJson(`${BASE}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({ email: EMAIL, name: "账户完整性验证", password: PASSWORD }),
  });
  const tempCookie = register.setCookie;
  const tempCsrf = cookieValue(register.setCookie, "kg_csrf");
  const tempApi = (p, init = {}) =>
    fetchJson(`${BASE}${p}`, {
      ...init,
      headers: { "X-CSRF-Token": tempCsrf, Cookie: tempCookie, ...(init.headers ?? {}) },
    });
  check(
    "注册成功且标记邮箱未验证",
    (register.status === 200 || register.status === 201) && register.payload?.data?.emailVerified === false,
    `status=${register.status}`,
  );
  check(
    "注册响应明确标注开发模式令牌位置",
    String(register.payload?.data?.verificationHint ?? "").includes("开发模式"),
    String(register.payload?.data?.verificationHint ?? "").slice(0, 40),
  );
  let devLogExists = true;
  try {
    await fs.access(DEV_TOKENS);
  } catch {
    devLogExists = false;
  }
  check("开发模式令牌写入服务端日志文件", devLogExists, DEV_TOKENS);

  const denyExport = await tempApi("/api/export?format=json");
  const denyBundle = await tempApi("/api/export/bundle");
  const denyDelete = await tempApi("/api/account", {
    method: "DELETE",
    body: JSON.stringify({ password: PASSWORD, confirmPhrase: "注销账号", acknowledgedExport: true }),
  });
  check("未验证邮箱拒绝轻量导出（403）", denyExport.status === 403, `status=${denyExport.status}`);
  check("未验证邮箱拒绝完整包导出（403）", denyBundle.status === 403, `status=${denyBundle.status}`);
  check("未验证邮箱拒绝注销（403）", denyDelete.status === 403, `status=${denyDelete.status}`);

  const verifyToken = await readDevToken(EMAIL, "verify-email");
  check("能从开发日志取到验证令牌", verifyToken.length > 20, `len=${verifyToken.length}`);
  const verify = await fetchJson(`${BASE}/api/auth/email/verify`, {
    method: "POST",
    body: JSON.stringify({ token: verifyToken }),
  });
  check("验证令牌通过", verify.status === 200 && verify.payload?.data?.verified === true, `status=${verify.status}`);
  const replayVerify = await fetchJson(`${BASE}/api/auth/email/verify`, {
    method: "POST",
    body: JSON.stringify({ token: verifyToken }),
  });
  check("验证令牌重放被拒绝（400）", replayVerify.status === 400, `status=${replayVerify.status} ${replayVerify.payload?.error ?? ""}`);
  const allowExport = await tempApi("/api/export?format=json");
  check("验证后导出放行（200）", allowExport.status === 200, `status=${allowExport.status}`);

  // 过期令牌：另一账户发令牌后把过期时间改到过去
  const register2 = await fetchJson(`${BASE}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({ email: EMAIL2, name: "过期令牌验证", password: PASSWORD }),
  });
  const temp2Cookie = register2.setCookie;
  const temp2Csrf = cookieValue(register2.setCookie, "kg_csrf");
  const temp2Api = (p, init = {}) =>
    fetchJson(`${BASE}${p}`, {
      ...init,
      headers: { "X-CSRF-Token": temp2Csrf, Cookie: temp2Cookie, ...(init.headers ?? {}) },
    });
  const resend = await temp2Api("/api/auth/email/verify-request", { method: "POST", body: "{}" });
  check("重发验证令牌成功", resend.status === 200 && resend.payload?.data?.sent === true, `status=${resend.status}`);
  const expiredToken = await readDevToken(EMAIL2, "verify-email");
  await prisma.user.update({
    where: { email: EMAIL2 },
    data: { emailTokenExpires: new Date(Date.now() - 60_000) },
  });
  const expired = await fetchJson(`${BASE}/api/auth/email/verify`, {
    method: "POST",
    body: JSON.stringify({ token: expiredToken }),
  });
  check("过期验证令牌被拒绝（400）", expired.status === 400 && /过期/.test(expired.payload?.error ?? ""), `status=${expired.status}`);

  // ---------------- B. 找回密码 ----------------
  const ghost = await fetchJson(`${BASE}/api/auth/password/forgot`, {
    method: "POST",
    body: JSON.stringify({ email: `ghost-${STAMP}@kg.local` }),
  });
  const real = await fetchJson(`${BASE}/api/auth/password/forgot`, {
    method: "POST",
    body: JSON.stringify({ email: EMAIL }),
  });
  check("不存在的邮箱同样返回 200（防枚举）", ghost.status === 200 && ghost.payload?.data?.sent === true, `status=${ghost.status}`);
  check(
    "存在与不存在邮箱的响应文案一致",
    String(ghost.payload?.data?.hint ?? "") === String(real.payload?.data?.hint ?? ""),
  );
  check(
    "两类请求耗时接近（防时序枚举）",
    Math.abs(ghost.elapsed - real.elapsed) < 300 && ghost.elapsed >= 190,
    `ghost=${ghost.elapsed}ms real=${real.elapsed}ms`,
  );

  const resetToken = await readDevToken(EMAIL, "reset-password");
  check("能从开发日志取到重置令牌", resetToken.length > 20, `len=${resetToken.length}`);
  const reset = await fetchJson(`${BASE}/api/auth/password/reset`, {
    method: "POST",
    body: JSON.stringify({ token: resetToken, password: NEW_PASSWORD }),
  });
  check("重置密码成功", reset.status === 200 && reset.payload?.data?.reset === true, `status=${reset.status}`);
  // /api/auth/me 未登录时按契约返回 200 + user:null（不是 401），因此同时断言数据与行数
  const oldSession = await tempApi("/api/auth/me");
  const sessionsLeft = await prisma.session.count({ where: { user: { email: EMAIL } } });
  check(
    "重置后旧会话立即失效",
    oldSession.status === 200 && oldSession.payload?.data?.user === null && sessionsLeft === 0,
    `user=${JSON.stringify(oldSession.payload?.data?.user ?? null)} sessions=${sessionsLeft}`,
  );
  const oldLogin = await fetchJson(`${BASE}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  check("旧密码无法登录", oldLogin.status === 401 || oldLogin.status === 400, `status=${oldLogin.status}`);
  const newLogin = await fetchJson(`${BASE}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email: EMAIL, password: NEW_PASSWORD }),
  });
  check("新密码可登录", newLogin.status === 200 && newLogin.payload?.ok === true, `status=${newLogin.status}`);
  const replayReset = await fetchJson(`${BASE}/api/auth/password/reset`, {
    method: "POST",
    body: JSON.stringify({ token: resetToken, password: "Another#2026" }),
  });
  check("重置令牌重放被拒绝（400）", replayReset.status === 400, `status=${replayReset.status}`);

  let sessionCookie = newLogin.setCookie;
  let csrf = cookieValue(newLogin.setCookie, "kg_csrf");
  const api = (p, init = {}) =>
    fetchJson(`${BASE}${p}`, {
      ...init,
      headers: { "X-CSRF-Token": csrf, Cookie: sessionCookie, ...(init.headers ?? {}) },
    });

  // ---------------- C. 两步验证 ----------------
  const setupBad = await api("/api/account/2fa/setup", {
    method: "POST",
    body: JSON.stringify({ password: "WrongPassword#1" }),
  });
  check("2FA setup 需要正确密码", setupBad.status === 400, `status=${setupBad.status}`);
  const setup = await api("/api/account/2fa/setup", {
    method: "POST",
    body: JSON.stringify({ password: NEW_PASSWORD }),
  });
  const secret = setup.payload?.data?.secret ?? "";
  const uri = setup.payload?.data?.uri ?? "";
  check("生成 TOTP 密钥与 otpauth URI", setup.status === 200 && secret.length >= 24 && uri.startsWith("otpauth://totp/"), `secretLen=${secret.length}`);

  const enableBad = await api("/api/account/2fa/enable", {
    method: "POST",
    body: JSON.stringify({ code: "000000" }),
  });
  check("错误动态码拒绝启用（400）", enableBad.status === 400, `status=${enableBad.status}`);
  const enable = await api("/api/account/2fa/enable", {
    method: "POST",
    body: JSON.stringify({ code: totpCode(secret) }),
  });
  const recoveryCodes = enable.payload?.data?.recoveryCodes ?? [];
  check(
    "正确动态码启用并返回 10 个恢复码",
    enable.status === 200 && enable.payload?.data?.enabled === true && recoveryCodes.length === 10,
    `count=${recoveryCodes.length}`,
  );

  const step1 = await fetchJson(`${BASE}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email: EMAIL, password: NEW_PASSWORD }),
  });
  const challengeToken = step1.payload?.data?.challengeToken ?? "";
  check(
    "启用后登录返回两步挑战且不下发会话",
    step1.status === 200 &&
      step1.payload?.data?.twoFactorRequired === true &&
      challengeToken.length > 20 &&
      !cookieValue(step1.setCookie, "kg_session"),
    `status=${step1.status}`,
  );
  const badCode = await fetchJson(`${BASE}/api/auth/login/2fa`, {
    method: "POST",
    body: JSON.stringify({ challengeToken, code: "000000" }),
  });
  check("错误动态码登录被拒（401）", badCode.status === 401, `status=${badCode.status}`);
  const goodCode = await fetchJson(`${BASE}/api/auth/login/2fa`, {
    method: "POST",
    body: JSON.stringify({ challengeToken, code: totpCode(secret) }),
  });
  check(
    "正确动态码完成登录并下发会话",
    goodCode.status === 200 && cookieValue(goodCode.setCookie, "kg_session").length > 0,
    `status=${goodCode.status}`,
  );
  sessionCookie = goodCode.setCookie;
  csrf = cookieValue(goodCode.setCookie, "kg_csrf");
  const me = await api("/api/auth/me");
  check("两步登录后的会话可用", me.status === 200, `status=${me.status}`);

  const step1b = await fetchJson(`${BASE}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email: EMAIL, password: NEW_PASSWORD }),
  });
  const challenge2 = step1b.payload?.data?.challengeToken ?? "";
  const recoveryLogin = await fetchJson(`${BASE}/api/auth/login/2fa`, {
    method: "POST",
    body: JSON.stringify({ challengeToken: challenge2, code: recoveryCodes[0] }),
  });
  check(
    "恢复码可完成登录且标记 recoveryUsed",
    recoveryLogin.status === 200 && recoveryLogin.payload?.data?.recoveryUsed === true,
    `status=${recoveryLogin.status}`,
  );

  const step1c = await fetchJson(`${BASE}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email: EMAIL, password: NEW_PASSWORD }),
  });
  const replayRecovery = await fetchJson(`${BASE}/api/auth/login/2fa`, {
    method: "POST",
    body: JSON.stringify({ challengeToken: step1c.payload?.data?.challengeToken ?? "", code: recoveryCodes[0] }),
  });
  check("恢复码一次性（重放 401）", replayRecovery.status === 401, `status=${replayRecovery.status}`);

  sessionCookie = recoveryLogin.setCookie;
  csrf = cookieValue(recoveryLogin.setCookie, "kg_csrf");
  const disable = await api("/api/account/2fa/disable", {
    method: "POST",
    body: JSON.stringify({ password: NEW_PASSWORD, code: recoveryCodes[1] }),
  });
  check("用恢复码关闭两步验证", disable.status === 200 && disable.payload?.data?.enabled === false, `status=${disable.status}`);
  const singleStep = await fetchJson(`${BASE}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email: EMAIL, password: NEW_PASSWORD }),
  });
  check(
    "关闭后登录恢复单步",
    singleStep.status === 200 && singleStep.payload?.data?.twoFactorRequired !== true && cookieValue(singleStep.setCookie, "kg_session").length > 0,
    `status=${singleStep.status}`,
  );

  // ---------------- D. UI 入口 ----------------
  browser = await chromium.launch({ executablePath: CHROME });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  check("登录页提供「忘记密码？」入口", (await page.getByRole("link", { name: "忘记密码？" }).count()) === 1);
  const forgot = await page.goto(`${BASE}/forgot-password`, { waitUntil: "networkidle" });
  check("找回密码页可访问", forgot?.status() === 200 && (await page.getByRole("heading", { name: "找回密码" }).count()) === 1);
  const resetPage = await page.goto(`${BASE}/reset-password`, { waitUntil: "networkidle" });
  check("重置密码页可访问", resetPage?.status() === 200 && (await page.getByRole("heading", { name: "重置密码" }).count()) === 1);

  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  const castLogin = await context.request.post(`${BASE}/api/auth/login`, {
    data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
  });
  check("演示账户登录成功", castLogin.ok(), `status=${castLogin.status()}`);
  await page.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
  check(
    "设置页展示邮箱验证与两步验证区块",
    (await page.getByText("邮箱验证", { exact: false }).count()) > 0 &&
      (await page.getByText("两步验证（TOTP）", { exact: false }).count()) > 0,
  );
  await browser.close();
  browser = null;
}

try {
  await main();
} catch (error) {
  check("脚本执行", false, String(error).slice(0, 220));
} finally {
  if (browser) await browser.close().catch(() => null);
  await cleanup();
  await prisma.$disconnect();
  console.log(`\n=== ${pass}/${pass + fail} 通过，${fail} 失败 ===`);
  process.exitCode = fail === 0 ? 0 : 1;
}
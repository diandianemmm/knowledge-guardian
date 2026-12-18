/**
 * 3.0 · P9 性能实测（1 万条知识）
 * 对运行中的实例测量：搜索（keyword / hybrid / LIKE 降级）、知识列表（首页 / offset 深页 / cursor）、
 * 驾驶舱、图谱、搜索建议、10 并发。输出 P50/P95/Max 与阈值判定，报告写入 test-results/perf-report.json。
 *
 * 前置：node scripts/perf-seed.mjs 造 10,000 条样本；服务需带 ALLOW_RATE_LIMIT_BYPASS=true 启动。
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";
const EMAIL = "perf@kg.local";
const PASSWORD = "PerfKnowledge#2026";
const SAMPLES = 15;

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext();
const login = await context.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
check("性能账户登录", login.status() === 200, `status=${login.status()}`);
const cookies = await context.cookies();
await context.addCookies(cookies.map((item) => ({ ...item, secure: false })));
const csrf = cookies.find((item) => item.name === "kg_csrf")?.value ?? "";
const headers = { "X-CSRF-Token": csrf, Origin: BASE };

const pct = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[index]);
};

async function measure(name, pathname, { headers: extra = {}, samples = SAMPLES, warmup = 3 } = {}) {
  for (let i = 0; i < warmup; i += 1) await context.request.get(`${BASE}${pathname}`, { headers: extra });
  const times = [];
  for (let i = 0; i < samples; i += 1) {
    const started = performance.now();
    const response = await context.request.get(`${BASE}${pathname}`, { headers: extra });
    const elapsed = performance.now() - started;
    if (response.status() !== 200) throw new Error(`${name} 返回 ${response.status()}`);
    times.push(Math.round(elapsed));
  }
  return { name, p50: pct(times, 50), p95: pct(times, 95), max: Math.max(...times), times };
}

const results = [];
results.push(await measure("搜索 keyword（FTS5）", "/api/search?q=%E6%80%A7%E8%83%BD%E6%A0%B7%E6%9C%AC&mode=keyword&limit=12"));
results.push(await measure("搜索 keyword + 类型过滤", "/api/search?q=%E6%80%A7%E8%83%BD%E6%A0%B7%E6%9C%AC&type=note&limit=12"));
results.push(await measure("搜索 LIKE 降级（2 字）", "/api/search?q=%E7%B4%A2%E5%BC%95&limit=12"));
results.push(await measure("搜索 hybrid", "/api/search?q=%E6%80%A7%E8%83%BD%E6%A0%B7%E6%9C%AC&mode=hybrid&limit=12"));
results.push(await measure("知识列表首页", "/api/knowledge?page=1&pageSize=12"));
results.push(await measure("知识列表 offset 深页（page=500）", "/api/knowledge?page=500&pageSize=12", { samples: 10 }));
results.push(await measure("搜索建议", "/api/search/suggest?q=%E6%80%A7%E8%83%BD"));

// cursor 深翻：先取一页拿 nextCursor，再测 cursor 请求
const deep = await context.request.get(`${BASE}/api/knowledge?page=500&pageSize=12`, { headers });
const deepBody = await deep.json();
const nextCursor = deepBody?.data?.nextCursor ?? "";
check("列表返回 nextCursor", Boolean(nextCursor), `cursor=${nextCursor.slice(0, 16)}…`);
if (nextCursor) {
  results.push(
    await measure("知识列表 cursor 深页", `/api/knowledge?pageSize=12&cursor=${encodeURIComponent(nextCursor)}`),
  );
}

// 页面级测量（服务端渲染 + API）
for (const [name, pathname] of [["驾驶舱页面", "/dashboard"], ["图谱页面", "/graph"]]) {
  const page = await context.newPage();
  await page.goto(`${BASE}${pathname}`, { waitUntil: "networkidle" });
  const times = [];
  for (let i = 0; i < 8; i += 1) {
    const started = performance.now();
    await page.goto(`${BASE}${pathname}`, { waitUntil: "load" });
    times.push(Math.round(performance.now() - started));
  }
  results.push({ name, p50: pct(times, 50), p95: pct(times, 95), max: Math.max(...times), times });
  await page.close();
}

// 并发：10 个搜索同时发起
const started = performance.now();
const concurrent = await Promise.all(
  Array.from({ length: 10 }, () =>
    context.request.get(`${BASE}/api/search?q=%E6%80%A7%E8%83%BD%E6%A0%B7%E6%9C%AC&mode=keyword&limit=12`, { headers }),
  ),
);
const concurrentTotal = Math.round(performance.now() - started);
const statuses = concurrent.map((item) => item.status());
check("10 并发搜索全部 200", statuses.every((code) => code === 200), `status=${statuses.join(",")}`);
check("10 并发总耗时 ≤ 5000ms", concurrentTotal <= 5000, `${concurrentTotal}ms`);

const byName = Object.fromEntries(results.map((item) => [item.name, item]));
check("搜索 keyword P95 ≤ 1000ms", byName["搜索 keyword（FTS5）"].p95 <= 1000, `${byName["搜索 keyword（FTS5）"].p95}ms`);
check("搜索 LIKE 降级 P95 ≤ 1500ms", byName["搜索 LIKE 降级（2 字）"].p95 <= 1500, `${byName["搜索 LIKE 降级（2 字）"].p95}ms`);
check("搜索 hybrid P95 ≤ 1200ms", byName["搜索 hybrid"].p95 <= 1200, `${byName["搜索 hybrid"].p95}ms`);
check("列表首页 P95 ≤ 500ms", byName["知识列表首页"].p95 <= 500, `${byName["知识列表首页"].p95}ms`);
check("列表 offset 深页 P95 ≤ 1500ms", byName["知识列表 offset 深页（page=500）"].p95 <= 1500, `${byName["知识列表 offset 深页（page=500）"].p95}ms`);
if (byName["知识列表 cursor 深页"]) {
  check("cursor 深页 P95 ≤ 500ms", byName["知识列表 cursor 深页"].p95 <= 500, `${byName["知识列表 cursor 深页"].p95}ms`);
}
check("驾驶舱 P95 ≤ 3000ms", byName["驾驶舱页面"].p95 <= 3000, `${byName["驾驶舱页面"].p95}ms`);
check("图谱 P95 ≤ 3000ms", byName["图谱页面"].p95 <= 3000, `${byName["图谱页面"].p95}ms`);

console.log("\n指标汇总（单位 ms）：");
for (const item of results) {
  console.log(`  ${item.name.padEnd(24, " ")} P50=${String(item.p50).padStart(5)}  P95=${String(item.p95).padStart(5)}  Max=${String(item.max).padStart(5)}`);
}
console.log(`  10 并发搜索总耗时: ${concurrentTotal}ms`);

const report = {
  generatedAt: new Date().toISOString(),
  dataset: { knowledge: 10000, user: EMAIL },
  samples: SAMPLES,
  results,
  concurrency: { requests: 10, totalMs: concurrentTotal, statuses },
};
const dir = path.join(process.cwd(), "test-results");
await fs.mkdir(dir, { recursive: true });
await fs.writeFile(path.join(dir, "perf-report.json"), JSON.stringify(report, null, 2), "utf8");
console.log(`\n报告已写入 test-results/perf-report.json`);
await browser.close();
console.log(`\n合计：PASS ${pass} / FAIL ${fail}`);
process.exit(fail > 0 ? 1 : 0);

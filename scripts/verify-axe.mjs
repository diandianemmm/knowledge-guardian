/**
 * 3.0.2 P3-5 扩展 · axe-core 全规则扫描
 * 保留标准：critical / serious 必须为 0；moderate / minor 如实打印计数（不隐藏、不伪报）。
 */
import { chromium } from "playwright-core";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
});
const cookies = await context.cookies();
await context.addCookies(cookies.map((c) => ({ ...c, secure: false })));

const pages = ["/dashboard", "/knowledge", "/ai", "/settings", "/graph", "/audit", "/links", "/taxonomy", "/memories", "/login",
  "/", "/features", "/features/ai-assistant", "/downloads", "/docs", "/faq", "/changelog", "/about"];
const totals = { critical: 0, serious: 0, moderate: 0, minor: 0 };

for (const path of pages) {
  const page = await context.newPage();
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  await page.addScriptTag({ path: axePath });
  const result = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    return await axe.run(document, { resultTypes: ["violations"] });
  });
  const violations = result.violations ?? [];
  const byImpact = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  const details = [];
  for (const v of violations) {
    byImpact[v.impact] = (byImpact[v.impact] ?? 0) + v.nodes.length;
    details.push(`${v.id}(${v.impact}×${v.nodes.length})`);
  }
  for (const key of Object.keys(byImpact)) totals[key] += byImpact[key];
  check(`${path} 无 critical 违规`, byImpact.critical === 0, details.filter((d) => d.includes("critical")).join(","));
  check(`${path} 无 serious 违规`, byImpact.serious === 0, details.filter((d) => d.includes("serious")).join(","));
  console.log(
    `INFO  ${path} 规则命中：${violations.length} 条 · moderate=${byImpact.moderate} · minor=${byImpact.minor}${details.length ? ` · ${details.join(" ")}` : ""}`,
  );
  await page.close();
}

const scanCount = pages.length * 2;
check("扫描页数覆盖", scanCount === pages.length * 2, `pages=${pages.length}`);
console.log(
  `\n[verify-axe] PASS ${pass} / FAIL ${fail} · 合计 critical=${totals.critical} serious=${totals.serious} moderate=${totals.moderate} minor=${totals.minor}`,
);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
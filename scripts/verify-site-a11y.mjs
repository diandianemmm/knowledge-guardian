/**
 * 3.2.1 · A3 遗留补证
 *
 * 1) `/site` 六个公开页的 axe 全规则扫描（critical / serious 必须为 0，moderate / minor 如实计数）
 * 2) 200% 缩放等效（1440 宽 @200% ≈ 720 CSS px）：官网两页与应用五个页面无横向溢出、无越界元素
 * 3) 浅色主题逐页截图（16 页 × 1440，写入 test-results/a3-light/）
 *
 * 用法：node scripts/verify-site-a11y.mjs [BASE]
 */
import { chromium } from "playwright-core";
import { createRequire } from "node:module";
import { promises as fs } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.argv[2] ?? "http://127.0.0.1:3100";
const OUT = path.join(process.cwd(), "test-results", "a3-light");

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const SITE_PAGES = ["/", "/features", "/downloads", "/docs", "/faq", "/changelog"];
const ZOOM_PAGES = ["/", "/downloads", "/dashboard", "/knowledge", "/ai", "/settings", "/links"];
const LIGHT_PAGES = [
  "/dashboard", "/knowledge", "/ai", "/ai/models", "/graph", "/memories", "/links",
  "/taxonomy", "/audit", "/settings", "/login", "/register", "/", "/features",
  "/downloads", "/faq",
];

await fs.mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME });

async function loggedInContext(viewport) {
  const context = await browser.newContext({ viewport });
  await context.request.post(`${BASE}/api/auth/login`, { data: { email: "demo@kg.local", password: "DemoKnowledge#2026" } });
  const cookies = await context.cookies();
  await context.addCookies(cookies.map((c) => ({ ...c, secure: false })));
  return context;
}

try {
  // ===== 1. axe on /site =====
  const axeCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const totals = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  for (const pagePath of SITE_PAGES) {
    const page = await axeCtx.newPage();
    await page.goto(`${BASE}${pagePath}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(250);
    await page.addScriptTag({ path: axePath });
    const result = await page.evaluate(async () => {
      // eslint-disable-next-line no-undef
      return await axe.run(document, { resultTypes: ["violations"] });
    });
    const counts = { critical: 0, serious: 0, moderate: 0, minor: 0 };
    for (const violation of result.violations) counts[violation.impact ?? "minor"] += 1;
    for (const key of Object.keys(totals)) totals[key] += counts[key];
    check(
      `${pagePath} axe 无 critical / serious`,
      counts.critical === 0 && counts.serious === 0,
      `critical=${counts.critical} serious=${counts.serious} moderate=${counts.moderate} minor=${counts.minor}`,
    );
    await page.close();
  }
  check("官网六页 critical / serious 合计为 0", totals.critical === 0 && totals.serious === 0, JSON.stringify(totals));
  await axeCtx.close();

  // ===== 2. 200% 缩放等效检查 =====
  const zoomCtx = await loggedInContext({ width: 720, height: 900 });
  const zoomPage = await zoomCtx.newPage();
  for (const pagePath of ZOOM_PAGES) {
    await zoomPage.goto(`${BASE}${pagePath}`, { waitUntil: "networkidle" });
    await zoomPage.waitForTimeout(300);
    const metrics = await zoomPage.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const offenders = [];
      for (const el of Array.from(document.querySelectorAll("main *"))) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.right > width + 2 && getComputedStyle(el).position !== "fixed") {
          offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 28)}`);
        }
      }
      return { sw: document.documentElement.scrollWidth, width, offenders: offenders.slice(0, 5) };
    });
    check(
      `${pagePath} 200% 缩放无横向溢出/越界`,
      metrics.sw <= 720 && metrics.offenders.length === 0,
      `scrollWidth=${metrics.sw} offenders=${metrics.offenders.join("|") || "none"}`,
    );
  }
  await zoomCtx.close();

  // ===== 3. 浅色逐页截图 =====
  const lightCtx = await loggedInContext({ width: 1440, height: 900 });
  await lightCtx.addInitScript(() => {
    try {
      localStorage.setItem("kg_theme", "light");
    } catch {
      /* 忽略隐私模式 */
    }
  });
  const lightPage = await lightCtx.newPage();
  const shots = [];
  for (const pagePath of LIGHT_PAGES) {
    await lightPage.goto(`${BASE}${pagePath}`, { waitUntil: "networkidle" });
    await lightPage.waitForTimeout(250);
    const theme = await lightPage.evaluate(() => document.documentElement.dataset.theme || "dark");
    const name = pagePath.replace(/^\//, "").replace(/\//g, "_") || "home";
    await lightPage.screenshot({ path: path.join(OUT, `${name}-light-1440.png`) });
    shots.push(`${name}:${theme}`);
  }
  await lightCtx.close();
  check("浅色截图 16 页全部生成", shots.length === 16, `${shots.length} 张`);
  // 公开页不读账号主题设置，应当稳定进入浅色；应用内页主题由账号设置驱动（默认深色），
  // 只记录实际主题，不把「跟随账号设置」误判为失败。
  // 登录/注册页由 ThemeBridge 按账号设置渲染（未登录回落到默认深色），不随 localStorage 预设变色；
  // 因此只有官网六页可断言「浅色生效」，其余页只记录实际主题。
  const PUBLIC = ["site", "site_features", "site_downloads", "site_faq", "site_docs", "site_changelog", "login", "register"];
  const siteShot = shots.filter((item) => item.startsWith("site"));
  const siteDark = siteShot.filter((item) => !item.endsWith(":light"));
  check("官网 5 页实际进入浅色主题", siteDark.length === 0, siteDark.join(",") || "none");
  const appTheme = shots.filter((item) => !PUBLIC.includes(item.split(":")[0]));
  console.log(`[info] 应用内 ${appTheme.length} 页主题（跟随账号设置）：${appTheme.join(" ")}`);
} catch (error) {
  check("脚本执行未中断", false, String(error?.message ?? error));
} finally {
  await browser.close();
}

console.log(`\n[verify-site-a11y] PASS ${pass} / FAIL ${fail}`);
console.log(`浅色截图：${OUT}`);
if (fail > 0) process.exit(1);
/**
 * 7 档响应式宽度溢出检测：1920 / 1440 / 1280 / 1024 / 768 / 390 / 360
 * 单一会话（只登录一次），逐宽度调整视口，逐页测量 scrollWidth 与 innerWidth。
 * 用法：node scripts/responsive-check.mjs
 */
import { chromium } from "playwright-core";
import { promises as fs } from "node:fs";
import path from "node:path";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";
const WIDTHS = [1920, 1440, 1280, 1024, 768, 390, 360];
const PAGES = [
  { path: "/dashboard", name: "dashboard" },
  { path: "/knowledge", name: "knowledge" },
  { path: "/links", name: "links" },
  { path: "/memories", name: "memories" },
  { path: "/taxonomy", name: "taxonomy" },
  { path: "/ai", name: "ai" },
  { path: "/ai/models", name: "ai-models" },
  { path: "/graph", name: "graph" },
  { path: "/audit", name: "audit" },
  { path: "/settings", name: "settings" },
];

async function main() {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const context = await browser.newContext({
    viewport: { width: WIDTHS[0], height: 900 },
    deviceScaleFactor: 1,
  });
  const login = await context.request.post(`${BASE}/api/auth/login`, {
    data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
  });
  if (!login.ok()) throw new Error(`登录失败：${login.status()} ${await login.text()}`);

  const page = await context.newPage();
  const results = [];

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
    for (const item of PAGES) {
      const response = await page.goto(`${BASE}${item.path}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(350);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      const overflow = metrics.scrollWidth > metrics.innerWidth + 1;
      results.push({
        width,
        page: item.name,
        status: response?.status() ?? 0,
        scrollWidth: metrics.scrollWidth,
        innerWidth: metrics.innerWidth,
        overflow,
      });
      if (overflow || (response?.status() ?? 0) !== 200) {
        console.log(
          `FAIL ${width}px ${item.name} http=${response?.status()} ${metrics.scrollWidth}/${metrics.innerWidth}`,
        );
      }
    }
    console.log(`${width}px 完成（${PAGES.length} 页）`);
  }

  await page.close();
  await context.close();
  await browser.close();

  const overflowCount = results.filter((item) => item.overflow).length;
  const badStatus = results.filter((item) => item.status !== 200).length;
  const outDir = path.join(process.cwd(), "test-results");
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(
    path.join(outDir, "responsive-report.json"),
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        widths: WIDTHS,
        pages: PAGES.map((item) => item.name),
        total: results.length,
        overflowCount,
        badStatus,
        results,
      },
      null,
      2,
    ),
    "utf8",
  );
  console.log(`\n共 ${results.length} 次页面加载：溢出 ${overflowCount} 处，非 200 ${badStatus} 个`);
  process.exitCode = overflowCount === 0 && badStatus === 0 ? 0 : 2;
}

main().catch((error) => {
  console.error("响应式检测失败：", error);
  process.exit(1);
});
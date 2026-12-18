/**
 * 截图与响应式溢出检测（桌面 1440×900 / 手机 390×844）
 * 使用本机 Chrome + playwright-core，不下载额外浏览器。
 */
import { chromium } from "playwright-core";
import { promises as fs } from "node:fs";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE = "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const OUT = path.join(process.cwd(), "docs", "screenshots");

const desktopPages = [
  { path: "/dashboard", name: "desktop-dashboard" },
  { path: "/knowledge", name: "desktop-knowledge" },
  { path: "/links", name: "desktop-links" },
  { path: "/memories", name: "desktop-memories" },
  { path: "/taxonomy", name: "desktop-taxonomy" },
  { path: "/ai", name: "desktop-ai" },
  { path: "/ai/models", name: "desktop-ai-models" },
  { path: "/graph", name: "desktop-graph" },
  { path: "/audit", name: "desktop-audit" },
  { path: "/settings", name: "desktop-settings" },
];

const mobilePages = [
  { path: "/dashboard", name: "mobile-dashboard" },
  { path: "/knowledge", name: "mobile-knowledge" },
  { path: "/links", name: "mobile-links" },
  { path: "/memories", name: "mobile-memories" },
  { path: "/ai", name: "mobile-ai" },
  { path: "/ai/models", name: "mobile-ai-models" },
  { path: "/graph", name: "mobile-graph" },
  { path: "/settings", name: "mobile-settings" },
];

async function login(context) {
  const response = await context.request.post(`${BASE}/api/auth/login`, {
    data: { email: EMAIL, password: PASSWORD },
  });
  if (!response.ok()) {
    throw new Error(`登录失败：${response.status()} ${await response.text()}`);
  }
}

async function capture(context, items, label) {
  const page = await context.newPage();
  const records = [];
  for (const item of items) {
    const response = await page.goto(`${BASE}${item.path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      title: document.title,
    }));
    const file = path.join(OUT, `${item.name}.png`);
    await page.screenshot({ path: file, fullPage: false });
    records.push({
      name: item.name,
      status: response?.status() ?? 0,
      overflow: metrics.scrollWidth > metrics.innerWidth + 1,
      scrollWidth: metrics.scrollWidth,
      innerWidth: metrics.innerWidth,
      file,
    });
    console.log(
      `${metrics.scrollWidth > metrics.innerWidth + 1 ? "OVERFLOW" : "OK"}  ${item.name}  http=${response?.status()}  ${metrics.scrollWidth}/${metrics.innerWidth}`,
    );
  }
  await page.close();
  return records;
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });

  const desktopContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    locale: "zh-CN",
  });
  await login(desktopContext);
  const detailProbe = await desktopContext.request.get(`${BASE}/api/knowledge?pageSize=1`);
  const detailJson = await detailProbe.json();
  const firstId = detailJson?.data?.items?.[0]?.id;

  const desktopItems = [...desktopPages];
  if (firstId) {
    desktopItems.splice(2, 0, {
      path: `/knowledge/${firstId}`,
      name: "desktop-knowledge-detail",
    });
  }
  const desktopRecords = await capture(desktopContext, desktopItems, "desktop");
  await desktopContext.close();

  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
  });
  await login(mobileContext);
  const mobileRecords = await capture(mobileContext, mobilePages, "mobile");
  await mobileContext.close();

  await browser.close();

  const summary = {
    capturedAt: new Date().toISOString(),
    desktop: desktopRecords,
    mobile: mobileRecords,
    overflowCount: [...desktopRecords, ...mobileRecords].filter((item) => item.overflow).length,
  };
  await fs.writeFile(
    path.join(OUT, "capture-report.json"),
    JSON.stringify(summary, null, 2),
    "utf8",
  );
  console.log(`\n截图 ${desktopRecords.length + mobileRecords.length} 张，横向溢出 ${summary.overflowCount} 处`);
  process.exitCode = summary.overflowCount === 0 ? 0 : 2;
}

main().catch(async (error) => {
  console.error("截图失败：", error);
  process.exit(1);
});
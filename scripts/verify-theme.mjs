/**
 * 3.0 · 浅色主题验证（真实浏览器）
 * - 设置页切浅色 → <html data-theme="light">、body/panel/文字颜色生效
 * - 对比度（正文 vs 背景）达标
 * - 刷新后保持浅色（服务端主题 + localStorage 预挂载）
 * - 多页面浅色渲染、无横向溢出；桌面/手机截图
 * - 切回深色 → data-theme 恢复
 */
import { chromium } from "playwright-core";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE = "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const OUT = path.join(process.cwd(), "docs", "screenshots");

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

function rgb(value) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(value || "");
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
}
function luminance([r, g, b]) {
  const f = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a, b) {
  const la = luminance(rgb(a));
  const lb = luminance(rgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const login = await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: EMAIL, password: PASSWORD },
});
check("登录成功", login.ok(), `status=${login.status()}`);
const page = await context.newPage();

await page.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
await page.locator('button:has-text("浅色")').first().click();
await page.waitForTimeout(600);

const dataset = await page.evaluate(() => document.documentElement.dataset.theme);
check("切换后 html data-theme=light", dataset === "light", `theme=${dataset}`);

const colors = await page.evaluate(() => {
  const body = getComputedStyle(document.body).backgroundColor;
  const h1 = getComputedStyle(document.querySelector("h1")).color;
  const panel = getComputedStyle(document.querySelector(".panel")).backgroundColor;
  const muted = getComputedStyle(document.querySelector("p.text-\\[12\\.5px\\]") || document.querySelector("p")).color;
  return { body, h1, panel, muted };
});
check("body 背景为浅色", colors.body.includes("246") || colors.body.includes("255"), colors.body);
check("标题文字为深色", colors.h1.includes("15, 23, 42") || colors.h1.includes("17, 24, 39"), colors.h1);
check("panel 为白底", colors.panel.includes("255, 255, 255"), colors.panel);

const bodyContrast = contrast(colors.body, colors.h1);
check("标题对比度 ≥ 7", bodyContrast >= 7, `contrast=${bodyContrast.toFixed(2)}`);
const mutedContrast = contrast(colors.panel, colors.muted);
check("次级文字对比度 ≥ 4.5", mutedContrast >= 4.5, `contrast=${mutedContrast.toFixed(2)} color=${colors.muted}`);

// 刷新后保持浅色
await page.reload({ waitUntil: "networkidle" });
const afterReload = await page.evaluate(() => document.documentElement.dataset.theme);
check("刷新后仍为浅色", afterReload === "light", `theme=${afterReload}`);

// 多页面浅色渲染（全部 11 个需登录页，含知识详情）
const prisma = new PrismaClient();
const sample = await prisma.knowledge.findFirst({
  where: { user: { email: EMAIL }, deletedAt: null },
  select: { id: true },
  orderBy: { updatedAt: "desc" },
});
await prisma.$disconnect();
const detailRoute = `/knowledge/${sample?.id ?? "missing"}`;

for (const route of [
  "/dashboard",
  "/knowledge",
  detailRoute,
  "/ai",
  "/ai/models",
  "/graph",
  "/memories",
  "/links",
  "/taxonomy",
  "/audit",
  "/settings",
]) {
  await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
  const info = await page.evaluate(() => {
    const theme = document.documentElement.dataset.theme;
    const body = getComputedStyle(document.body).backgroundColor;
    const panel = document.querySelector(".panel");
    const panelBg = panel ? getComputedStyle(panel).backgroundColor : body;
    const title = document.querySelector("h1");
    const muted = document.querySelector('p[class*="var(--text-2)"]') || document.querySelector("p");
    const parse = (value) => {
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(value || "");
      return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
    };
    const lum = (rgb) => {
      const f = (v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
    };
    const ratio = (a, b) => {
      const la = lum(a);
      const lb = lum(b);
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    };
    const bg = parse(panelBg);
    const titleRgb = parse(title ? getComputedStyle(title).color : "");
    const mutedRgb = parse(muted ? getComputedStyle(muted).color : "");
    return {
      theme,
      panelBg,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      titleContrast: bg && titleRgb ? Number(ratio(bg, titleRgb).toFixed(2)) : 0,
      mutedContrast: bg && mutedRgb ? Number(ratio(bg, mutedRgb).toFixed(2)) : 0,
    };
  });
  check(
    `${route} 浅色渲染与对比度`,
    info.theme === "light" &&
      info.overflow <= 1 &&
      info.titleContrast >= 7 &&
      info.mutedContrast >= 4.5,
    `panel=${info.panelBg} overflow=${info.overflow} title=${info.titleContrast} muted=${info.mutedContrast}`,
  );
}

// 桌面 + 手机截图
await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
await page.screenshot({ path: path.join(OUT, "desktop-light-dashboard.png"), fullPage: false });
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/knowledge`, { waitUntil: "networkidle" });
const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check("手机浅色无横向溢出", mobileOverflow <= 1, `overflow=${mobileOverflow}`);
await page.screenshot({ path: path.join(OUT, "mobile-light-knowledge.png"), fullPage: false });

// 切回深色
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
await page.locator('button:has-text("深空蓝黑")').first().click();
await page.waitForTimeout(600);
const back = await page.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  body: getComputedStyle(document.body).backgroundColor,
}));
check("切回深色生效", back.theme === "dark" && back.body.includes("8, 11, 18"), `theme=${back.theme} body=${back.body}`);

await context.close();
await browser.close();
console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
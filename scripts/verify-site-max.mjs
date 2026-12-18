/**
 * 3.2.1 MAX 官网验收（真实浏览器，未登录状态）
 *
 * 覆盖指令第十七部分：官网路由、首页交互、RAG 演示、复制反馈、FAQ 折叠、
 * 移动端菜单、回到顶部、未配置态真实性、5 档视口无横向溢出、内部链接无死链、SEO 产物。
 *
 * 用法：node scripts/verify-site-max.mjs [BASE]   默认 http://127.0.0.1:3100
 */
import { chromium } from "playwright-core";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.argv[2] ?? "http://127.0.0.1:3100";

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const ROUTES = [
  "/",
  "/features",
  "/features/knowledge-base",
  "/features/ai-assistant",
  "/features/rag-search",
  "/features/knowledge-graph",
  "/features/ai-memory",
  "/features/notifications",
  "/features/security",
  "/downloads",
  "/docs",
  "/faq",
  "/changelog",
  "/about",
];
const OVERFLOW_ROUTES = ["/", "/features", "/features/rag-search", "/downloads", "/docs", "/faq", "/changelog", "/about"];
const VIEWPORTS = [
  { label: "1440", width: 1440, height: 900 },
  { label: "1024", width: 1024, height: 768 },
  { label: "768", width: 768, height: 900 },
  { label: "390", width: 390, height: 844 },
  { label: "360", width: 360, height: 780 },
];

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

try {
  /* ---------------------------------------------------------------- 路由与重定向 */
  for (const route of ROUTES) {
    const response = await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
    check(`${route} 返回 200`, response?.status() === 200, `${response?.status()}`);
  }
  for (const legacy of ["/site", "/site/features", "/site/docs"]) {
    const response = await page.goto(`${BASE}${legacy}`, { waitUntil: "domcontentloaded" });
    const status = response?.status() ?? 0;
    check(`${legacy} 兼容旧链接（307/308）`, status === 307 || status === 308 || status === 200, `${status}`);
  }
  for (const seo of ["/sitemap.xml", "/robots.txt"]) {
    const response = await page.goto(`${BASE}${seo}`);
    check(`${seo} 可访问`, response?.status() === 200, `${response?.status()}`);
  }
  const sitemap = await (await context.request.get(`${BASE}/sitemap.xml`)).text();
  check("sitemap 含功能详情页", sitemap.includes("/features/ai-assistant"), `${sitemap.slice(0, 80)}…`);
  const robots = await (await context.request.get(`${BASE}/robots.txt`)).text();
  check("robots 禁止抓取 /api/", robots.includes("Disallow: /api/"), robots.replace(/\n/g, " ").slice(0, 90));

  /* ---------------------------------------------------------------- 首页交互 */
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.locator('[data-hero-tab="knowledge"]').click();
  const heroSwitched = await page.locator('[data-hero-image="knowledge"]').count();
  check("首页 Hero 预览可切换（点击「知识库」）", heroSwitched === 1, `matched=${heroSwitched}`);

  await page.locator("[data-rag-play]").click();
  await page.waitForSelector('[data-rag-step="answer"][data-rag-state="active"]', { timeout: 12000 });
  check("RAG 演示按步骤走到「生成回答」", true, "answer=active");

  /* ---------------------------------------------------------------- 复制反馈（下载页） */
  await page.goto(`${BASE}/downloads`, { waitUntil: "networkidle" });
  const copyButton = page.locator("[data-copy-button]").first();
  const beforeText = (await copyButton.textContent())?.trim() ?? "";
  await copyButton.click();
  await page.waitForTimeout(400);
  const copyState = await copyButton.getAttribute("data-copy-state");
  const afterText = (await copyButton.textContent())?.trim() ?? "";
  check(
    "复制按钮有真实结果（ok 或 fail，文案跟随变化）",
    (copyState === "ok" || copyState === "fail") && afterText !== beforeText,
    `state=${copyState} ${beforeText}→${afterText}`,
  );

  const downloadsText = await page.locator("body").innerText();
  check("未配置在线体验时如实标注变量名", downloadsText.includes("尚未配置在线体验") && downloadsText.includes("NEXT_PUBLIC_WEB_APP_URL"));
  check("未配置发布包时提示「正式发布包尚未发布」", downloadsText.includes("正式发布包尚未发布"));
  check("网页版与源码被明确区分", downloadsText.includes("两者不是同一个下载"));

  /* ---------------------------------------------------------------- FAQ 折叠 */
  await page.goto(`${BASE}/faq`, { waitUntil: "networkidle" });
  const firstFaq = page.locator("details[data-faq]").first();
  await firstFaq.locator("summary").click();
  const open = await firstFaq.evaluate((node) => node.hasAttribute("open"));
  check("FAQ 默认折叠、点击展开", open === true);

  /* ---------------------------------------------------------------- 移动端菜单 */
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await mobilePage.locator("[data-site-menu-toggle]").click();
  const navVisible = await mobilePage.locator("#site-mobile-nav").isVisible();
  check("移动端菜单可展开", navVisible === true);
  await mobilePage.locator('#site-mobile-nav a[href="/features"]').click();
  await mobilePage.waitForURL("**/features");
  check("移动端菜单点击后真实跳转 /features", mobilePage.url().endsWith("/features"), mobilePage.url());
  await mobile.close();

  /* ---------------------------------------------------------------- 回到顶部 */
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(300);
  const topVisible = await page.locator("[data-site-backtop]").isVisible();
  check("滚动后出现「回到顶部」", topVisible === true);
  await page.locator("[data-site-backtop]").click();
  let scrollY = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 25; i += 1) {
    await page.waitForTimeout(120);
    scrollY = await page.evaluate(() => window.scrollY);
    if (scrollY < 80) break;
  }
  check("点击「回到顶部」真的回到顶部", scrollY < 80, `scrollY=${scrollY}`);

  /* ---------------------------------------------------------------- 5 档视口无横向溢出 */
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const route of OVERFLOW_ROUTES) {
      await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`${viewport.label} ${route} 无横向溢出`, overflow <= 0, `overflow=${overflow}`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  /* ---------------------------------------------------------------- 内部链接无死链 */
  const links = new Set();
  for (const route of ["/", "/features", "/downloads", "/docs"]) {
    await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
    const hrefs = await page.$$eval('a[href^="/"]', (nodes) => nodes.map((node) => node.getAttribute("href") ?? ""));
    hrefs.forEach((href) => links.add(href.split("#")[0]));
  }
  const broken = [];
  for (const href of links) {
    if (!href || href.startsWith("/api")) continue;
    const response = await context.request.get(`${BASE}${href}`, { maxRedirects: 0, failOnStatusCode: false });
    const state = response.status();
    if (state >= 400) broken.push(`${href}:${state}`);
  }
  check(`内部链接无 4xx/5xx（共 ${links.size} 条）`, broken.length === 0, broken.slice(0, 5).join(", "));
} catch (error) {
  check("脚本执行未中断", false, String(error?.message ?? error).slice(0, 200));
} finally {
  await browser.close();
}

console.log(`\n[verify-site-max] PASS ${pass} / FAIL ${fail}`);
if (fail > 0) process.exit(1);
/**
 * 3.2.1 · A2 官网与下载中心验证
 *
 * 断言（公开页面，无需登录）：
 *  1) 六个站点页面 200，标题与主导航存在
 *  2) 未配置态如实呈现：在线体验 / 下载 / 文档入口显示「未配置」与环境变量名，且不生成外链
 *  3) 站内导航全部指向存在的页面（链接 200）
 *  4) 真实截图可访问（/screens/*.png 200）
 *  5) 1440 与 390 视口无横向溢出
 *
 * 用法：node scripts/verify-site.mjs [BASE]
 */
import { chromium } from "playwright-core";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.argv[2] ?? "http://127.0.0.1:3100";
const PAGES = ["/", "/features", "/downloads", "/docs", "/faq", "/changelog"];
const SHOTS = ["dashboard", "knowledge", "graph", "memories", "settings"];

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  // 1. 页面 200 + 标题 + 主导航
  for (const path of PAGES) {
    const res = await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
    const title = await page.title();
    const navCount = await page.locator("header nav a").count();
    check(
      `${path} 返回 200 且有标题与导航`,
      res?.status() === 200 && title.includes("知识管家") && navCount >= 5,
      `status=${res?.status()} title=${title} nav=${navCount}`,
    );
  }

  // 2. 未配置态如实呈现
  await page.goto(`${BASE}/site`, { waitUntil: "domcontentloaded" });
  const homeText = await page.locator("main").innerText();
  const fakeLinks = await page.locator('a[href^="http"]').count();
  check("首页未配置态写明环境变量", homeText.includes("未配置") && homeText.includes("NEXT_PUBLIC_"), "需出现「未配置」与环境变量名");
  check("未配置时不生成外部链接", fakeLinks === 0, `external links=${fakeLinks}`);

  await page.goto(`${BASE}/site/downloads`, { waitUntil: "domcontentloaded" });
  const dlText = await page.locator("main").innerText();
  const dlExternal = await page.locator('a[href^="http"]').count();
  check("下载页未配置态说明变量名", dlText.includes("NEXT_PUBLIC_GITHUB_RELEASES_URL") && dlExternal === 0, `external=${dlExternal}`);

  await page.goto(`${BASE}/site/docs`, { waitUntil: "domcontentloaded" });
  const docsText = await page.locator("main").innerText();
  check("文档页未配置态说明变量名", docsText.includes("NEXT_PUBLIC_DOCS_URL"), "需出现 NEXT_PUBLIC_DOCS_URL");

  // 3. 站内链接可达
  await page.goto(`${BASE}/site`, { waitUntil: "domcontentloaded" });
  const hrefs = await page.$$eval("header nav a, footer nav a", (nodes) => nodes.map((n) => n.getAttribute("href")).filter(Boolean));
  const unique = [...new Set(hrefs)].filter((href) => href.startsWith("/"));
  const broken = [];
  for (const href of unique) {
    const res = await ctx.request.get(`${BASE}${href}`);
    if (res.status() !== 200) broken.push(`${href}(${res.status()})`);
  }
  check("站内导航无死链", broken.length === 0, `${unique.length} 个链接 · broken=${broken.join(",") || "none"}`);

  // 4. 真实截图可访问
  const missingShots = [];
  for (const name of SHOTS) {
    const res = await ctx.request.get(`${BASE}/screens/${name}.png`);
    if (res.status() !== 200) missingShots.push(`${name}(${res.status()})`);
  }
  check("官网截图全部可访问", missingShots.length === 0, missingShots.join(","));

  // 5. 响应式无横向溢出
  for (const width of [1440, 390]) {
    const view = await browser.newContext({ viewport: { width, height: 900 } });
    const p = await view.newPage();
    await p.goto(`${BASE}/site`, { waitUntil: "domcontentloaded" });
    const sw = await p.evaluate(() => document.documentElement.scrollWidth);
    check(`${width} 视口首页无横向溢出`, sw <= width, `scrollWidth=${sw}`);
    await view.close();
  }

  await ctx.close();
} catch (error) {
  check("脚本执行未中断", false, String(error?.message ?? error));
} finally {
  await browser.close();
}

console.log(`\n[verify-site] PASS ${pass} / FAIL ${fail}`);
if (fail > 0) process.exit(1);
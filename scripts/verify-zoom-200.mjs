/**
 * 3.0.2 P2-10 · 200% 缩放等效检查 + 底栏五入口回归
 * 1440 宽下 200% 缩放 ≈ 720 CSS px；检查主页面无横向溢出，底栏六个入口（5 tab + 更多）均在。
 */
import { chromium } from "playwright-core";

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
const context = await browser.newContext({ viewport: { width: 720, height: 900 } });
const login = await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
});
check("登录成功", login.status() === 200);
const cookies = await context.cookies();
await context.addCookies(cookies.map((c) => ({ ...c, secure: false })));

const page = await context.newPage();
for (const path of ["/dashboard", "/knowledge", "/ai", "/settings", "/links"]) {
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const metrics = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
    nav: document.querySelector('nav[aria-label="移动端底部导航"]')?.querySelectorAll("a,button").length ?? 0,
  }));
  check(`720px（200%）${path} 无横向溢出`, metrics.scroll <= metrics.inner + 1, `scroll=${metrics.scroll} inner=${metrics.inner}`);
  check(`${path} 底栏为 6 个入口`, metrics.nav === 6, `nav=${metrics.nav}`);
}

const labels = await page.evaluate(() =>
  [...(document.querySelector('nav[aria-label="移动端底部导航"]')?.querySelectorAll("a,button") ?? [])].map((n) =>
    (n.textContent ?? "").trim(),
  ),
);
check("底栏包含五个页面入口与更多", ["驾驶舱", "知识", "AI", "记忆", "链接", "更多"].every((label) => labels.includes(label)), labels.join("/"));

await page.goto(`${BASE}/links`, { waitUntil: "networkidle" });
const active = await page.evaluate(() => {
  const link = document.querySelector('nav[aria-label="移动端底部导航"] a[aria-current="page"]');
  return link?.textContent?.trim() ?? "";
});
check("链接页底栏高亮当前项", active === "链接", active);

await browser.close();
console.log(`\n[verify-zoom-200] PASS ${pass} / FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);
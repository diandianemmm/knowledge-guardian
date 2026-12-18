/**
 * 3.0 · 移动端底部导航验证
 * - <768px 显示底部 Tab（驾驶舱/知识/AI/记忆/更多），当前页高亮
 * - 点击 Tab 真实跳转；「更多」打开抽屉
 * - 768–1023px 隐藏底部栏、显示顶栏菜单按钮；≥1024px 两者都不显示
 */
import { chromium } from "playwright-core";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE = "http://127.0.0.1:3100";
const OUT = path.join(process.cwd(), "docs", "screenshots");

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
const login = await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
});
check("登录成功", login.ok(), `status=${login.status()}`);

const page = await context.newPage();
const tabbar = page.locator('nav[aria-label="移动端底部导航"]');

await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
check("390px 显示底部导航", await tabbar.isVisible());
const labels = (await tabbar.innerText().catch(() => "")) || "";
for (const label of ["驾驶舱", "知识", "AI", "记忆", "更多"]) {
  check(`包含「${label}」`, labels.includes(label));
}
const activeHome = await tabbar.locator('a[aria-current="page"]').innerText().catch(() => "");
check("当前页高亮驾驶舱", activeHome.includes("驾驶舱"), `active=${activeHome.trim()}`);

const barHeight = (await tabbar.boundingBox())?.height ?? 0;
check("底栏高度约 56px", barHeight >= 48 && barHeight <= 64, `height=${barHeight}`);

const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check("390px 无横向溢出", overflow <= 1, `overflow=${overflow}`);
await page.screenshot({ path: path.join(OUT, "mobile-tabbar.png"), fullPage: false });

// 点击真实跳转
await tabbar.locator('a:has-text("知识")').click();
await page.waitForURL(/\/knowledge/, { timeout: 8000 }).catch(() => {});
check("点击「知识」跳转知识库", page.url().includes("/knowledge"), page.url());
const activeKnowledge = await tabbar.locator('a[aria-current="page"]').innerText().catch(() => "");
check("知识 Tab 变为高亮", activeKnowledge.includes("知识"), `active=${activeKnowledge.trim()}`);

// 更多 → 抽屉
await tabbar.locator('button[aria-label="更多导航"]').click();
await page.waitForTimeout(300);
const drawer = page.locator('button[aria-label="关闭导航"]');
check("「更多」打开导航抽屉", await drawer.isVisible());
// 抽屉面板盖住屏幕中部，遮罩点击会落在面板上；改用抽屉自己的关闭按钮
await page.locator('div.fixed.inset-0.z-40 button[aria-label="关闭"]').first().click();
await page.waitForTimeout(400);
check("抽屉可关闭", !(await drawer.isVisible().catch(() => false)));

// 768–1023
await page.setViewportSize({ width: 900, height: 800 });
await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
check("900px 隐藏底部导航", !(await tabbar.isVisible()));
check("900px 显示顶栏菜单按钮", await page.locator('button[aria-label="打开导航"]').isVisible());

// ≥1024
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
check("1440px 隐藏底部导航", !(await tabbar.isVisible()));
check("1440px 顶栏菜单按钮也隐藏", !(await page.locator('button[aria-label="打开导航"]').isVisible()));

await context.close();
await browser.close();
console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
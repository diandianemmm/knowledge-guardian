/**
 * 桌宠形象切换验证（Playwright + 本机 Chrome）
 * 用法：node scripts/verify-pet-switch.mjs（需服务已启动）
 */
import { chromium } from "playwright-core";
import path from "node:path";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";
const OUT = path.join(process.cwd(), "docs", "screenshots");
let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const login = await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
});
check("登录成功", login.status() === 200, `status=${login.status()}`);

const page = await context.newPage();
const consoleErrors = [];
const notFound = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text().slice(0, 120));
});
page.on("response", (r) => {
  if (r.status() === 404) notFound.push(r.url());
});

await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
const pet = page.locator('img[alt^="AI 助手"]');
await pet.waitFor({ timeout: 5000 });
check("桌宠默认渲染", await pet.isVisible());
check("默认形象图片加载成功", (await pet.evaluate((el) => el.naturalWidth)) > 0, await pet.getAttribute("src"));

// 打开切换菜单
await page.locator('[data-pet-action="open-menu"]').click();
await page.waitForSelector("[data-pet-menu]");
const styleCount = await page.locator("[data-pet-style]").count();
check("菜单列出 5 个形象", styleCount === 5, `count=${styleCount}`);
const thumbsOk = await page.evaluate(() =>
  Array.from(document.querySelectorAll("[data-pet-menu] img")).every((img) => img.naturalWidth > 0),
);
check("形象缩略图全部加载", thumbsOk);

// 切换到「扇月」
await page.locator('[data-pet-style="fan"]').click();
const srcAfter = await pet.getAttribute("src");
check("切换形象生效", Boolean(srcAfter?.includes("/pets/fan.png")), `src=${srcAfter}`);
const saved = await page.evaluate(() => localStorage.getItem("kg_pet_style"));
check("选择已本地持久化", saved === "fan", `kg_pet_style=${saved}`);

// 刷新后保持
await page.reload({ waitUntil: "networkidle" });
check("刷新后保持所选形象", (await pet.getAttribute("src"))?.includes("/pets/fan.png"));

// 尺寸切换
await page.locator('[data-pet-action="open-menu"]').click();
await page.waitForSelector("[data-pet-menu]");
await page.locator('[data-pet-size="lg"]').click();
const height = await pet.evaluate((el) => el.getBoundingClientRect().height);
check("尺寸切换生效（大 = 288px）", Math.round(height) === 288, `height=${Math.round(height)}`);

// 右键菜单
await pet.click({ button: "right", force: true });
const menuByRightClick = await page.locator("[data-pet-menu]").isVisible();
check("右键可打开菜单", menuByRightClick);
await page.keyboard.press("Escape");
check("Esc 关闭菜单", (await page.locator("[data-pet-menu]").count()) === 0);

// 截图（菜单打开态）
await page.locator('[data-pet-action="open-menu"]').click();
await page.waitForSelector("[data-pet-menu]");
await page.screenshot({ path: path.join(OUT, "desktop-pet-switch.png"), fullPage: false });

// 390 宽度：桌宠不撑出横向滚动
await page.setViewportSize({ width: 390, height: 844 });
await page.reload({ waitUntil: "networkidle" });
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check("390 宽度无横向溢出", overflow <= 0, `overflow=${overflow}`);
await page.screenshot({ path: path.join(OUT, "mobile-pet.png"), fullPage: false });

check("无 404 资源", notFound.length === 0, notFound.slice(0, 2).join(" | "));
check("无控制台报错", consoleErrors.length === 0, consoleErrors.slice(0, 2).join(" | "));

await browser.close();
console.log(`\n=== ${pass}/${pass + fail} 通过，${fail} 失败 ===`);
process.exit(fail === 0 ? 0 : 1);

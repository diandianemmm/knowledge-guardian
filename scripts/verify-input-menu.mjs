/**
 * 输入框右键菜单验证（Playwright + 本机 Chrome）
 * 用法：先启动服务（3100），再 node scripts/verify-input-menu.mjs
 */
import { chromium } from "playwright-core";
import path from "node:path";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";
const OUT = path.join(process.cwd(), "docs", "screenshots");
const MENU = "[data-input-context-menu]";

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  permissions: ["clipboard-read", "clipboard-write"],
});
const login = await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
});
check("登录成功", login.status() === 200, `status=${login.status()}`);

const page = await context.newPage();
const consoleErrors = [];
const notFound = [];
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 120));
});
page.on("response", (response) => {
  if (response.status() === 404) notFound.push(response.url());
});
await page.goto(`${BASE}/knowledge`, { waitUntil: "networkidle" });

const search = page.locator('input[aria-label="搜索知识"]');
await search.fill("深度工作");

// 1) 无选区右键：只显示 粘贴/全选/清空
await search.click({ button: "right" });
await page.waitForSelector(MENU, { timeout: 3000 }).catch(() => undefined);
check("右键弹出应用内菜单", await page.locator(MENU).isVisible(), "输入框上右键");
const itemsNoSelection = await page.locator(`${MENU} [data-menu-item]`).count();
check("无选区时 3 项（粘贴/全选/清空）", itemsNoSelection === 3, `items=${itemsNoSelection}`);

// 2) 全选 → 有选区后应出现剪切/复制，共 5 项
await page.locator(`${MENU} [data-menu-item="selectAll"]`).click();
const selectedAll = await search.evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length);
check("全选生效", selectedAll);
await search.click({ button: "right" });
await page.waitForSelector(MENU, { timeout: 3000 }).catch(() => undefined);
const itemsWithSelection = await page.locator(`${MENU} [data-menu-item]`).count();
check("有选区时 5 项（含剪切/复制）", itemsWithSelection === 5, `items=${itemsWithSelection}`);

// 3) 复制 → 剪贴板内容与选区一致
await search.click({ button: "right" });
await page.locator(`${MENU} [data-menu-item="copy"]`).click();
const clipboard = await page.evaluate(() => navigator.clipboard.readText());
check("复制写入剪贴板", clipboard === "深度工作", `clipboard=${clipboard}`);

// 4) 粘贴：光标置于末尾后粘贴，值应为“深度工作深度工作”
await search.evaluate((el) => {
  el.focus();
  el.setSelectionRange(el.value.length, el.value.length);
});
await search.click({ button: "right" });
await page.locator(`${MENU} [data-menu-item="paste"]`).click();
const pasted = await search.inputValue();
check("粘贴插入到光标位置", pasted === "深度工作深度工作", `value=${pasted}`);

// 5) React 受控状态同步：清空后值应为空，且重新输入正常
await search.click({ button: "right" });
await page.locator(`${MENU} [data-menu-item="clear"]`).click();
check("清空生效", (await search.inputValue()) === "", `value=${await search.inputValue()}`);
await search.fill("知识");
check("清空后仍可正常输入（受控状态未断）", (await search.inputValue()) === "知识");

// 6) Esc 关闭 / 点击外部关闭
await search.click({ button: "right" });
await page.keyboard.press("Escape");
check("Esc 关闭菜单", (await page.locator(MENU).count()) === 0);
await search.click({ button: "right" });
await page.mouse.click(900, 600);
check("点击外部关闭菜单", (await page.locator(MENU).count()) === 0);

// 7) 复选框等非文本控件不劫持右键
const checkbox = page.locator('input[type="checkbox"]').first();
await checkbox.click({ button: "right" });
check("复选框不弹应用内菜单", (await page.locator(MENU).count()) === 0);

// 8) 截图：桌面菜单
await search.click({ button: "right" });
await page.screenshot({ path: path.join(OUT, "desktop-input-menu.png"), fullPage: false });
check("桌面截图已生成", true, "docs/screenshots/desktop-input-menu.png");

// 9) 手机宽度：菜单不超出视口
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/knowledge`, { waitUntil: "networkidle" });
await page.evaluate(() => window.scrollTo(0, 0));
const mobileSearch = page.locator('input[aria-label="搜索知识"]');
await mobileSearch.fill("移动端");
// 窄屏下元素可能被 sticky 顶栏遮挡，这里派发真实 contextmenu 事件验证菜单定位
await mobileSearch.evaluate((el) => {
  const rect = el.getBoundingClientRect();
  el.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: Math.round(rect.left + 40),
      clientY: Math.round(rect.top + 12),
    }),
  );
});
await page.waitForSelector(MENU, { timeout: 3000 }).catch(() => undefined);
const box = await page.locator(MENU).boundingBox();
const inViewport = Boolean(box) && box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844;
check("390 宽度下菜单在视口内", inViewport, box ? `x=${Math.round(box.x)} w=${Math.round(box.width)}` : "no menu");
await page.screenshot({ path: path.join(OUT, "mobile-input-menu.png"), fullPage: false });

// 10) textarea 支持（知识编辑器正文）
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(`${BASE}/knowledge?new=1`, { waitUntil: "networkidle" });
await page.evaluate(() => window.scrollTo(0, 0));
const textarea = page.locator("textarea").first();
if (await textarea.count()) {
  await textarea.fill("这是一段用于验证右键菜单的正文");
  await textarea.click({ button: "right" });
  const visible = await page.locator(MENU).isVisible();
  await page.locator(`${MENU} [data-menu-item="selectAll"]`).click();
  const textareaSelected = await textarea.evaluate(
    (el) => el.selectionStart === 0 && el.selectionEnd === el.value.length,
  );
  check("textarea 右键菜单可用", visible && textareaSelected, `visible=${visible} selected=${textareaSelected}`);
} else {
  check("textarea 右键菜单可用", false, "未找到 textarea");
}

check("无 404 资源", notFound.length === 0, notFound.slice(0, 2).join(" | "));
check("无控制台报错", consoleErrors.length === 0, consoleErrors.join(" | ").slice(0, 160));

await browser.close();
console.log(`\n=== ${pass}/${pass + fail} 通过，${fail} 失败 ===`);
process.exit(fail === 0 ? 0 : 1);

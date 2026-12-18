/**
 * 3.2.1 · Bunny 文字泡与调度验证（真实浏览器，无需 mock）
 *
 * 断言：
 *  1) 首次进入会话在 2.5s 内出现问候气泡，且为「不播报」语义（data-pet-bubble=quiet，aria-live=off）
 *  2) 点击角色 → 立即出现用户触发气泡（data-pet-bubble=announce，aria-live=polite）
 *  3) 连续两次点击（>300ms）拿到不同文案（10 分钟去重生效）
 *  4) 暂停后点击不再产生气泡
 *  5) prefers-reduced-motion: reduce 下不出现自主问候气泡
 *  6) 气泡文案来自库：≤ 20 字，不含开发者术语（API/token/索引/HTTP）
 *
 * 用法：node scripts/verify-bunny-bubbles.mjs [BASE]
 */
import { chromium } from "playwright-core";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.argv[2] ?? "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });

async function boot(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  await context.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
  const cookies = await context.cookies();
  await context.addCookies(cookies.map((item) => ({ ...item, secure: false })));
  // 记录出现过的气泡：问候可能在 networkidle 之前出现并自动隐藏，
  // 只在断言时刻读 DOM 会漏掉，改为进入页面后持续采样（100ms）。
  await context.addInitScript(() => {
    window.__kgBubbles = [];
    setInterval(() => {
      const node = document.querySelector("[data-pet-bubble]");
      if (!node) return;
      const text = node.textContent?.replace("关闭气泡", "").trim() ?? "";
      if (!text) return;
      const item = { text, mode: node.getAttribute("data-pet-bubble"), live: node.getAttribute("aria-live") };
      const last = window.__kgBubbles[window.__kgBubbles.length - 1];
      if (!last || last.text !== item.text) window.__kgBubbles.push(item);
    }, 100);
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
  return { context, page };
}

const bubbleInfo = async (page) =>
  page.evaluate(() => {
    const node = document.querySelector("[data-pet-bubble]");
    if (!node) return null;
    return {
      text: node.textContent?.replace("关闭气泡", "").trim() ?? "",
      mode: node.getAttribute("data-pet-bubble"),
      live: node.getAttribute("aria-live"),
    };
  });

try {
  // 1 + 2 + 3：问候、点击、去重
  const { context, page } = await boot();
  await page.waitForTimeout(3000);
  const seen = await page.evaluate(() => window.__kgBubbles ?? []);
  const greet = seen.find((item) => item.mode === "quiet" && item.text);
  check(
    "进入会话出现问候气泡（不播报）",
    Boolean(greet?.text) && greet?.mode === "quiet" && greet?.live === "off",
    JSON.stringify(seen.slice(0, 3)),
  );

  const petBox = await page.locator("[data-pet-frames]").boundingBox();
  await page.locator("[data-pet-frames]").click({ force: true, position: { x: 20, y: 20 } });
  await page.waitForTimeout(250);
  const clickBubble = await bubbleInfo(page);
  check(
    "点击角色出现用户触发气泡（播报）",
    Boolean(clickBubble?.text) && clickBubble.mode === "announce" && clickBubble.live === "polite",
    JSON.stringify(clickBubble),
  );
  check("点击气泡来自文案库（≤20 字、无开发者术语）", Boolean(clickBubble?.text) && clickBubble.text.length <= 20 && !/API|token|索引|HTTP/i.test(clickBubble.text), clickBubble?.text);

  // 等当前气泡消退后再点一次，拿第二句比较去重
  await page.waitForTimeout(4800);
  await page.locator("[data-pet-frames]").click({ force: true, position: { x: 20, y: 20 } });
  await page.waitForTimeout(250);
  const second = await bubbleInfo(page);
  check("连续两次触发文案不同（10 分钟去重）", Boolean(second?.text) && second.text !== clickBubble?.text, `${clickBubble?.text} → ${second?.text}`);

  // 4：暂停后不再出气泡
  if (petBox) {
    await page.locator('[data-pet-action="open-menu"]').first().click({ force: true });
    await page.waitForTimeout(200);
    await page.locator('[data-pet-action="toggle-pause"]').click({ force: true });
    await page.waitForTimeout(5200);
    await page.locator("[data-pet-frames]").click({ force: true, position: { x: 20, y: 20 } });
    await page.waitForTimeout(600);
    const pausedBubble = await bubbleInfo(page);
    check("暂停后点击不产生气泡", pausedBubble === null, JSON.stringify(pausedBubble));
  }
  await context.close();

  // 5：reduced-motion 下无自主问候
  const reduced = await boot({ reducedMotion: "reduce" });
  await reduced.context.addInitScript(() => {
    try {
      sessionStorage.removeItem("kg_bunny_greet");
    } catch {
      /* ignore */
    }
  });
  await reduced.page.reload({ waitUntil: "networkidle" });
  await reduced.page.waitForTimeout(2500);
  const reducedBubble = await bubbleInfo(reduced.page);
  check("reduced-motion 下无自主问候气泡", reducedBubble === null, JSON.stringify(reducedBubble));
  await reduced.context.close();
} catch (error) {
  check("脚本执行未中断", false, String(error?.message ?? error));
} finally {
  await browser.close();
}

console.log(`\n[verify-bunny-bubbles] PASS ${pass} / FAIL ${fail}`);
if (fail > 0) process.exit(1);
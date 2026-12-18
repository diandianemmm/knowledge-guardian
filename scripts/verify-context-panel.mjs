/**
 * 3.0 · 右侧上下文面板验证（真实浏览器）
 * - 知识详情页：面板可见、真实数据（属性/标签/关联/时间）、可收起并可持久化
 * - 驾驶舱：待确认记忆 / 检索索引 / 最近活动 真实数据
 * - 1280 以下断点隐藏
 */
import { chromium } from "playwright-core";
import path from "node:path";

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

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const login = await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: EMAIL, password: PASSWORD },
});
check("登录成功", login.ok(), `status=${login.status()}`);

// 生产启动时 Cookie 带 Secure，Chrome 对 127.0.0.1 会放行，但 Playwright 的 APIRequestContext 不放行；
// 这里仅在本测试的上下文中把 secure 降为 false，便于用 API 造数与清理。
const cookies = await context.cookies();
await context.addCookies(cookies.map((item) => ({ ...item, secure: false })));

// 演示数据可能为空：测试自建一条，结束后清理
const loginState = await context.request.storageState();
const csrf = loginState.cookies.find((item) => item.name === "kg_csrf")?.value ?? "";
const created = await context.request.post(`${BASE}/api/knowledge`, {
  headers: { "X-CSRF-Token": csrf, Origin: BASE },
  data: {
    title: `上下文面板验证 ${Date.now()}`,
content: "面板测试正文：用于验证右侧上下文面板的真实数据与排版。",
    type: "note",
  },
});
const knowledgeId = (await created.json())?.data?.id ?? "";
check("创建知识用于详情页", Boolean(knowledgeId), `status=${created.status()} knowledgeId=${knowledgeId}`);

async function cleanup() {
  if (knowledgeId) {
    await context.request.delete(`${BASE}/api/knowledge/${knowledgeId}`, {
      headers: { "X-CSRF-Token": csrf, Origin: BASE },
    });
  }
}

const page = await context.newPage();
const panel = page.locator('aside[aria-label="上下文面板"]');

await page.goto(`${BASE}/knowledge/${knowledgeId}`, { waitUntil: "networkidle" });
check("知识详情页显示上下文面板", await panel.isVisible());
await panel.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
const width = (await panel.boundingBox().catch(() => null))?.width ?? 0;
check("面板宽度约 300px", width >= 280 && width <= 340, `width=${width}`);
const panelText = (await panel.innerText().catch(() => "")) || "";
check("面板含属性区", panelText.includes("属性"), panelText.slice(0, 60));
check("面板含标签区", panelText.includes("标签"));
check("面板含关联知识区", panelText.includes("关联知识"));
check("面板含更新时间", panelText.includes("更新"));

// 收起 + 持久化
await panel.locator('button[aria-label="收起上下文面板"]').click();
await page.waitForTimeout(300);
const collapsedWidth = (await panel.boundingBox())?.width ?? 0;
check("收起后面板变窄", collapsedWidth > 0 && collapsedWidth < 80, `width=${collapsedWidth}`);
await page.reload({ waitUntil: "networkidle" });
const afterReloadWidth = (await panel.boundingBox())?.width ?? 0;
check("刷新后保持收起状态", afterReloadWidth > 0 && afterReloadWidth < 80, `width=${afterReloadWidth}`);
await panel.locator('button[aria-label="展开上下文面板"]').click();
await page.waitForTimeout(300);
const expandedWidth = (await panel.boundingBox())?.width ?? 0;
check("可重新展开", expandedWidth >= 280, `width=${expandedWidth}`);

await page.screenshot({ path: path.join(OUT, "desktop-context-panel.png"), fullPage: false });

// 驾驶舱面板
await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
const dashText = (await panel.innerText().catch(() => "")) || "";
check("驾驶舱显示上下文面板", await panel.isVisible());
check("面板含待确认记忆", dashText.includes("待确认记忆"));
check("面板含检索索引", dashText.includes("检索索引"));
check("面板含最近活动", dashText.includes("最近活动"));
check("面板含快捷入口", dashText.includes("快捷入口"));
const numbers = dashText.match(/知识分块\s*\n?\s*(\d+)/);
check("索引分块为真实数字", Boolean(numbers), numbers ? `chunks=${numbers[1]}` : "未解析到数字");

// 1024 断点隐藏
await page.setViewportSize({ width: 1024, height: 800 });
await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
const hidden = await panel.isVisible();
check("1024 宽隐藏面板", hidden === false);

await cleanup();
await context.close();
await browser.close();
console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
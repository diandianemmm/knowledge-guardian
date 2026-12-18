import { chromium } from "playwright-core";
const BASE = "http://127.0.0.1:3100";
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
await c.request.post(`${BASE}/api/auth/login`, { data: { email: "demo@kg.local", password: "DemoKnowledge#2026" } });
const cookies = await c.cookies();
await c.addCookies(cookies.map((x) => ({ ...x, secure: false })));
const p = await c.newPage();
p.on("console", (m) => { if (m.type() === "error") console.log("console:", m.text().slice(0, 300)); });
p.on("pageerror", (e) => console.log("pageerror:", String(e).slice(0, 300)));
p.on("response", async (r) => { if (r.url().includes("/api/ai/chat/stream")) console.log("stream response:", r.status(), r.headers()["content-type"]); });
p.on("requestfailed", (r) => { if (r.url().includes("/api/ai")) console.log("requestfailed:", r.failure()?.errorText); });
await p.goto(`${BASE}/ai`, { waitUntil: "networkidle" });
await p.waitForTimeout(1200);
const cookiesInPage = await p.evaluate(() => document.cookie);
console.log("page cookies:", cookiesInPage.replace(/=([^;]{6})[^;]*/g, "=$1…"));
await p.locator('[data-testid="ai-input"]').fill("检索验证相关的知识有哪些？");
await p.locator('[data-testid="ai-input"]').press("Control+Enter");
for (const wait of [1500, 3000, 6000, 12000]) {
  await p.waitForTimeout(wait === 1500 ? 1500 : 3000);
  const last = p.locator('[data-testid="ai-message-assistant"]').last();
  const count = await p.locator('[data-testid="ai-message-assistant"]').count();
  const text = count ? (await last.innerText().catch(() => "")).replace(/\n/g, " | ").slice(0, 160) : "none";
  const badge = (await p.locator('[data-testid="ai-nonstream-badge"]').count()) > 0;
  console.log(`t~${wait * 2}ms assistant=${count} badge=${badge} text=${text}`);
}
await b.close();

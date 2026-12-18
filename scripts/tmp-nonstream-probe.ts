import http from "node:http";
import { chromium } from "playwright-core";
const BASE = "http://127.0.0.1:3101";
const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    console.log("MOCK", req.url, "stream=", body.includes('"stream":true'));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "## 非流式\n这是完整 JSON 响应 [1]。" } }], usage: { prompt_tokens: 5, completion_tokens: 5 } }));
  });
});
await new Promise<void>((r) => mock.listen(4595, "127.0.0.1", () => r()));
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
await c.request.post(`${BASE}/api/auth/login`, { data: { email: "demo@kg.local", password: "DemoKnowledge#2026" } });
const cookies = await c.cookies();
await c.addCookies(cookies.map((x) => ({ ...x, secure: false })));
const st = await c.request.storageState();
const csrf = st.cookies.find((x) => x.name === "kg_csrf")?.value ?? "";
const H = { "Content-Type": "application/json", "X-CSRF-Token": csrf, Origin: BASE };
const created = await (await c.request.post(`${BASE}/api/models`, { headers: H, data: { name: "Mock JSON Probe", service: "Mock", baseUrl: "http://127.0.0.1:4595/v1", modelId: "m", purpose: "通用问答", apiKey: "sk-123456789", isDefault: true } })).json();
const id = created?.data?.id ?? "";
await c.request.patch(`${BASE}/api/settings`, { headers: H, data: { defaultModelId: id } });
const p = await c.newPage();
p.on("response", (r) => { if (r.url().includes("/api/ai/chat/stream")) console.log("res:", r.status(), r.headers()["content-type"]); });
await p.goto(`${BASE}/ai`, { waitUntil: "networkidle" });
await p.waitForTimeout(1500);
console.log("select:", await p.locator('select[aria-label="选择模型"]').inputValue(), "expected:", id);
await p.locator('[data-testid="ai-input"]').fill("非流式验证");
await p.locator('[data-testid="ai-input"]').press("Control+Enter");
await p.waitForTimeout(5000);
console.log("assistant:", (await p.locator('[data-testid="ai-message-assistant"]').last().innerText()).replace(/\n/g, " | ").slice(0, 200));
console.log("badge:", await p.locator('[data-testid="ai-nonstream-badge"]').count());
// 引用卡 → 角标联动
const cites = await p.locator('.md-cite').count();
if (cites) {
  await p.locator('.md-cite').first().click();
  await p.waitForTimeout(300);
  console.log("citeActiveAfterInline:", await p.locator('.md-cite.is-active').count());
  await p.locator('[data-testid="ai-pane-sources"] [data-testid="ai-source-card"] button').first().click();
  await p.waitForTimeout(300);
  console.log("citeActiveAfterCard:", await p.locator('.md-cite.is-active').count(), "cardActive:", await p.locator('[data-testid="ai-source-card"].border-\[var\(--accent\)\]').count());
}
await c.request.delete(`${BASE}/api/models/${id}`, { headers: H });
await c.request.patch(`${BASE}/api/settings`, { headers: H, data: { defaultModelId: "" } });
mock.close();
await b.close();

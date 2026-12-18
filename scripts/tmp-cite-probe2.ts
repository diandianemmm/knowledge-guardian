import http from "node:http";
import { chromium } from "playwright-core";
const BASE = "http://127.0.0.1:3101";
const mock = http.createServer((req, res) => {
  req.on("data", () => {});
  req.on("end", () => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "结论 [1]" } }] })}\n\n`);
    res.write("data: [DONE]\n\n");
    res.end();
  });
});
await new Promise<void>((r) => mock.listen(4593, "127.0.0.1", () => r()));
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
await c.request.post(`${BASE}/api/auth/login`, { data: { email: "demo@kg.local", password: "DemoKnowledge#2026" } });
const cookies = await c.cookies();
await c.addCookies(cookies.map((x) => ({ ...x, secure: false })));
const st = await c.request.storageState();
const csrf = st.cookies.find((x) => x.name === "kg_csrf")?.value ?? "";
const H = { "Content-Type": "application/json", "X-CSRF-Token": csrf, Origin: BASE };
const created = await (await c.request.post(`${BASE}/api/models`, { headers: H, data: { name: "Mock Cite Probe2", service: "Mock", baseUrl: "http://127.0.0.1:4593/v1", modelId: "m", purpose: "通用问答", apiKey: "sk-123456789", isDefault: true } })).json();
const id = created?.data?.id ?? "";
await c.request.patch(`${BASE}/api/settings`, { headers: H, data: { defaultModelId: id } });
const p = await c.newPage();
await p.goto(`${BASE}/ai`, { waitUntil: "networkidle" });
await p.waitForTimeout(1500);
await p.locator('[data-testid="ai-input"]').fill("检索验证相关的知识有哪些？");
await p.locator('[data-testid="ai-input"]').press("Control+Enter");
await p.waitForTimeout(3500);

const dump = async (label: string) => {
  const info = await p.evaluate(() => {
    const scopes = Array.from(document.querySelectorAll("[data-md-message]")).map((el) => ({
      id: el.getAttribute("data-md-message")?.slice(-6), activeIndex: el.getAttribute("data-active-index"),
      cites: el.querySelectorAll(".md-cite").length,
      active: el.querySelectorAll(".md-cite.is-active").length,
    }));
    return { scopes, allActive: document.querySelectorAll(".md-cite.is-active").length };
  });
  console.log(label, JSON.stringify(info));
};
await p.evaluate(() => {
  (window as any).__clicks = [];
  document.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const btn = t.closest("button");
    (window as any).__clicks.push({ tag: t.tagName, testid: t.getAttribute("data-testid"), btnText: btn?.textContent?.slice(0, 20) ?? "" });
  }, true);
});
await p.locator('[data-testid="ai-message-assistant"]').last().locator(".md-cite").first().click();
await p.waitForTimeout(300);
await dump("afterInline");
const cited = await p.locator('[data-testid="ai-message-assistant"]').last().locator(".md-cite").first().getAttribute("data-cite");
await p.locator(`[data-testid="ai-pane-sources"] [data-testid="ai-source-card"][data-index="${cited}"] button`).first().click();
await p.waitForTimeout(600);
await dump("afterCard");
console.log("lastCite:", await p.evaluate(() => document.body.dataset.lastCite));
console.log("clicks:", JSON.stringify(await p.evaluate(() => (window as any).__clicks)));
await c.request.delete(`${BASE}/api/models/${id}`, { headers: H });
await c.request.patch(`${BASE}/api/settings`, { headers: H, data: { defaultModelId: "" } });
mock.close();
await b.close();

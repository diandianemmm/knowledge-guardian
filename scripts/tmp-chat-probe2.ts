import http from "node:http";
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";
const BASE = "http://127.0.0.1:3101";
const prisma = new PrismaClient();
const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "## 结论\n你好 [1]" } }] })}\n\n`);
    res.write("data: [DONE]\n\n");
    res.end();
  });
});
await new Promise<void>((r) => mock.listen(4596, "127.0.0.1", () => r()));

const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
const login = await c.request.post(`${BASE}/api/auth/login`, { data: { email: "demo@kg.local", password: "DemoKnowledge#2026" } });
const cookies = await c.cookies();
await c.addCookies(cookies.map((x) => ({ ...x, secure: false })));
const state = await c.request.storageState();
const csrf = state.cookies.find((x) => x.name === "kg_csrf")?.value ?? "";
const H = { "Content-Type": "application/json", "X-CSRF-Token": csrf, Origin: BASE };
const created = await (await c.request.post(`${BASE}/api/models`, { headers: H, data: { name: "Probe UI", service: "Mock", baseUrl: "http://127.0.0.1:4596/v1", modelId: "m", purpose: "通用问答", apiKey: "sk-123456789", isDefault: true } })).json();
const modelId = created?.data?.id ?? "";
await c.request.patch(`${BASE}/api/settings`, { headers: H, data: { defaultModelId: modelId } });

const p = await c.newPage();
p.on("console", (m) => { if (m.type() === "error") console.log("console:", m.text().slice(0, 200)); });
p.on("request", (r) => { if (r.url().includes("/api/ai/chat/stream")) console.log("req body:", (r.postData() || "").slice(0, 200)); });
p.on("response", (r) => { if (r.url().includes("/api/ai/chat/stream")) console.log("res:", r.status()); });
await p.goto(`${BASE}/ai`, { waitUntil: "networkidle" });
await p.waitForTimeout(1500);
console.log("select value:", await p.locator('select[aria-label="选择模型"]').inputValue(), "expected:", modelId);

// 1) 浏览器内直接读流，验证前端解析环境
const raw = await p.evaluate(async (base) => {
  const token = document.cookie.match(/kg_csrf=([^;]+)/)?.[1] ?? "";
  const res = await fetch(`${base}/api/ai/chat/stream`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": token }, body: JSON.stringify({ question: "直接读流" }) });
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let chunks = 0;
  const events: string[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks += 1;
    buf += dec.decode(value, { stream: true });
    events.push(...(buf.match(/event: (\w+)/g) ?? []));
  }
  return { chunks, events: events.slice(0, 6), tail: buf.slice(0, 120) };
}, BASE);
console.log("browser raw stream:", JSON.stringify(raw));

// 2) UI 发送
await p.locator('[data-testid="ai-input"]').fill("界面发送");
await p.locator('[data-testid="ai-input"]').press("Control+Enter");
await p.waitForTimeout(3000);
const last = await p.locator('[data-testid="ai-message-assistant"]').last().innerText().catch(() => "none");
console.log("ui assistant:", last.replace(/\n/g, " | ").slice(0, 200));

await c.request.delete(`${BASE}/api/models/${modelId}`, { headers: H });
const u = await prisma.user.findUnique({ where: { email: "demo@kg.local" } });
await prisma.userSetting.updateMany({ where: { userId: u!.id }, data: { defaultModelId: "" } });
await prisma.aIModel.updateMany({ where: { userId: u!.id, name: { contains: "DeepSeek" } }, data: { isDefault: true } });
mock.close();
await prisma.$disconnect();
await b.close();

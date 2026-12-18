import http from "node:http";
import { PrismaClient } from "@prisma/client";

const BASE = "http://127.0.0.1:3101";
const prisma = new PrismaClient();

// 1) 清理上次失败留下的 Mock 模型，并恢复真实默认模型
const demo = await prisma.user.findUnique({ where: { email: "demo@kg.local" } });
if (demo) {
  const mockCount = await prisma.aIModel.count({ where: { userId: demo.id, name: { startsWith: "Mock " } } });
  await prisma.aIModel.deleteMany({ where: { userId: demo.id, name: { startsWith: "Mock " } } });
  const real = await prisma.aIModel.findFirst({ where: { userId: demo.id, name: { contains: "DeepSeek" } } });
  if (real) await prisma.aIModel.update({ where: { id: real.id }, data: { isDefault: true } });
  console.log("cleanup mock models:", mockCount, "restore default:", real?.name ?? "none");
}

// 2) 本地模拟 SSE 模型
const answer = "## 结论\n根据片段 [1]。\n\n- A\n- B\n\n| x | y |\n| --- | --- |\n| 1 | 2 |\n\n```ts\nconst a = 1;\n```";
let chunks = 0;
const mock = http.createServer((req, res) => {
  req.on("data", () => {});
  req.on("end", () => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const pieces = answer.match(/[\s\S]{1,16}/g) ?? [answer];
    let i = 0;
    const timer = setInterval(() => {
      if (i < pieces.length) {
        chunks += 1;
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: pieces[i] } }] })}\n\n`);
        i += 1;
        return;
      }
      res.write("data: [DONE]\n\n");
      res.end();
      clearInterval(timer);
    }, 40);
    req.on("close", () => clearInterval(timer));
  });
});
await new Promise<void>((resolve) => mock.listen(4598, "127.0.0.1", () => resolve()));

// 3) 登录 + 建模型 + 直接请求流式接口
const login = await fetch(`${BASE}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: "demo@kg.local", password: "DemoKnowledge#2026" }),
});
const setCookie = login.headers.getSetCookie?.() ?? [];
const cookie = setCookie.map((c) => c.split(";")[0]).join("; ");
const csrf = /kg_csrf=([^;]+)/.exec(cookie)?.[1] ?? "";
console.log("login", login.status, "cookie?", Boolean(cookie), "csrf?", Boolean(csrf));

const created = await fetch(`${BASE}/api/models`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Cookie: cookie, "X-CSRF-Token": csrf, Origin: BASE },
  body: JSON.stringify({ name: "Mock Probe", service: "Mock", baseUrl: "http://127.0.0.1:4598/v1", modelId: "m1", purpose: "通用问答", apiKey: "sk-123456789", isDefault: false }),
});
const createdJson = await created.json();
console.log("create model", created.status, JSON.stringify(createdJson).slice(0, 160));
const modelId = createdJson?.data?.id ?? "";

const started = Date.now();
const response = await fetch(`${BASE}/api/ai/chat/stream`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Cookie: cookie, "X-CSRF-Token": csrf, Origin: BASE },
  body: JSON.stringify({ question: "检索验证相关的知识有哪些？", modelId }),
});
console.log("stream", response.status, response.headers.get("content-type"));
const reader = response.body!.getReader();
const decoder = new TextDecoder();
let buffer = "";
const events: Record<string, number> = {};
let sample = "";
while (true) {
  const { value, done } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  const parts = buffer.split("\n\n");
  buffer = parts.pop() ?? "";
  for (const part of parts) {
    const event = /event: (\w+)/.exec(part)?.[1] ?? "?";
    events[event] = (events[event] ?? 0) + 1;
    if (event === "delta") sample += (JSON.parse(part.split("data: ")[1] ?? "{}").text ?? "");
  }
}
console.log("events", JSON.stringify(events), "elapsed", Date.now() - started, "mockChunks", chunks);
console.log("answer sample:", sample.replace(/\n/g, " | ").slice(0, 160));

// 4) 清理
if (modelId) {
  await fetch(`${BASE}/api/models/${modelId}`, { method: "DELETE", headers: { Cookie: cookie, "X-CSRF-Token": csrf, Origin: BASE } });
}
const real = demo ? await prisma.aIModel.findFirst({ where: { userId: demo.id, name: { contains: "DeepSeek" } } }) : null;
if (real) await prisma.aIModel.update({ where: { id: real.id }, data: { isDefault: true } });
mock.close();
await prisma.$disconnect();

import http from "node:http";
const BASE = "http://127.0.0.1:3101";
const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    const stream = body.includes('"stream":true');
    if (stream) {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "你好" } }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "，世界" } }] })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    } else {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: "连通测试通过" } }], usage: {} }));
    }
  });
});
await new Promise<void>((r) => mock.listen(4597, "127.0.0.1", () => r()));
const login = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "demo@kg.local", password: "DemoKnowledge#2026" }) });
const cookie = (login.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
const csrf = /kg_csrf=([^;]+)/.exec(cookie)?.[1] ?? "";
const H = { "Content-Type": "application/json", Cookie: cookie, "X-CSRF-Token": csrf, Origin: BASE };
const created = await (await fetch(`${BASE}/api/models`, { method: "POST", headers: H, body: JSON.stringify({ name: "Mock Probe2", service: "Mock", baseUrl: "http://127.0.0.1:4597/v1", modelId: "m1", purpose: "通用问答", apiKey: "sk-123456789", isDefault: false }) })).json();
const modelId = created?.data?.id ?? "";
console.log("model:", modelId);
const test = await fetch(`${BASE}/api/models/${modelId}/test`, { method: "POST", headers: H });
console.log("test:", test.status, (await test.text()).slice(0, 200));
const t0 = Date.now();
const res = await fetch(`${BASE}/api/ai/chat/stream`, { method: "POST", headers: H, body: JSON.stringify({ question: "连通性测试", modelId }) });
const reader = res.body!.getReader();
const dec = new TextDecoder();
let buf = "";
const seen: string[] = [];
while (true) {
  const { value, done } = await reader.read();
  if (done) break;
  buf += dec.decode(value, { stream: true });
  const parts = buf.split("\n\n");
  buf = parts.pop() ?? "";
  for (const p of parts) {
    const ev = /event: (\w+)/.exec(p)?.[1] ?? "?";
    seen.push(ev + (ev === "delta" || ev === "error" ? `(${(JSON.parse(p.split("data: ")[1] ?? "{}").text ?? JSON.parse(p.split("data: ")[1] ?? "{}").message ?? "").slice(0, 40)})` : ""));
  }
}
console.log("stream", res.status, Date.now() - t0, "ms", seen.join(" , "));
await fetch(`${BASE}/api/models/${modelId}`, { method: "DELETE", headers: H });
mock.close();

import { chromium } from "playwright-core";
const BASE = "http://127.0.0.1:3100";
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
await c.request.post(`${BASE}/api/auth/login`, { data: { email: "demo@kg.local", password: "DemoKnowledge#2026" } });
const cookies = await c.cookies();
await c.addCookies(cookies.map((x) => ({ ...x, secure: false })));
const p = await c.newPage();
p.on("console", (m) => { if (m.type() === "error") console.log("console:", m.text().slice(0, 400)); });
p.on("pageerror", (e) => console.log("pageerror:", String(e).slice(0, 400)));
const res = await p.goto(`${BASE}/ai`, { waitUntil: "domcontentloaded" });
console.log("status", res?.status());
await p.waitForTimeout(4000);
const info = await p.evaluate(() => ({
  panes: document.querySelectorAll('[data-testid="ai-three-pane"]').length,
  bodyLen: document.body.innerText.length,
  head: document.body.innerText.slice(0, 120),
  nextError: Boolean(document.querySelector("nextjs-portal")),
}));
console.log(JSON.stringify(info));
await b.close();

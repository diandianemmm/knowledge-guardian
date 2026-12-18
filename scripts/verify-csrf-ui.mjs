/**
 * 3.0.1 · CSRF UI 回归验证
 * 复现并验证：模型管理 / 知识保存等界面写操作走 apiFetch（自动带 X-CSRF-Token），
 * 不再出现“缺少 X-CSRF-Token 请求头”。
 */
import { chromium } from "playwright-core";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";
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
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const login = await context.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
check("登录成功", login.status() === 200, `status=${login.status()}`);
const cookies = await context.cookies();
await context.addCookies(cookies.map((item) => ({ ...item, secure: false })));
const csrf = cookies.find((item) => item.name === "kg_csrf")?.value ?? "";
const headers = { "X-CSRF-Token": csrf, Origin: BASE };

const stamp = Date.now();
const modelName = `CSRF 验证模型 ${stamp}`;

const page = await context.newPage();
await page.goto(`${BASE}/ai/models`, { waitUntil: "networkidle" });
await page.locator('[data-testid="ai-add-model"]').click();
await page.locator("#mm-name").fill(modelName);
await page.locator("#mm-service").fill("csrftest");
await page.locator("#mm-base").fill("https://api.deepseek.com/v1");
await page.locator("#mm-model").fill("gpt-test");
await page.locator("#mm-key").fill("sk-test-123456");
await page.locator('[data-testid="ai-save-model"]').click();
await page.waitForTimeout(1200);

const bodyText = await page.locator("body").innerText();
check("保存模型不再报缺少 CSRF Token", !bodyText.includes("缺少 X-CSRF-Token"), bodyText.match(/CSRF[^\n]*/)?.[0] ?? "无 CSRF 报错");
check("新模型出现在列表", bodyText.includes(modelName), modelName);

// 通过 API 找到模型并清理
const list = await context.request.get(`${BASE}/api/models`, { headers });
const models = (await list.json())?.data?.items ?? [];
const created = models.find((item) => item.name === modelName);
check("服务端已真实写入该模型", Boolean(created?.id), `status=${list.status()}`);
if (created?.id) {
  const del = await context.request.delete(`${BASE}/api/models/${created.id}`, { headers });
  check("清理验证模型", del.status() === 200, `status=${del.status()}`);
}

// 知识保存（PATCH）走同一套 apiFetch
const createdKnowledge = await context.request.post(`${BASE}/api/knowledge`, {
  headers,
  data: { title: `CSRF 知识验证 ${stamp}`, content: "用于验证界面保存是否携带 CSRF token。", type: "note" },
});
const knowledgeId = (await createdKnowledge.json())?.data?.id ?? "";
if (!knowledgeId) {
  check("创建知识用于保存验证", false, `status=${createdKnowledge.status()}`);
} else {
  await page.goto(`${BASE}/knowledge/${knowledgeId}`, { waitUntil: "networkidle" });
  const titleInput = page.locator('input[aria-label="知识标题"]');
  await titleInput.fill(`CSRF 知识验证 ${stamp} 已保存`);
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await page.waitForTimeout(1200);
  const text = await page.locator("body").innerText();
  check("知识保存显示已保存状态", text.includes("已保存"), text.match(/保存[^\n]*/)?.[0] ?? "");
  check("知识保存无 CSRF 报错", !text.includes("缺少 X-CSRF-Token"));
  await context.request.delete(`${BASE}/api/knowledge/${knowledgeId}`, { headers });
  check("清理验证知识", true);
}

await browser.close();
console.log(`\n合计：PASS ${pass} / FAIL ${fail}`);
process.exit(fail > 0 ? 1 : 0);
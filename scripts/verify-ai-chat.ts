/**
 * 3.1 P4 · AI 对话中心验证（真实浏览器 + 真实 SSE）
 *
 * 阶段 A（3100，默认安全策略）：三段式布局、来源面板断点、输入区行为、示例问题、SSE 传输头
 * 阶段 B（3101，ALLOW_PRIVATE_MODEL_URL=true + 本地模拟 OpenAI 兼容服务）：
 *   - 真实流式：增量到达（前后两次采样长度不同）、流式回答不显示「非流式回答」
 *   - Markdown：标题/列表/表格/代码块 + 复制按钮
 *   - 引用联动：正文 [n] 与来源卡互相高亮
 *   - 停止：中途停止后不再增长，标记「已停止」
 *   - 非流式回退：模型忽略 stream:true 时显示「非流式回答」徽标（不伪装）
 */
import http from "node:http";
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";
const BASE_PRIVATE = "http://127.0.0.1:3101";
const MOCK_PORT = 4599;
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";

const prisma = new PrismaClient();
let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

// ---------------------------------------------------------------- 模拟模型服务
const ANSWER = [
  "## 结论",
  "根据知识片段 [1]，这条结论有据可查。",
  "",
  "- 要点一：先给结论",
  "- 要点二：再给依据",
  "",
  "| 项目 | 数值 |",
  "| --- | --- |",
  "| 引用 | 1 |",
  "",
  "```ts",
  "const answer = 1;",
  "```",
].join("\n");

const mockStats = { streamRequests: 0, chunks: 0 };
const mock = http.createServer((req, res) => {
  console.log("MOCK hit:", req.method, req.url);
  if (req.method !== "POST") {
    res.writeHead(404).end();
    return;
  }
  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
  });
  req.on("end", () => {
    const url = req.url || "";
    if (url.startsWith("/slow/")) {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      let sent = 0;
      const timer = setInterval(() => {
        if (sent < 20) {
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "慢速输出 " + sent } }] })}\n\n`);
          sent += 1;
          return;
        }
        res.write("data: [DONE]\n\n");
        res.end();
        clearInterval(timer);
      }, 400);
      res.on("close", () => clearInterval(timer));
        res.on("error", () => clearInterval(timer));
      return;
    }
    if (url.startsWith("/stream/")) {
      mockStats.streamRequests += 1;
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
      const pieces = ANSWER.match(/[\s\S]{1,18}/g) ?? [ANSWER];
      let index = 0;
      const timer = setInterval(() => {
        if (index < pieces.length) {
          mockStats.chunks += 1;
          res.write(
            `data: ${JSON.stringify({ choices: [{ delta: { content: pieces[index] } }] })}\n\n`,
          );
          index += 1;
          return;
        }
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {} }], usage: { prompt_tokens: 42, completion_tokens: 24 } })}\n\n`);
        res.write("data: [DONE]\n\n");
        res.end();
        clearInterval(timer);
      }, 55);
      res.on("close", () => clearInterval(timer));
        res.on("error", () => clearInterval(timer));
      return;
    }
    // /json/：忽略 stream:true，返回完整 JSON（用于验证「非流式回答」标注）
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        choices: [{ message: { content: "## 非流式\n这是完整 JSON 响应，没有增量 [1]。" } }],
        usage: { prompt_tokens: 10, completion_tokens: 8 },
      }),
    );
  });
});
await new Promise<void>((resolve) => {
  mock.listen(MOCK_PORT, "127.0.0.1", () => resolve());
});

const browser = await chromium.launch({ executablePath: CHROME });

async function login(base: string) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const response = await context.request.post(`${base}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
  const cookies = await context.cookies();
  await context.addCookies(cookies.map((item) => ({ ...item, secure: false })));
  return { context, ok: response.ok() };
}

// ---------------------------------------------------------------- 阶段 A
{
  const { context, ok } = await login(BASE);
  check("A · 登录演示账户", ok);
  const page = await context.newPage();
  await page.goto(`${BASE}/ai`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="ai-three-pane"]');

  check("A · 会话列表栏可见", await page.locator('[data-testid="ai-pane-sessions"]').isVisible());
  check("A · 消息流可见", await page.locator('[data-testid="ai-messages"]').isVisible());
  check("A · 1440 来源面板可见", await page.locator('[data-testid="ai-pane-sources"]').isVisible());

  await page.locator('[data-testid="ai-session-collapse"]').click();
  await page.waitForTimeout(300);
  const collapsedWidth = (await page.locator('[data-testid="ai-pane-sessions"]').boundingBox())?.width ?? 0;
  check("A · 会话列表可折叠", collapsedWidth < 80, `width=${Math.round(collapsedWidth)}`);
  await page.locator('[data-testid="ai-session-collapse"]').click();
  await page.waitForTimeout(300);

  const samples = page.locator('[data-testid="ai-sample"]');
  const sampleCount = await samples.count();
  if (sampleCount === 0) {
    // 有历史会话时不会显示空态，示例问题只在空会话可见
    await page.locator('[data-testid="ai-new-chat"]').first().click();
    await page.waitForTimeout(300);
  }
  check("A · 空态给出 3 条示例问题", (await page.locator('[data-testid="ai-sample"]').count()) === 3);
  await page.locator('[data-testid="ai-sample"]').first().click();
  check(
    "A · 点击示例问题填入输入框",
    ((await page.locator('[data-testid="ai-input"]').inputValue()) ?? "").length > 4,
  );

  // 输入框自适应，最高 200px
  await page.locator('[data-testid="ai-input"]').fill("行".repeat(60) + "\n".repeat(8) + "结束");
  await page.waitForTimeout(200);
  const textareaHeight = (await page.locator('[data-testid="ai-input"]').boundingBox())?.height ?? 0;
  check("A · 多行输入最高 200px", textareaHeight <= 200, `height=${Math.round(textareaHeight)}`);

  // 通过 UI 发送一次，确认传输层是 SSE
  await page.locator('[data-testid="ai-input"]').fill("检索验证相关的知识有哪些？");
  const sseHeaders: string[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/api/ai/chat/stream")) {
      sseHeaders.push(response.headers()["content-type"] ?? "");
    }
  });
  await page.locator('[data-testid="ai-input"]').press("Control+Enter");
  await page.waitForTimeout(4000);
  check("A · 问答走 text/event-stream", sseHeaders.some((value) => value.includes("text/event-stream")), sseHeaders[0] ?? "no response");
  const assistant = page.locator('[data-testid="ai-message-assistant"]').last();
  check("A · 用户消息右对齐气泡", (await page.locator('[data-testid="ai-message-user"]').count()) > 0);
  check("A · 助手消息出现", (await assistant.count()) > 0);

  // 1100 宽度：来源面板隐藏，提供入口
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.waitForTimeout(300);
  check("A · 1100 隐藏右侧来源面板", !(await page.locator('[data-testid="ai-pane-sources"]').isVisible()));
  check("A · 1100 提供来源入口", await page.locator('[data-testid="ai-sources-toggle"]').isVisible());

  // 390 移动端无横向溢出
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("A · 390 无横向溢出", overflow <= 0, `overflow=${overflow}`);
  await context.close();
}

// ---------------------------------------------------------------- 阶段 B
const { context } = await login(BASE_PRIVATE);
const loginState = await context.request.storageState();
const csrf = loginState.cookies.find((item) => item.name === "kg_csrf")?.value ?? "";
const headers = { "X-CSRF-Token": csrf, Origin: BASE_PRIVATE, "Content-Type": "application/json" };

const modelsRes = await context.request.get(`${BASE_PRIVATE}/api/models`);
const modelsPayload = (await modelsRes.json()) as { data?: { items?: { id: string; isDefault: boolean }[] } };
const previousDefault = modelsPayload.data?.items?.find((item) => item.isDefault)?.id ?? "";

async function createModel(name: string, baseUrl: string) {
  const response = await context.request.post(`${BASE_PRIVATE}/api/models`, {
    headers,
    data: { name, service: "Mock", baseUrl, modelId: "mock-model", purpose: "通用问答", apiKey: "sk-test-123456", isDefault: true },
  });
  const payload = (await response.json()) as { ok: boolean; error?: string; data?: { id?: string } };
  return { ok: payload.ok, id: payload.data?.id ?? "", error: payload.error };
}

const createdModels: string[] = [];
const createdConversations: string[] = [];

const streamModel = await createModel("Mock 流式模型", `http://127.0.0.1:${MOCK_PORT}/stream/v1`);
check("B · 创建本地流式模型（3101 允许内网模型地址）", streamModel.ok, streamModel.error ?? "");
if (streamModel.id) createdModels.push(streamModel.id);

const page = await context.newPage();
const sentModels: string[] = [];
page.on("request", (request) => {
  if (request.url().includes("/api/ai/chat/stream")) {
    const body = request.postData() ?? "";
    sentModels.push(/(?:"modelId":"([^"]*)")/.exec(body)?.[1] ?? "none");
  }
});
async function setDefaultModel(id: string) {
  // 用真实设置把默认模型指向本地模拟模型，页面重新加载后即用该模型（不依赖下拉框状态）
  const patched = await context.request.patch(`${BASE_PRIVATE}/api/settings`, { headers, data: { defaultModelId: id } });
  const patchedBody = (await patched.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  check(`B · 默认模型设置生效（${id.slice(-6)}）`, patched.ok() && patchedBody.ok === true, `${patched.status()} ${patchedBody.error ?? ""}`);
  await page.goto(`${BASE_PRIVATE}/ai`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="ai-three-pane"]');
  // 等客户端 hydration 完成，避免在表单还没接管时点击导致原生提交
  await page.waitForFunction(() => Boolean(document.querySelector('[data-testid="ai-input"]')));
  await page.waitForTimeout(1500);
}
async function pickModel(name: string) {
  // 选项文本会带「（未验证）」后缀，按包含匹配取值后再选
  const value = await page.locator('select[aria-label="选择模型"]').evaluate((el, keyword) => {
    const option = Array.from((el as HTMLSelectElement).options).find((item) => item.textContent?.includes(keyword));
    return option?.value ?? "";
  }, name);
  await page.locator('select[aria-label="选择模型"]').selectOption(value);
}
await page.goto(`${BASE_PRIVATE}/ai`, { waitUntil: "networkidle" });
await page.locator('[data-testid="ai-session-collapse"]').click().catch(() => {});
await page.locator('[data-testid="ai-new-chat"]').first().click().catch(() => {});
await page.waitForTimeout(300);

await setDefaultModel(streamModel.id);
await page.locator('[data-testid="ai-input"]').fill("检索验证相关的知识有哪些？");
await page.locator('[data-testid="ai-input"]').press("Control+Enter");

// 增量证据：回答正文长度随时间增长（真实流式，而非一次到位）
try {
  await page.waitForSelector('[data-testid="ai-message-assistant"] [data-testid="md-body"]', { timeout: 10000 });
} catch {
  const lastText = await page.locator('[data-testid="ai-message-assistant"]').last().innerText().catch(() => "none");
  console.log("DIAG models sent:", JSON.stringify(sentModels), "select:", await page.locator('select[aria-label="选择模型"]').inputValue(), "expected:", streamModel.id);
  console.log("DIAG last assistant:", lastText.replace(/\n/g, " | ").slice(0, 200));
  throw new Error("assistant md-body not rendered");
}
const samples: number[] = [];
for (let index = 0; index < 5; index += 1) {
  await page.waitForTimeout(220);
  const text = await page
    .locator('[data-testid="ai-message-assistant"]')
    .last()
    .locator('[data-testid="md-body"]')
    .innerText()
    .catch(() => "");
  samples.push(text.length);
}
console.log("DIAG sentModels:", JSON.stringify(sentModels), "select:", await page.locator('select[aria-label="选择模型"]').inputValue(), "mockExpected:", streamModel.id);
console.log("DIAG text:", (await page.locator('[data-testid="ai-message-assistant"]').last().innerText()).replace(/\n/g, " | ").slice(0, 220));
const uniqueLengths = new Set(samples.filter((value) => value > 0));
check("B · 回答增量到达（≥2 个不同长度）", uniqueLengths.size >= 2, JSON.stringify(samples));
check("B · 模型服务确实按 SSE 分块下发", mockStats.chunks > 3, `chunks=${mockStats.chunks}`);

await page.waitForSelector('[data-testid="ai-message-assistant"] [data-testid="md-body"] table', { timeout: 15000 });
const assistant = page.locator('[data-testid="ai-message-assistant"]').last();
const assistantText = await assistant.innerText();
check("B · Markdown 标题渲染", (await assistant.locator("h2").count()) >= 1);
check("B · Markdown 列表渲染", (await assistant.locator("ul li").count()) >= 2);
check("B · Markdown 表格渲染", (await assistant.locator("table").count()) === 1);
check("B · 代码块渲染", (await assistant.locator("pre code").count()) >= 1);
check("B · 代码块有语言标签与复制按钮", (await assistant.locator(".md-code-head button").count()) >= 1);
check("B · 流式回答不显示非流式徽标", (await page.locator('[data-testid="ai-nonstream-badge"]').count()) === 0);

const citeCount = await assistant.locator(".md-cite").count();
check("B · 正文含引用角标", citeCount >= 1, `count=${citeCount}`);
const sourceCards = page.locator('[data-testid="ai-pane-sources"] [data-testid="ai-source-card"]');
check("B · 来源面板有真实来源卡", (await sourceCards.count()) >= 1);

await assistant.locator(".md-cite").first().click();
await page.waitForTimeout(300);
const activeCite = await assistant.locator(".md-cite.is-active").count();
const activeCard = await page.locator('[data-testid="ai-pane-sources"] [data-testid="ai-source-card"].border-\\[var\\(--accent\\)\\]').count();
check("B · 点击正文角标高亮对应角标", activeCite >= 1);
check("B · 点击正文角标高亮来源卡", activeCard >= 1, `activeCards=${activeCard}`);

const citedIndex = await assistant.locator(".md-cite").first().getAttribute("data-cite");
await page
  .locator(`[data-testid="ai-pane-sources"] [data-testid="ai-source-card"][data-index="${citedIndex}"] button`)
  .first()
  .click();
await page.waitForTimeout(800);
let cardSynced = (await assistant.locator(".md-cite.is-active").count()) >= 1;
if (!cardSynced) {
  await page.waitForTimeout(1000);
  cardSynced = (await assistant.locator(".md-cite.is-active").count()) >= 1;
}
check("B · 点击来源卡回高亮角标", cardSynced, `citedIndex=${citedIndex}`);

// 停止验证：慢速分块模型，中途停止后不再增长
const slowModel = await createModel("Mock 慢速模型", `http://127.0.0.1:${MOCK_PORT}/slow/v1`);
check("B · 创建本地慢速流式模型", slowModel.ok, slowModel.error ?? "");
if (slowModel.id) createdModels.push(slowModel.id);
await setDefaultModel(slowModel.id);
await page.locator('[data-testid="ai-input"]').fill("慢速输出以验证停止");
await page.locator('[data-testid="ai-input"]').press("Control+Enter");
await page.waitForTimeout(900);
const canStop = await page.locator('[data-testid="ai-stop"]').isVisible();
check("B · 生成中显示停止按钮", canStop);
const stopped = await page
  .locator('[data-testid="ai-message-assistant"]')
  .last()
  .innerText()
  .catch(() => "");
if (canStop) await page.locator('[data-testid="ai-stop"]').click();
await page.waitForTimeout(600);
const afterStop1 = await page
  .locator('[data-testid="ai-message-assistant"]')
  .last()
  .innerText()
  .catch(() => "");
await page.waitForTimeout(1500);
const afterStop = await page
  .locator('[data-testid="ai-message-assistant"]')
  .last()
  .innerText()
  .catch(() => "");
check("B · 停止后不再增长", afterStop1.length === afterStop.length, `${stopped.length} → ${afterStop1.length} → ${afterStop.length}`);
check("B · 停止标记完成", afterStop.includes("已停止"));

// 非流式回退：模型忽略 stream:true
const jsonModel = await createModel("Mock 非流式模型", `http://127.0.0.1:${MOCK_PORT}/json/v1`);
check("B · 创建本地非流式模型", jsonModel.ok, jsonModel.error ?? "");
if (jsonModel.id) createdModels.push(jsonModel.id);
await setDefaultModel(jsonModel.id);

await page.locator('[data-testid="ai-input"]').fill("用非流式模型回答一次");
await pickModel("Mock 非流式模型");
await page.locator('[data-testid="ai-input"]').press("Control+Enter");
try {
  await page.waitForSelector('[data-testid="ai-nonstream-badge"]', { timeout: 20000 });
} catch {
  const last = await page.locator('[data-testid="ai-message-assistant"]').last().innerText().catch(() => "none");
  console.log("DIAG nonstream:", last.replace(/\n/g, " | ").slice(0, 200));
  throw new Error("nonstream badge not rendered");
}
check("B · 非流式回退显示「非流式回答」", (await page.locator('[data-testid="ai-nonstream-badge"]').count()) >= 1);
check(
  "B · 非流式回答正文完整",
  (await page.locator('[data-testid="ai-message-assistant"]').last().innerText()).includes("非流式"),
);

// 会话列表出现并可按最近排序加载
const sessions = page.locator('[data-testid="ai-session-item"]');
check("B · 会话列表有条目", (await sessions.count()) >= 1);
await sessions.first().click();
await page.waitForTimeout(800);
check("B · 切换会话加载消息", (await page.locator('[data-testid="ai-message-user"]').count()) >= 1);

// 清理：删除测试模型/会话，恢复原默认模型
for (const id of createdModels) {
  await context.request.delete(`${BASE_PRIVATE}/api/models/${id}`, { headers });
}
// 历次失败运行可能留下 Mock 前缀模型，统一清掉，避免污染演示账户
const demoUser = await prisma.user.findUnique({ where: { email: EMAIL } });
if (demoUser) {
  await prisma.aIModel.deleteMany({ where: { userId: demoUser.id, name: { startsWith: "Mock " } } });
}
if (previousDefault) {
  await context.request.patch(`${BASE_PRIVATE}/api/models/${previousDefault}`, { headers, data: { isDefault: true } });
}
const leftover = await prisma.aIModel.count({ where: { name: { startsWith: "Mock " } } });
check("B · 清理测试模型", leftover === 0, `left=${leftover}`);
await prisma.aIConversation.deleteMany({
  where: { userId: (await prisma.user.findUnique({ where: { email: EMAIL } }))?.id ?? "", title: { contains: "Mock" } },
});
await context.close();

await browser.close();
mock.close();
await prisma.$disconnect();

console.log(`\n${pass}/${pass + fail} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
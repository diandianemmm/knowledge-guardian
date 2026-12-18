/**
 * P10.4 · AI 能力深化（enrich：大纲 / 翻译 / 标签建议）验收
 *
 * 覆盖：
 * 1) 三类新动作成功路径（AI 大纲 / 翻译 / 标签建议）
 * 2) 候选区先展示、确认前知识正文/摘要/标签不变（diff 断言）
 * 3) 确认后写回：大纲插入正文顶部并生成版本；翻译替换正文；标签逐条勾选后添加
 * 4) 失败路径（上游 500）与超时路径（45s 504）显示真实错误且不写回
 * 5) 非流式标注：候选区明确说明「一次性生成（非流式）」
 * 6) 审计记录写入 ai.outline / ai.translate / ai.suggest-tags
 *
 * 前置：服务以 ALLOW_PRIVATE_MODEL_URL=true + ALLOW_RATE_LIMIT_BYPASS=true 启动（默认 3101）；
 * 本地 mock 起在 4598，跑完清理测试数据。
 */
import http from "node:http";
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://127.0.0.1:3101";
const MOCK_PORT = 4598;
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const STAMP = Date.now();

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const OUTLINE = "- 背景与目标\n  - 检索增强\n    - 向量索引\n- 结论";
const TRANSLATION = "## Overview\n\nThis note explains retrieval augmented generation.\n\n- Vector index\n- Prompt safety";
const TAGS = ["知识管理", "检索增强", "向量索引"];

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        resolve({});
      }
    });
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const mock = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${MOCK_PORT}`);
  const send = (code, payload) => {
    try {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    } catch {
      /* 客户端已断开（超时用例），忽略 */
    }
  };

  if (req.method === "GET" && url.pathname.endsWith("/models")) {
    return send(200, { object: "list", data: [{ id: "mock-enrich" }] });
  }
  if (req.method === "POST" && url.pathname.endsWith("/chat/completions")) {
    const body = await readBody(req);
    const model = String(body.model ?? "");
    const system = String(body.messages?.[0]?.content ?? "");
    if (model.includes("slow")) {
      await sleep(50000);
      return send(200, {
        id: "mock-slow-1",
        object: "chat.completion",
        model,
        choices: [{ index: 0, message: { role: "assistant", content: OUTLINE }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      });
    }
    if (model.includes("fail")) {
      return send(500, { error: { message: "mock enrich upstream failed", type: "server_error" } });
    }
    await sleep(80);
    let content = "mock ok";
    if (system.includes("层级大纲")) content = OUTLINE;
    else if (system.includes("专业翻译")) content = TRANSLATION;
    else if (system.includes("JSON 数组")) content = JSON.stringify(TAGS);
    else if (system.includes("摘要")) content = "用于验证 enrich 流程的摘要文本。";
    else if (system.includes("关键词")) content = "知识;检索;索引";
    return send(200, {
      id: "mock-enrich-1",
      object: "chat.completion",
      model,
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });
  }
  send(404, { error: { message: "not found" } });
});

const prisma = new PrismaClient();
const createdModels = [];
let kid = "";
let original = null;
let browser = null;
let mockStarted = false;

async function getKnowledge() {
  const row = await prisma.knowledge.findUnique({
    where: { id: kid },
    include: { tags: { include: { tag: true } } },
  });
  if (!row) throw new Error("知识不存在");
  return { content: row.content ?? "", summary: row.summary ?? "", tagNames: row.tags.map((x) => x.tag.name) };
}

async function cleanup() {
  try {
    if (kid && original) {
      await prisma.knowledge.update({
        where: { id: kid },
        data: { content: original.content, summary: original.summary },
      });
      await prisma.knowledgeVersion.deleteMany({
        where: { knowledgeId: kid, createdAt: { gte: new Date(STAMP) } },
      });
      const current = await prisma.knowledgeTag.findMany({ where: { knowledgeId: kid }, include: { tag: true } });
      for (const entry of current) {
        if (original.tagNames.includes(entry.tag.name)) continue;
        await prisma.knowledgeTag.deleteMany({ where: { knowledgeId: kid, tagId: entry.tagId } });
        const remain = await prisma.knowledgeTag.count({ where: { tagId: entry.tagId } });
        if (remain === 0) await prisma.tag.delete({ where: { id: entry.tagId } }).catch(() => null);
      }
      await prisma.aIUsage.deleteMany({ where: { userId: original.userId, modelId: { in: createdModels } } });
      await prisma.auditLog.deleteMany({
        where: {
          userId: original.userId,
          objectId: kid,
          action: { in: ["ai.outline", "ai.translate", "ai.suggest-tags"] },
        },
      });
    }
    for (const id of createdModels) {
      await prisma.aIModel.delete({ where: { id } }).catch(() => null);
    }
    const leftover = await prisma.aIUsage.count({
      where: { modelId: { in: createdModels } },
    });
    check("测试数据已清理", leftover === 0, `leftoverUsage=${leftover}`);
  } catch (error) {
    check("测试数据清理", false, String(error).slice(0, 120));
  }
}

async function main() {
  await new Promise((resolve) => mock.listen(MOCK_PORT, "127.0.0.1", resolve));
  mockStarted = true;

  browser = await chromium.launch({ executablePath: CHROME });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  const loginRes = await page.request.post(`${BASE}/api/auth/login`, {
    data: { email: EMAIL, password: PASSWORD },
  });
  if (!loginRes.ok()) {
    console.error(`[verify-ai-enrich] 登录失败 status=${loginRes.status()}：请确认服务以 ALLOW_RATE_LIMIT_BYPASS=true 启动。`);
    process.exit(2);
  }
  await context.addCookies((await context.cookies()).map((c) => ({ ...c, secure: false })));
  const csrf = (await context.cookies()).find((c) => c.name === "kg_csrf")?.value ?? "";
  const api = (path, init = {}) =>
    page.request.fetch(`${BASE}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, ...(init.headers ?? {}) },
    });
  check("登录成功", true);

  const demo = await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true } });
  const userId = demo?.id ?? "";
  const candidates = await prisma.knowledge.findMany({
    where: { userId, deletedAt: null },
    orderBy: { updatedAt: "desc" },
    take: 30,
    include: { tags: { include: { tag: true } } },
  });
  const target = candidates.find((item) => (item.content ?? "").length > 300) ?? candidates[0];
  if (!target) throw new Error("演示账户没有可用知识");
  kid = target.id;
  original = {
    userId,
    content: target.content ?? "",
    summary: target.summary ?? "",
    tagNames: target.tags.map((x) => x.tag.name),
  };

  async function createModel(name, modelId) {
    const res = await api("/api/models", {
      method: "POST",
      data: {
        name,
        service: "mock-openai",
        baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`,
        modelId,
        apiKey: "sk-mock-enrich-123456",
        purpose: "通用问答",
        isDefault: false,
        temperature: 0.3,
        maxTokens: 800,
      },
    });
    const id = (await res.json().catch(() => null))?.data?.id;
    if (id) createdModels.push(id);
    return id;
  }

  const okId = await createModel(`P10.4 enrich ok ${STAMP}`, "mock-enrich");
  const failId = await createModel(`P10.4 enrich fail ${STAMP}`, "mock-enrich-fail");
  const slowId = await createModel(`P10.4 enrich slow ${STAMP}`, "mock-enrich-slow");
  check("三个 mock 模型创建成功", Boolean(okId && failId && slowId));
  // 取证环境：把 mock 模型置为「已连接 + 默认」，让 resolveModel 走本地 mock（不触碰真实外部模型）
  async function setDefaultModel(id) {
    await prisma.aIModel.updateMany({ where: { userId }, data: { isDefault: false } });
    await prisma.aIModel.update({ where: { id }, data: { isDefault: true, status: "connected" } });
  }
  await setDefaultModel(okId);

  await page.goto(`${BASE}/knowledge/${kid}`, { waitUntil: "networkidle" });
  await page.getByTestId("reader-edit").click();
  const outlineBtn = page.getByRole("button", { name: "AI 大纲" });
  await outlineBtn.waitFor({ timeout: 15000 });
  check(
    "编辑态出现 AI 大纲 / 翻译 / 标签建议入口",
    (await outlineBtn.count()) === 1 &&
      (await page.getByRole("button", { name: "翻译" }).count()) === 1 &&
      (await page.getByRole("button", { name: "标签建议" }).count()) === 1,
  );

  // ---------- 大纲：候选区 + 确认前不变 ----------
  await outlineBtn.click();
  const outlineDialog = page.getByRole("dialog", { name: "AI 生成的大纲" });
  await outlineDialog.waitFor({ timeout: 20000 });
  const outlineText = await outlineDialog.innerText();
  check("大纲候选区出现", outlineText.includes("AI 生成的大纲"));
  check("大纲候选区标注一次性非流式", outlineText.includes("非流式"));
  check("大纲内容为层级列表", outlineText.includes("背景与目标") && outlineText.includes("向量索引"));
  check("确认前知识正文未被修改", (await getKnowledge()).content === original.content);
  await outlineDialog.getByRole("button", { name: "放弃" }).click();
  await page.waitForTimeout(300);
  check("放弃后候选区关闭", (await page.getByRole("dialog", { name: "AI 生成的大纲" }).count()) === 0);

  // ---------- 大纲：确认插入 ----------
  await outlineBtn.click();
  await outlineDialog.waitFor({ timeout: 20000 });
  await outlineDialog.getByRole("button", { name: "插入正文顶部" }).click();
  await page.waitForTimeout(1500);
  const afterOutline = await getKnowledge();
  check(
    "确认后大纲插入正文顶部",
    afterOutline.content.startsWith("## 大纲") && afterOutline.content.includes("- 背景与目标"),
    afterOutline.content.slice(0, 24),
  );
  const outlineVersions = await prisma.knowledgeVersion.count({
    where: { knowledgeId: kid, createdAt: { gte: new Date(STAMP) }, changeNote: "AI 插入大纲" },
  });
  check("大纲插入生成版本记录", outlineVersions > 0, `versions=${outlineVersions}`);

  // ---------- 翻译：候选区 + 确认替换 ----------
  await page.getByRole("button", { name: "翻译" }).click();
  const translateDialog = page.getByRole("dialog", { name: "AI 翻译结果" });
  await translateDialog.waitFor({ timeout: 20000 });
  const translateText = await translateDialog.innerText();
  check("翻译候选区标注非流式与方向", translateText.includes("非流式") && translateText.includes("中译英"));
  check("翻译确认前正文未被修改", (await getKnowledge()).content === afterOutline.content);
  await translateDialog.getByRole("button", { name: "替换正文" }).click();
  await page.waitForTimeout(1500);
  const afterTranslate = await getKnowledge();
  check(
    "翻译替换正文且保留 Markdown 结构",
    afterTranslate.content.includes("## Overview") && afterTranslate.content.includes("- Vector index"),
    afterTranslate.content.slice(0, 24),
  );
  check(
    "翻译未改动摘要与标签",
    afterTranslate.summary === original.summary &&
      JSON.stringify(afterTranslate.tagNames) === JSON.stringify(original.tagNames),
  );

  // ---------- 标签建议：逐条勾选 ----------
  const beforeTags = await getKnowledge();
  await page.getByRole("button", { name: "标签建议" }).click();
  const tagDialog = page.getByRole("dialog", { name: "AI 推荐的标签" });
  await tagDialog.waitFor({ timeout: 20000 });
  const boxes = tagDialog.locator('input[type="checkbox"]');
  check("标签建议逐条展示", (await boxes.count()) === TAGS.length, `count=${await boxes.count()}`);
  check(
    "标签建议确认前标签未变化",
    JSON.stringify((await getKnowledge()).tagNames) === JSON.stringify(original.tagNames),
  );
  await boxes.nth(2).uncheck();
  await tagDialog.getByRole("button", { name: "添加所选标签" }).click();
  await page.waitForTimeout(1500);
  const afterTags = await getKnowledge();
  check(
    "只添加勾选的两个标签",
    afterTags.tagNames.includes(TAGS[0]) &&
      afterTags.tagNames.includes(TAGS[1]) &&
      !afterTags.tagNames.includes(TAGS[2]),
    afterTags.tagNames.join("、"),
  );
  check("添加标签未改动正文", afterTags.content === beforeTags.content);

  // ---------- 失败路径：上游 500 ----------
  await setDefaultModel(failId);
  let enrichStatus = 0;
  const onEnrichResponse = (resp) => {
    if (resp.url().includes("/api/ai/enrich")) enrichStatus = resp.status();
  };
  page.on("response", onEnrichResponse);
  await page.reload({ waitUntil: "networkidle" });
  await page.getByTestId("reader-edit").click();
  await page.getByRole("button", { name: "AI 大纲" }).click();
  let failToast = "";
  try {
    await page.getByText("模型服务返回错误（500）").first().waitFor({ timeout: 20000 });
    failToast = "模型服务返回错误（500）";
  } catch {
    failToast = "";
  }
  check("失败路径显示真实上游错误", failToast.length > 0, failToast);
  check("失败路径返回 502", enrichStatus === 502, `status=${enrichStatus}`);
  check("失败时正文未变", (await getKnowledge()).content === afterTags.content);
  page.off("response", onEnrichResponse);

  // ---------- 超时路径：45s 超时 ----------
  await setDefaultModel(slowId);
  enrichStatus = 0;
  const onTimeoutResponse = (resp) => {
    if (resp.url().includes("/api/ai/enrich")) enrichStatus = resp.status();
  };
  page.on("response", onTimeoutResponse);
  await page.reload({ waitUntil: "networkidle" });
  await page.getByTestId("reader-edit").click();
  await page.getByRole("button", { name: "AI 大纲" }).click();
  let timeoutToast = "";
  try {
    await page.getByText("响应超时").first().waitFor({ timeout: 70000 });
    timeoutToast = "响应超时";
  } catch {
    timeoutToast = "";
  }
  check("超时路径显示真实超时文案", timeoutToast.length > 0, timeoutToast);
  check("超时路径返回 504", enrichStatus === 504, `status=${enrichStatus}`);
  check("超时后正文未变", (await getKnowledge()).content === afterTags.content);
  page.off("response", onTimeoutResponse);

  // ---------- 审计 ----------
  const audits = await prisma.auditLog.findMany({
    where: { userId, objectId: kid, action: { in: ["ai.outline", "ai.translate", "ai.suggest-tags"] } },
    select: { action: true, summary: true },
  });
  check(
    "三类动作均写入审计",
    ["ai.outline", "ai.translate", "ai.suggest-tags"].every((action) => audits.some((row) => row.action === action)),
    audits.map((row) => row.action).join(","),
  );
}

try {
  await main();
} catch (error) {
  check("脚本执行", false, String(error).slice(0, 200));
} finally {
  await cleanup();
  if (browser) await browser.close().catch(() => null);
  if (mockStarted) await new Promise((resolve) => mock.close(resolve));
  await prisma.$disconnect();
  console.log(`\n=== ${pass}/${pass + fail} 通过，${fail} 失败 ===`);
  process.exitCode = fail === 0 ? 0 : 1;
}
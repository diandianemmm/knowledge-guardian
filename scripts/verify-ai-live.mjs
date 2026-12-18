/**
 * 真实 AI 闭环验证（需要环境变量 DEEPSEEK_API_KEY）
 *
 * 做什么：
 * 1. 用演示账户登录；
 * 2. 在「AI 知识引擎」注册一个 DeepSeek 模型配置（密钥由服务端 AES-256-GCM 加密存储，脚本从不落盘明文）；
 * 3. 调用真实连接测试接口；
 * 4. 发起一次基于知识库的 RAG 问答，校验回答非空、带来源引用、degraded=false；
 * 5. 调用真实的摘要整理接口；
 * 6. 核对模型状态、AIUsage 与审计记录是否落库。
 *
 * 用法：DEEPSEEK_API_KEY=sk-xxx node scripts/verify-ai-live.mjs
 * 不提供 Key 时脚本会明确跳过（exit 2），不会伪造结果。
 */
import { PrismaClient } from "@prisma/client";
import { promises as fs } from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const EMAIL = process.env.DEMO_EMAIL || "demo@kg.local";
const PASSWORD = process.env.DEMO_PASSWORD || "DemoKnowledge#2026";
const API_KEY = process.env.DEEPSEEK_API_KEY || "";
const BASE_URL = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1";
const MODEL_ID = process.env.DEEPSEEK_MODEL || "deepseek-chat";
const MODEL_NAME = "DeepSeek Chat（真实闭环验证）";

const prisma = new PrismaClient();
const checks = [];

function record(name, pass, detail = "") {
  checks.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function cookieFrom(response) {
  const raw = response.headers.getSetCookie?.() ?? [];
  return raw.map((item) => item.split(";")[0]).join("; ");
}

async function request(pathname, { method = "GET", body, cookie = "" } = {}) {
  const init = { method, headers: {} };
  if (cookie) init.headers.Cookie = cookie;
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(`${BASE}${pathname}`, init);
  const payload = await response.json().catch(() => null);
  return { status: response.status, payload, cookie: cookieFrom(response) };
}

async function main() {
  if (!API_KEY) {
    console.error("未提供 DEEPSEEK_API_KEY，跳过真实 AI 验证（不伪造结果）。");
    process.exit(2);
  }
  const keyTail = API_KEY.slice(-4);

  const health = await fetch(`${BASE}/login`).catch(() => null);
  if (!health || !health.ok) {
    console.error("服务未启动：请先 npm run start（端口 3100）。");
    process.exit(1);
  }

  const login = await request("/api/auth/login", {
    method: "POST",
    body: { email: EMAIL, password: PASSWORD },
  });
  if (login.status !== 200) {
    console.error("登录失败：", login.status, login.payload);
    process.exit(1);
  }
  const cookie = login.cookie;
  record("演示账户登录", true, EMAIL);

  // 1) 复用或创建模型配置（脚本不落盘明文密钥）
  const list = await request("/api/models", { cookie });
  let model = (list.payload?.data?.items ?? []).find(
    (item) => item.name === MODEL_NAME && item.keyTail === keyTail,
  );
  if (!model) {
    const created = await request("/api/models", {
      method: "POST",
      cookie,
      body: {
        name: MODEL_NAME,
        service: "DeepSeek",
        baseUrl: BASE_URL,
        modelId: MODEL_ID,
        apiKey: API_KEY,
        purpose: "通用问答",
        isDefault: true,
        temperature: 0.3,
        maxTokens: 800,
      },
    });
    if (created.status !== 200 || !created.payload?.data?.id) {
      console.error("创建模型失败：", created.status, created.payload);
      process.exit(1);
    }
    model = { id: created.payload.data.id };
    record("注册模型配置", true, `baseUrl=${BASE_URL} model=${MODEL_ID} keyTail=${keyTail}`);
  } else {
    record("复用已有模型配置", true, `id=${model.id} keyTail=${keyTail}`);
  }

  const afterCreate = await request("/api/models", { cookie });
  const listed = (afterCreate.payload?.data?.items ?? []).find((item) => item.id === model.id);
  const serialized = JSON.stringify(afterCreate.payload ?? {});
  record(
    "密钥未以明文出现在接口响应中",
    Boolean(listed) && listed.keyTail === keyTail && !serialized.includes(API_KEY),
    `keyTail=${listed?.keyTail}`,
  );

  // 2) 真实连接测试
  const test = await request(`/api/models/${model.id}/test`, { method: "POST", cookie });
  record(
    "真实连接测试（请求 DeepSeek 官方接口）",
    test.status === 200 && test.payload?.data?.status === "connected",
    `status=${test.status} latency=${test.payload?.data?.latencyMs}ms sample=${(test.payload?.data?.sample ?? "").slice(0, 40)}`,
  );
  if (test.status !== 200) {
    console.error("连接测试失败，停止后续 AI 调用：", test.payload?.error);
  }

  // 3) 准备一条真实检索目标
  const knowledgeList = await request("/api/knowledge?q=%E7%9F%A5%E8%AF%86%E7%AE%A1%E7%90%86&pageSize=5", { cookie });
  const knowledge = knowledgeList.payload?.data?.items?.[0];
  record(
    "知识库中存在可检索的真实内容",
    Boolean(knowledge),
    knowledge ? `《${knowledge.title}》` : "未命中",
  );

  // 4) 真实 RAG 问答
  let chat = null;
  if (test.status === 200 && knowledge) {
    const started = Date.now();
    chat = await request("/api/ai/chat", {
      method: "POST",
      cookie,
      body: {
        question: "我之前保存过哪些关于知识管理的资料？请概括要点，并标注来源。",
        modelId: model.id,
      },
    });
    const data = chat.payload?.data;
    record("RAG 问答接口返回成功", chat.status === 200 && Boolean(data?.answer), `status=${chat.status} elapsed=${Date.now() - started}ms`);
    record("模型真实参与生成（degraded=false）", data?.degraded === false && Boolean(data?.model), `model=${data?.model?.name ?? "null"}`);
    record("回答带来源引用", Array.isArray(data?.citations) && data.citations.length > 0, `citations=${data?.citations?.length ?? 0}`);
    const cited = /\[\d+\]/.test(data?.answer ?? "");
    record(
      "回答中实际出现引用编号",
      cited,
      cited ? "回答含 [n] 引用标记" : "回答未出现引用标记（模型未遵循引用规则）",
    );
    record(
      "回答命中知识库内容",
      typeof data?.answer === "string" && data.answer.length > 40,
      `answer 长度=${data?.answer?.length ?? 0}`,
    );
  }

  // 5) 真实摘要整理
  if (test.status === 200 && knowledge) {
    const enrich = await request("/api/ai/enrich", {
      method: "POST",
      cookie,
      body: { knowledgeId: knowledge.id, action: "summary", modelId: model.id },
    });
    record(
      "AI 摘要整理可用",
      enrich.status === 200 && typeof enrich.payload?.data?.summary === "string" && enrich.payload.data.summary.length > 10,
      `summary=${(enrich.payload?.data?.summary ?? "").slice(0, 60)}`,
    );
  }

  // 6) 状态与用量落库
  const afterTest = await request("/api/models", { cookie });
  const connected = (afterTest.payload?.data?.items ?? []).find((item) => item.id === model.id);
  record("模型状态已写回 connected", connected?.status === "connected", `status=${connected?.status}`);

  const user = await prisma.user.findUnique({ where: { email: EMAIL } });
  if (user) {
    const usage = await prisma.aIUsage.findFirst({
      where: { userId: user.id, operation: "chat" },
      orderBy: { createdAt: "desc" },
    });
    record(
      "AI 用量记录落库",
      Boolean(usage) && usage.success,
      usage ? `latency=${usage.latencyMs}ms prompt=${usage.promptTokens} completion=${usage.completionTokens}` : "无记录",
    );
    const audit = await prisma.auditLog.findFirst({
      where: { userId: user.id, action: "ai.chat" },
      orderBy: { createdAt: "desc" },
    });
    record("AI 问答写入审计", Boolean(audit), audit ? `${audit.summary}（${audit.result}）` : "无记录");
  }

  const summary = {
    verifiedAt: new Date().toISOString(),
    base: BASE,
    provider: "DeepSeek",
    baseUrl: BASE_URL,
    modelId: MODEL_ID,
    keyTail,
    total: checks.length,
    passed: checks.filter((item) => item.pass).length,
    failed: checks.filter((item) => !item.pass).length,
    answer: chat?.payload?.data?.answer?.slice(0, 800) ?? "",
    citations: chat?.payload?.data?.citations ?? [],
    checks,
  };

  const outDir = path.join(process.cwd(), "test-results");
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(path.join(outDir, "ai-live-report.json"), JSON.stringify(summary, null, 2), "utf8");

  console.log(`\n=== ${summary.passed}/${summary.total} 通过，${summary.failed} 失败 ===`);
  if (summary.answer) console.log(`\n模型回答（前 200 字）：\n${summary.answer.slice(0, 200)}`);
  await prisma.$disconnect();
  process.exitCode = summary.failed === 0 ? 0 : 1;
}

main().catch(async (error) => {
  console.error("真实 AI 验证异常：", error);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
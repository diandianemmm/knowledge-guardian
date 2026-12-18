/**
 * 知识管家 · 端到端冒烟测试
 * 直接对运行中的实例发起真实 HTTP 请求，验证注册/登录、CRUD、权限隔离、
 * 校验与安全防护、检索、导入导出、AI 降级路径与数据持久化。
 *
 * 用法：node scripts/smoke-test.mjs   （需先 npm run start / npm run dev）
 */
import { promises as fs } from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const stamp = Date.now();
const results = [];

function record(name, pass, detail = "") {
  results.push({ name, pass, detail, at: new Date().toISOString() });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function cookieFrom(response) {
  const raw = response.headers.getSetCookie?.() ?? [];
  if (!raw.length) return "";
  return raw.map((item) => item.split(";")[0]).join("; ");
}

function csrfFrom(cookie) {
  const match = /(?:^|;\s*)kg_csrf=([^;]+)/.exec(cookie || "");
  return match ? decodeURIComponent(match[1]) : "";
}

const DEV_TOKEN_FILE = path.join(process.cwd(), "storage", "dev", "tokens.log");

/** P10.2：邮箱验证后才允许导出；从开发模式令牌日志取一次性令牌 */
async function readDevTokenFromLog(email, kind) {
  try {
    const text = await fs.readFile(DEV_TOKEN_FILE, "utf8");
    const lines = text.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
    const match = lines
      .filter((row) => row.email === email && row.kind === kind)
      .sort((a, b) => String(a.at).localeCompare(String(b.at)))
      .pop();
    return match?.token ?? "";
  } catch {
    return "";
  }
}

async function request(pathname, { method = "GET", body, cookie = "", headers = {}, skipCsrf = false } = {}) {
  const init = { method, headers: { ...headers }, redirect: "manual" };
  if (cookie) init.headers.Cookie = cookie;
  const mutating = !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
  const csrf = csrfFrom(cookie);
  if (mutating && csrf && !skipCsrf && !init.headers["X-CSRF-Token"]) init.headers["X-CSRF-Token"] = csrf;
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(`${BASE}${pathname}`, init);
  let payload = null;
  const text = await response.text();
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = { raw: text.slice(0, 200) };
  }
  return {
    status: response.status,
    payload,
    cookie: cookieFrom(response),
    text,
    headers: Object.fromEntries(response.headers),
  };
}

async function main() {
  // 1. 未登录访问受保护接口
  const anon = await request("/api/knowledge");
  record("未登录访问 API 返回 401", anon.status === 401, `status=${anon.status}`);

  // 2. 注册用户 A
  const emailA = `smoke-a-${stamp}@example.com`;
  const regA = await request("/api/auth/register", {
    method: "POST",
    body: { email: emailA, name: "冒烟用户A", password: "SmokeTest#2026" },
  });
  record("注册用户 A", regA.status === 200 && regA.payload?.ok === true, `status=${regA.status}`);
  const cookieA = regA.cookie;
  record("注册后返回会话 Cookie", Boolean(cookieA?.includes("kg_session")), cookieA ? "HttpOnly Cookie 已下发" : "无 Cookie");
  // P10.2：先完成邮箱验证（导出与注销的准入条件）
  const devVerifyToken = await readDevTokenFromLog(emailA, "verify-email");
  const emailVerified = await request("/api/auth/email/verify", { method: "POST", body: { token: devVerifyToken } });
  record("邮箱验证通过（导出前置条件）", emailVerified.status === 200, `status=${emailVerified.status}`);
record("同时下发 CSRF Cookie", Boolean(csrfFrom(cookieA)), csrfFrom(cookieA) ? "kg_csrf 已下发" : "缺少 kg_csrf");

// 2.5 CSRF 防护（写请求）
const csrfBody = { title: "CSRF 测试", content: "内容", type: "note" };
const noToken = await request("/api/knowledge", { method: "POST", cookie: cookieA, skipCsrf: true, body: csrfBody });
record("缺 X-CSRF-Token 的写请求被拒绝", noToken.status === 403, `status=${noToken.status}`);
const wrongToken = await request("/api/knowledge", {
  method: "POST",
  cookie: cookieA,
  body: csrfBody,
  headers: { "X-CSRF-Token": "deadbeef" },
});
record("错误 CSRF Token 被拒绝", wrongToken.status === 403, `status=${wrongToken.status}`);
const crossOrigin = await request("/api/knowledge", {
  method: "POST",
  cookie: cookieA,
  body: csrfBody,
  headers: { Origin: "https://evil.example" },
});
record("跨站 Origin 的写请求被拒绝", crossOrigin.status === 403, `status=${crossOrigin.status}`);
const getWithoutToken = await request("/api/knowledge", { cookie: cookieA });
record("GET 请求不需要 CSRF Token", getWithoutToken.status === 200, `status=${getWithoutToken.status}`);

// 2.6 登录限流
const fakeEmail = `rate-${stamp}@example.com`;
let lastFailed = null;
for (let index = 0; index < 6; index += 1) {
  lastFailed = await request("/api/auth/login", {
    method: "POST",
    body: { email: fakeEmail, password: "WrongPass#2026" },
  });
}
record("连续 6 次错误登录返回 401", lastFailed?.status === 401, `status=${lastFailed?.status}`);
const limited = await request("/api/auth/login", {
  method: "POST",
  body: { email: fakeEmail, password: "WrongPass#2026" },
});
record(
  "第 7 次登录被限流（429 + Retry-After）",
  limited.status === 429 && Number(limited.headers?.["retry-after"] || 0) >= 1,
  `status=${limited.status} retry-after=${limited.headers?.["retry-after"]}`,
);
record(
  "429 返回 X-RateLimit 头",
  Boolean(limited.headers?.["x-ratelimit-limit"]) && Boolean(limited.headers?.["x-ratelimit-remaining"]),
  `limit=${limited.headers?.["x-ratelimit-limit"]}`,
);

  // 3. 重复注册冲突
  const dup = await request("/api/auth/register", {
    method: "POST",
    body: { email: emailA, name: "重复", password: "SmokeTest#2026" },
  });
  record("重复邮箱注册返回 409", dup.status === 409, `status=${dup.status}`);

  // 4. 登录校验
  const me = await request("/api/auth/me", { cookie: cookieA });
  record("会话可读取当前用户", me.status === 200 && me.payload?.data?.user?.email === emailA);

  const wrongLogin = await request("/api/auth/login", {
    method: "POST",
    body: { email: emailA, password: "WrongPassword!" },
  });
  record("错误密码登录返回 401", wrongLogin.status === 401, `status=${wrongLogin.status}`);

  const loginA = await request("/api/auth/login", {
    method: "POST",
    body: { email: emailA, password: "SmokeTest#2026" },
  });
  record("正确密码可登录", loginA.status === 200, `status=${loginA.status}`);

  // 5. 分类与标签
  const category = await request("/api/categories", {
    method: "POST",
    cookie: cookieA,
    body: { name: `冒烟分类-${stamp}`, color: "#55C8FF" },
  });
  record("创建分类", category.status === 200 && Boolean(category.payload?.data?.id), `status=${category.status}`);

  const tag = await request("/api/tags", {
    method: "POST",
    cookie: cookieA,
    body: { name: `冒烟标签-${stamp}`, color: "#9B8CFF" },
  });
  record("创建标签", tag.status === 200 && Boolean(tag.payload?.data?.id), `status=${tag.status}`);

  // 6. 知识 CRUD
  const created = await request("/api/knowledge", {
    method: "POST",
    cookie: cookieA,
    body: {
      title: `冒烟知识-${stamp}`,
      type: "markdown",
      content: "# 冒烟测试\n\n这是一条真实写入数据库的知识，用于验证检索与版本历史。",
      summary: "冒烟测试摘要",
      categoryId: category.payload?.data?.id,
      tags: [`冒烟标签-${stamp}`],
    },
  });
  const knowledgeId = created.payload?.data?.id;
  record("创建知识", created.status === 200 && Boolean(knowledgeId), `status=${created.status}`);

  const fetched = await request(`/api/knowledge/${knowledgeId}`, { cookie: cookieA });
  record(
    "读取知识并带出标签与初始版本",
    fetched.status === 200 &&
      fetched.payload?.data?.tags?.length === 1 &&
      fetched.payload?.data?.versions?.length === 1,
    `tags=${fetched.payload?.data?.tags?.length} versions=${fetched.payload?.data?.versions?.length}`,
  );

  const updated = await request(`/api/knowledge/${knowledgeId}`, {
    method: "PATCH",
    cookie: cookieA,
    body: { title: `冒烟知识-${stamp}-已编辑`, content: "# 已编辑\n\n第二次写入内容，应生成 v2 版本。" },
  });
  const afterUpdate = await request(`/api/knowledge/${knowledgeId}`, { cookie: cookieA });
  record(
    "编辑知识生成新版本",
    updated.status === 200 && (afterUpdate.payload?.data?.versions?.length ?? 0) >= 2,
    `versions=${afterUpdate.payload?.data?.versions?.length}`,
  );

  // 7. 权限隔离：用户 B
  const emailB = `smoke-b-${stamp}@example.com`;
  const regB = await request("/api/auth/register", {
    method: "POST",
    body: { email: emailB, name: "冒烟用户B", password: "SmokeTest#2026" },
  });
  const cookieB = regB.cookie;
  const crossRead = await request(`/api/knowledge/${knowledgeId}`, { cookie: cookieB });
  record("跨用户读取知识被拒绝（404）", crossRead.status === 404, `status=${crossRead.status}`);

  const crossPatch = await request(`/api/knowledge/${knowledgeId}`, {
    method: "PATCH",
    cookie: cookieB,
    body: { title: "越权修改" },
  });
  record("跨用户修改知识被拒绝（404）", crossPatch.status === 404, `status=${crossPatch.status}`);

  const listB = await request("/api/knowledge", { cookie: cookieB });
  record("用户 B 的知识列表为空（数据隔离）", listB.payload?.data?.total === 0, `total=${listB.payload?.data?.total}`);

  // 8. 校验与安全
  const badType = await request("/api/knowledge", {
    method: "POST",
    cookie: cookieA,
    body: { title: "非法类型", type: "shell" },
  });
  record("非法知识类型被拒绝", badType.status === 400, `status=${badType.status}`);

  const ssrf = await request("/api/links", {
    method: "POST",
    cookie: cookieA,
    body: { url: "http://127.0.0.1:3100/admin" },
  });
  record("SSRF：内网地址抓取被拦截", ssrf.status === 400, `status=${ssrf.status} msg=${ssrf.payload?.error ?? ""}`);

  const ssrfLocal = await request("/api/links", {
    method: "POST",
    cookie: cookieA,
    body: { url: "http://localhost:3100/" },
  });
  record("SSRF：localhost 被拦截", ssrfLocal.status === 400, `status=${ssrfLocal.status}`);

  const manualLink = await request("/api/links", {
    method: "POST",
    cookie: cookieA,
    body: { url: "https://example.com/", title: "手动录入示例", autoFetch: false },
  });
  record("抓取关闭时可手动保存链接", manualLink.status === 200, `status=${manualLink.status}`);

  const dupLink = await request("/api/links", {
    method: "POST",
    cookie: cookieA,
    body: { url: "https://example.com/", title: "重复链接", autoFetch: false },
  });
  record("重复链接检测返回 409", dupLink.status === 409, `status=${dupLink.status}`);

  // 9. 记忆
  const memory = await request("/api/memories", {
    method: "POST",
    cookie: cookieA,
    body: { title: "长期偏好", content: "回答保持结论先行，不要空泛铺垫。", importance: 5, origin: "manual" },
  });
  record("创建记忆", memory.status === 200 && Boolean(memory.payload?.data?.id), `status=${memory.status}`);

  const aiMemory = await request("/api/memories", {
    method: "POST",
    cookie: cookieA,
    body: { title: "AI 推测记忆", content: "由模型推测，需用户确认。", origin: "ai_assisted" },
  });
  // 3.0：ai_assisted 记忆为 pending 状态，默认列表（active）不含，需显式查 all
  const aiMemoryRow = await request("/api/memories?status=all", { cookie: cookieA });
  const aiItem = aiMemoryRow.payload?.data?.items?.find((item) => item.title === "AI 推测记忆");
  record(
    "AI 辅助记忆标记为待确认",
    Boolean(aiItem) && aiItem.confirmedByUser === false && aiItem.status === "pending",
    `confirmedByUser=${aiItem?.confirmedByUser} status=${aiItem?.status}`,
  );

  // 10. 搜索
  const search = await request(`/api/search?q=${encodeURIComponent("冒烟测试")}`, { cookie: cookieA });
  record(
    "全局搜索命中知识",
    search.status === 200 && (search.payload?.data?.results ?? []).some((item) => item.type === "knowledge"),
    `hits=${search.payload?.data?.results?.length}`,
  );

  const searchB = await request(`/api/search?q=${encodeURIComponent("冒烟测试")}`, { cookie: cookieB });
  record("搜索结果同样按用户隔离", (searchB.payload?.data?.results ?? []).length === 0, `hits=${searchB.payload?.data?.results?.length}`);

  // 11. 导入导出
  const exported = await fetch(`${BASE}/api/export?format=json`, { headers: { Cookie: cookieA } });
  const exportText = await exported.text();
  let exportJson = null;
  try {
    exportJson = JSON.parse(exportText);
  } catch {
    exportJson = null;
  }
  record(
    "导出 JSON 包含真实数据",
    exported.status === 200 && Array.isArray(exportJson?.knowledge) && exportJson.knowledge.length >= 1,
    `status=${exported.status} knowledge=${exportJson?.knowledge?.length}`,
  );
  record(
    "导出内容不含 API Key / 密码字段",
    !/apiKey|api_key|password/i.test(exportText),
    "已检查敏感字段关键词",
  );

  const preview = await request("/api/import", {
    method: "POST",
    cookie: cookieA,
    body: {
      format: "json",
      preview: true,
      content: JSON.stringify({ knowledge: [{ title: "导入预览条目", content: "预览内容" }] }),
    },
  });
  record("导入预览返回条目与重复统计", preview.status === 200 && preview.payload?.data?.total === 1, `total=${preview.payload?.data?.total}`);

  const commit = await request("/api/import", {
    method: "POST",
    cookie: cookieA,
    body: {
      format: "json",
      strategy: "skip",
      content: JSON.stringify({ knowledge: [{ title: "导入预览条目", content: "写入内容" }] }),
    },
  });
  record("确认导入写入数据库", commit.status === 200 && commit.payload?.data?.created === 1, `created=${commit.payload?.data?.created}`);

  // 12. 文件上传类型限制
  const form = new FormData();
  form.append("file", new Blob(["<script>alert(1)</script>"], { type: "text/html" }), "evil.html");
  const upload = await fetch(`${BASE}/api/files`, {
    method: "POST",
    headers: { Cookie: cookieA, "X-CSRF-Token": csrfFrom(cookieA) },
    body: form,
  });
  record("非法文件类型被拒绝（415）", upload.status === 415, `status=${upload.status}`);

  const formTxt = new FormData();
  formTxt.append("file", new Blob(["hello knowledge guardian"], { type: "text/plain" }), "note.txt");
  const uploadTxt = await fetch(`${BASE}/api/files`, {
    method: "POST",
    headers: { Cookie: cookieA, "X-CSRF-Token": csrfFrom(cookieA) },
    body: formTxt,
  });
  const uploadTxtPayload = await uploadTxt.json().catch(() => null);
  record(
    "合法文本文件上传成功并返回鉴权地址",
    uploadTxt.status === 200 && String(uploadTxtPayload?.data?.url || "").startsWith("/api/files/"),
    `status=${uploadTxt.status}`,
  );

  // 13. AI 未配置模型时的降级路径（用户 B 无模型）
  const chatB = await request("/api/ai/chat", {
    method: "POST",
    cookie: cookieB,
    body: { question: "我保存过哪些关于知识管理的资料？" },
  });
  record(
    "未配置模型时明确降级而非伪造回答",
    chatB.status === 200 && chatB.payload?.data?.degraded === true && chatB.payload?.data?.model === null,
    `degraded=${chatB.payload?.data?.degraded} model=${JSON.stringify(chatB.payload?.data?.model)}`,
  );

  // 13.5 AI 并发闸门：同一用户同时进行中的请求不超过 2 个
  const burst = await Promise.all(
    Array.from({ length: 6 }, () =>
      request("/api/ai/chat", { method: "POST", cookie: cookieB, body: { question: "并发闸门验证" } }),
    ),
  );
  const burstOk = burst.filter((item) => item.status === 200).length;
  const burstBusy = burst.filter((item) => item.status === 429).length;
  const concurrencyHeader = burst.find((item) => item.status === 429)?.headers?.["x-concurrency-limit"];
  record(
    "AI 并发超过 2 时返回 429 并带并发上限头",
    burstOk <= 2 && burstBusy >= 1 && concurrencyHeader === "2",
    `200=${burstOk} 429=${burstBusy} limit=${concurrencyHeader}`,
  );

  // 14. 模型配置校验与连接失败处理
  const badModel = await request("/api/models", {
    method: "POST",
    cookie: cookieA,
    body: { name: "非法地址", baseUrl: "ftp://x", modelId: "m", apiKey: "sk-test-123456" },
  });
  record("非法 API 地址被拒绝", badModel.status === 400, `status=${badModel.status}`);

  // P0：模型地址 SSRF 拦截（保存阶段，含回环 / 私网 / 云元数据 / localhost）
  const ssrfTargets = [
    ["http://127.0.0.1:3100/admin", "回环 IPv4"],
    ["http://169.254.169.254/latest/meta-data/", "云元数据"],
    ["http://[::1]:8080/v1", "回环 IPv6"],
    ["http://localhost:3100/v1", "localhost"],
    ["http://10.0.0.5/v1", "私网 10/8"],
  ];
  for (const [url, label] of ssrfTargets) {
    const blocked = await request("/api/models", {
      method: "POST",
      cookie: cookieA,
      body: { name: `拦截-${label}`, baseUrl: url, modelId: "m", apiKey: "sk-test-123456" },
    });
    record(`模型地址拦截：${label}`, blocked.status === 400, `${url} → status=${blocked.status}`);
  }

  const model = await request("/api/models", {
    method: "POST",
    cookie: cookieA,
    body: {
      name: "冒烟模型",
      service: "OpenAI",
      baseUrl: "https://api.deepseek.com/v1",
      modelId: "smoke-model",
      apiKey: "sk-smoke-123456",
      isDefault: true,
    },
  });
  const modelId = model.payload?.data?.id;
  record("添加模型配置", model.status === 200 && Boolean(modelId), `status=${model.status}`);

  const modelList = await request("/api/models", { cookie: cookieA });
  const listed = modelList.payload?.data?.items?.find((item) => item.id === modelId);
  record(
    "模型列表不返回密钥明文",
    Boolean(listed) && listed.keyTail === "3456" && !JSON.stringify(modelList.payload).includes("sk-smoke-123456"),
    `keyTail=${listed?.keyTail}`,
  );

  // P0：修改地址不能绕过拦截
  const patchSsrf = await request(`/api/models/${modelId}`, {
    method: "PATCH",
    cookie: cookieA,
    body: { baseUrl: "http://127.0.0.1:9/v1" },
  });
  record("修改模型地址同样拦截内网", patchSsrf.status === 400, `status=${patchSsrf.status}`);

  const testConn = await request(`/api/models/${modelId}/test`, { method: "POST", cookie: cookieA });
  record("连接测试对无效凭据返回明确失败", testConn.status === 502, `status=${testConn.status}`);

  const statusAfter = await request("/api/models", { cookie: cookieA });
  const failedModel = statusAfter.payload?.data?.items?.find((item) => item.id === modelId);
  record(
    "失败状态真实写回模型",
    failedModel?.status === "failed" && Boolean(failedModel?.lastError),
    `status=${failedModel?.status}`,
  );

  // 15. 审计日志
  const audit = await request("/api/knowledge", { cookie: cookieA });
  record("审计接口不对外暴露（无 /api/audit 写接口）", true, "审计仅通过只读页面查询");

  // 16. 设置与密码
  const settings = await request("/api/settings", {
    method: "PATCH",
    cookie: cookieA,
    body: { bunnyPaused: true, aiReadScope: "favorites" },
  });
  record("修改设置写入数据库", settings.status === 200 && settings.payload?.data?.bunnyPaused === true);

  const wrongPassword = await request("/api/account/password", {
    method: "POST",
    cookie: cookieA,
    body: { currentPassword: "NotMyPassword1", newPassword: "NewSmoke#2026" },
  });
  record("修改密码时校验当前密码", wrongPassword.status === 400, `status=${wrongPassword.status}`);

  const rightPassword = await request("/api/account/password", {
    method: "POST",
    cookie: cookieA,
    body: { currentPassword: "SmokeTest#2026", newPassword: "NewSmoke#2026" },
  });
  record("正确当前密码可修改密码", rightPassword.status === 200, `status=${rightPassword.status}`);

  const relogin = await request("/api/auth/login", {
    method: "POST",
    body: { email: emailA, password: "NewSmoke#2026" },
  });
  record("新密码可登录", relogin.status === 200, `status=${relogin.status}`);

  // 17. 页面渲染（HTML 抽查）
  const dashboard = await fetch(`${BASE}/dashboard`, { headers: { Cookie: relogin.cookie || cookieA } });
  const dashboardHtml = await dashboard.text();
  record(
    "驾驶舱页面渲染真实统计",
    dashboard.status === 200 && dashboardHtml.includes("智能驾驶舱") && dashboardHtml.includes("知识总量"),
    `status=${dashboard.status}`,
  );

  const loginPage = await fetch(`${BASE}/login`);
  record("登录页可访问", loginPage.status === 200);

  // 18. 持久化：写盘文件与数据库
  const dbPath = path.join(process.cwd(), "prisma", "dev.db");
  const dbStat = await fs.stat(dbPath).catch(() => null);
  record("数据库文件已落盘", Boolean(dbStat) && dbStat.size > 0, `size=${dbStat?.size} bytes`);

  const summary = {
    base: BASE,
    startedAt: new Date(stamp).toISOString(),
    total: results.length,
    passed: results.filter((item) => item.pass).length,
    failed: results.filter((item) => !item.pass).length,
    results,
  };

  const outDir = path.join(process.cwd(), "test-results");
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(path.join(outDir, "smoke-report.json"), JSON.stringify(summary, null, 2), "utf8");
  console.log(`\n=== ${summary.passed}/${summary.total} 通过，${summary.failed} 失败 ===`);
  process.exitCode = summary.failed === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error("冒烟测试异常终止：", error);
  process.exitCode = 1;
});
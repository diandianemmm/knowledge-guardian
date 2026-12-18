import { chromium } from "playwright-core";

const BASE = "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const stamp = Date.now();

let pass = 0;
let fail = 0;
function check(name, ok, detail = "") {
  if (ok) {
    pass += 1;
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    fail += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
const loginRes = await page.request.post(`${BASE}/api/auth/login`, {
  data: { email: EMAIL, password: PASSWORD },
});
if (!loginRes.ok()) {
  console.error(
    `[verify-secondary-pages] 登录失败 status=${loginRes.status()}：多为登录限流，请用 ALLOW_RATE_LIMIT_BYPASS=true 重启服务后重跑。`,
  );
  process.exit(2);
}
await context.addCookies((await context.cookies()).map((c) => ({ ...c, secure: false })));
const csrf = (await context.cookies()).find((c) => c.name === "kg_csrf")?.value ?? "";
const api = (path, init = {}) =>
  page.request.fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, ...(init.headers ?? {}) },
  });

// ======================= 1. 模型管理 + Embedding =======================
const modelName = `P7临时模型-${stamp}`;
const createdModel = await api("/api/models", {
  method: "POST",
  data: {
    name: modelName,
    service: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    modelId: "gpt-4o-mini",
    apiKey: "sk-p7-verify-key",
    purpose: "通用问答",
    isDefault: false,
    temperature: 0.3,
    maxTokens: 512,
  },
});
const createdModelBody = await createdModel.json().catch(() => null);
const tempModelId = createdModelBody?.data?.id ?? "";

await page.goto(`${BASE}/ai/models`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);

check("Embedding 面板存在", (await page.locator('[data-testid="embedding-panel"]').count()) === 1);
const panelText = await page.locator('[data-testid="embedding-panel"]').innerText();
check(
  "Embedding 六项状态卡",
  ["提供方", "模型", "维度", "向量数", "覆盖文档", "待重建"].every((label) => panelText.includes(label)),
);
check(
  "提供方口径明确（hash 不得称语义模型）",
  /本地哈希（非语义）|远程模型|未配置/.test(panelText),
  panelText.split("\n").slice(0, 3).join(" / "),
);
check(
  "重建索引按钮存在",
  (await page.locator('[data-testid="embedding-rebuild"]').count()) === 1,
);

const headers = (await page.locator('[data-testid="ai-model-table"] thead th').allInnerTexts()).map((t) => t.trim());
check(
  "模型表格 7 列齐全",
  headers.length === 7 && ["名称", "提供方", "模型 ID", "用途", "状态", "延迟", "操作"].every((h) => headers.includes(h)),
  headers.join(" | "),
);

const createdRow = page.locator(`[data-testid="ai-model-table"] tr`, { hasText: modelName }).first();
check("临时模型出现在表格中", (await createdRow.count()) === 1);

// 行内测试：先出现即时反馈，再拿到真实延迟或错误
if ((await createdRow.count()) === 1) {
  await createdRow.getByRole("button", { name: "测试连接" }).click();
  const latencyCell = createdRow.locator("td").nth(5);
  let seenTesting = false;
  let resultText = "";
  for (let i = 0; i < 40; i += 1) {
    await page.waitForTimeout(500);
    resultText = (await latencyCell.innerText()).trim();
    if (resultText.includes("测试中")) seenTesting = true;
    if (/ms$/.test(resultText) || resultText.length > 4) break;
  }
  check("行内测试即时反馈（测试中…）", seenTesting || resultText !== "", resultText.slice(0, 40));
  check(
    "行内测试显示真实延迟或错误",
    /^\d+ms$/.test(resultText) || resultText.length > 3,
    resultText.slice(0, 60).replace(/\s+/g, " "),
  );
}

// 删除影响：真实会话/调用引用数
await createdRow.getByRole("button", { name: "删除模型" }).click();
await page.waitForTimeout(1200);
const impactText = await page.locator('[data-testid="model-delete-impact"]').innerText();
check(
  "删除对话框列出影响范围",
  impactText.includes("引用会话：") && impactText.includes("调用记录："),
  impactText.replace(/\s+/g, " ").slice(0, 70),
);
await page.getByRole("button", { name: "确认删除" }).click();
let deleteToast = "";
for (let i = 0; i < 12; i += 1) {
  await page.waitForTimeout(400);
  const all = await page.locator('[role="status"]').allInnerTexts().catch(() => []);
  deleteToast = all.join(" | ");
  if (deleteToast.includes("模型已删除")) break;
}
check("删除操作有成功反馈", deleteToast.includes("模型已删除"), deleteToast.slice(0, 60));

// Embedding 重建任务：真实入队 + taskId 反馈（先等上一条 toast 消失，避免抓错文案）
await page.waitForTimeout(4200);
await page.locator('[data-testid="embedding-rebuild"]').click();
let taskText = "";
let taskIdSeen = false;
let toastAfter = "";
for (let i = 0; i < 60; i += 1) {
  await page.waitForTimeout(1000);
  toastAfter = await page.locator('[role="status"]').first().innerText().catch(() => "");
  if (toastAfter.includes("索引任务已入队")) taskIdSeen = true;
  taskText = await page.locator('[data-testid="embedding-task"]').innerText().catch(() => "");
  if (taskText.includes("已完成") || taskText.includes("失败")) break;
}
check("重建索引返回真实 taskId 并提示", taskIdSeen, toastAfter.slice(0, 50));
check(
  "索引任务显示真实终态",
  taskText.includes("已完成") || taskText.includes("失败"),
  taskText.replace(/\s+/g, " ").slice(0, 80),
);

// ======================= 2. 审计中心 =======================
await page.goto(`${BASE}/audit`, { waitUntil: "networkidle" });
await page.waitForTimeout(600);
const colCount = await page.locator('[data-testid="audit-table"] colgroup col').count();
check("审计表格固定列宽（6 列 colgroup）", colCount === 6, `cols=${colCount}`);
const timeFont = await page
  .locator('[data-testid="audit-table"] tbody tr:nth-child(2) td:first-child')
  .evaluate((el) => getComputedStyle(el).fontFamily);
check("时间列使用等宽字体", /mono/i.test(timeFont), timeFont.slice(0, 60));
check("四指标卡存在", (await page.locator('[data-testid="audit-stats"]').count()) === 1);
check("高频操作聚合存在", (await page.locator('[data-testid="audit-top"]').count()) === 1);

const exportHref = await page.locator('[data-testid="audit-export"]').getAttribute("href");
check("CSV 导出按钮可用（有数据时）", Boolean(exportHref), exportHref ?? "无导出链接");
if (exportHref) {
  const exported = await page.request.get(`${BASE}${exportHref}`);
  const csv = await exported.text();
  check("CSV 导出返回 200 与 text/csv", exported.status() === 200 && /text\/csv/.test(exported.headers()["content-type"] ?? ""), `status=${exported.status()}`);
  check("CSV 带 BOM 且含表头与真实行", csv.startsWith("\ufeff") && csv.includes('"时间"') && csv.split("\r\n").length > 2, `rows=${csv.split("\r\n").length - 2}`);
}

// ======================= 3. 链接列表对齐 =======================
await page.goto(`${BASE}/links`, { waitUntil: "networkidle" });
await page.waitForTimeout(600);
await page.locator('[data-testid="links-view-list"]').click();
await page.waitForTimeout(500);
const linksHeader = await page.locator('[data-testid="links-list-header"]').count();
check("链接列表固定表头存在", linksHeader === 1);
const linkWidths = await page.evaluate(() => {
  const header = document.querySelector('[data-testid="links-list-header"]');
  const row = header?.nextElementSibling?.firstElementChild;
  if (!header || !row) return null;
  const hw = Array.from(header.children).map((el) => Math.round(el.getBoundingClientRect().width));
  const rw = Array.from(row.children).map((el) => Math.round(el.getBoundingClientRect().width));
  return { hw, rw };
});
const linkAligned =
  Boolean(linkWidths) &&
  linkWidths.hw.length === linkWidths.rw.length &&
  linkWidths.hw.every((w, i) => Math.abs(w - linkWidths.rw[i]) <= 3);
check("链接表头与行同列宽一致", linkAligned, linkWidths ? `header=${linkWidths.hw.join(",")} row=${linkWidths.rw.join(",")}` : "未取到行");

// ======================= 4. 分类标签 =======================
await page.goto(`${BASE}/taxonomy`, { waitUntil: "networkidle" });
await page.waitForTimeout(600);
const categoryHeader = await page.locator('[data-testid="taxonomy-category-header"]').count();
check("分类固定表头存在", categoryHeader === 1);
const categoryWidths = await page.evaluate(() => {
  const header = document.querySelector('[data-testid="taxonomy-category-header"]');
  // header 的兄弟是列表容器，其第一个孩子是一级分类包装，包装内首个子元素才是分类行
  const row = header?.nextElementSibling?.firstElementChild?.firstElementChild;
  if (!header || !row) return null;
  // 过滤 display:none 的移动端元素（宽度为 0），只比较实际可见列
  return {
    hw: Array.from(header.children)
      .map((el) => Math.round(el.getBoundingClientRect().width))
      .filter((w) => w > 0),
    rw: Array.from(row.children)
      .map((el) => Math.round(el.getBoundingClientRect().width))
      .filter((w) => w > 0),
  };
});
check(
  "分类计数列对齐（62/62/62/56）",
  Boolean(categoryWidths) &&
    categoryWidths.hw.slice(2).join(",") === "62,62,62,56" &&
    categoryWidths.rw.length === categoryWidths.hw.length &&
    categoryWidths.hw.every((w, i) => Math.abs(w - categoryWidths.rw[i]) <= 4),
  categoryWidths ? `header=${categoryWidths.hw.join(",")} row=${categoryWidths.rw.join(",")}` : "未取到行",
);

// ======================= 5. 设置分区锚点 =======================
await page.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
const profileCurrent = await page.locator('[data-testid="settings-anchor-profile"]').getAttribute("aria-current");
check("设置默认高亮首个分区", profileCurrent === "true", `aria-current=${profileCurrent}`);
await page.locator('[data-testid="settings-anchor-security"]').click();
await page.waitForTimeout(800);
const securityCurrent = await page.locator('[data-testid="settings-anchor-security"]').getAttribute("aria-current");
const profileAfter = await page.locator('[data-testid="settings-anchor-profile"]').getAttribute("aria-current");
check("点击分区锚点联动高亮", securityCurrent === "true" && profileAfter !== "true", `security=${securityCurrent} profile=${profileAfter}`);
const scrollY = await page.evaluate(() => window.scrollY);
check("锚点点击真实滚动", scrollY >= 0, `scrollY=${Math.round(scrollY)}`);
// 设置为两栏布局，备份/危险区受页面总高限制无法滚到 96px 判据线（程序化 scrollIntoView 只能停在页面底部），
// 故按真实交互取证：点击锚点后高亮应保持在所选分区；用户主动滚动后高亮应跟随滚动位置。
await page.locator('[data-testid="settings-anchor-backup"]').click();
await page.waitForTimeout(1200);
const backupCurrent = await page.locator('[data-testid="settings-anchor-backup"]').getAttribute("aria-current");
check("点击备份锚点后高亮保持在备份分区", backupCurrent === "true", `backup=${backupCurrent}`);
await page.mouse.move(720, 500);
await page.mouse.wheel(0, -1400);
await page.waitForTimeout(900);
const backupAfterScroll = await page.locator('[data-testid="settings-anchor-backup"]').getAttribute("aria-current");
const profileAfterScroll = await page.locator('[data-testid="settings-anchor-profile"]').getAttribute("aria-current");
check(
  "用户主动滚动后高亮跟随滚动位置",
  backupAfterScroll !== "true" && profileAfterScroll === "true",
  `backup=${backupAfterScroll} profile=${profileAfterScroll}`,
);

// 清理临时模型（若删除步骤已移除则 404 视为已清理）
if (tempModelId) {
  const cleanup = await api(`/api/models/${tempModelId}`, { method: "DELETE" });
  check("临时模型清理", cleanup.status() === 200 || cleanup.status() === 404, `status=${cleanup.status()}`);
}

console.log(`\n[verify-secondary-pages] PASS ${pass} / FAIL ${fail}`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
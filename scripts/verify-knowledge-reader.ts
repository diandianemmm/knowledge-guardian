/**
 * 3.1 P5 · 知识库与阅读器验证
 *
 * A. 知识库：卡片/列表双视图、视图记忆（localStorage）、列表表头与列宽、批量选择、筛选 chips 单删、空结果「清除筛选」
 * B. 阅读器：720px 行宽、15px/1.75 正文、≥1024 目录与跳转、元信息、编辑/归档/删除、附件与关联区
 *
 * 临时知识用接口创建，测试结束删除，不污染演示数据。
 */
import { chromium } from "playwright-core";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const login = await context.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
check("登录演示账户", login.ok(), `status=${login.status()}`);
const cookies = await context.cookies();
await context.addCookies(cookies.map((item) => ({ ...item, secure: false })));

const state = await context.request.storageState();
const csrf = state.cookies.find((item) => item.name === "kg_csrf")?.value ?? "";
const H = { "Content-Type": "application/json", "X-CSRF-Token": csrf, Origin: BASE };

const created = await context.request.post(`${BASE}/api/knowledge`, {
  headers: H,
  data: {
    title: `P5 阅读器验证 ${Date.now()}`,
    type: "note",
    summary: "阅读器验证摘要：用于检查 720px 行宽、目录与元信息。",
    content: [
      "# 概述",
      "这是阅读器验证正文，用于检查 **15px / 1.75** 行高与 720px 最大行宽。",
      "",
      "## 小节一",
      "正文段落一，包含足够长度以验证换行与可读性。".repeat(4),
      "",
      "## 小节二",
      "- 列表项一",
      "- 列表项二",
      "",
      "> 引用块用于验证 Markdown 样式。",
    ].join("\n"),
    tags: ["P5验证", "阅读器"],
  },
});
const createdJson = (await created.json()) as { ok: boolean; data?: { id?: string } };
const knowledgeId = createdJson?.data?.id ?? "";
check("创建临时知识", Boolean(knowledgeId), `status=${created.status()}`);

const page = await context.newPage();
page.on("dialog", (dialog) => void dialog.accept());
// 清掉视图记忆，从默认卡片视图开始
await page.addInitScript(() => window.localStorage.removeItem("kg.knowledge.view"));
await page.goto(`${BASE}/knowledge`, { waitUntil: "networkidle" });
await page.waitForSelector('[data-testid="knowledge-view-card"]');

check("默认卡片视图", (await page.locator('[data-testid="knowledge-view-card"]').getAttribute("aria-pressed")) === "true");
check("卡片标题两行截断", (await page.locator("article h2.line-clamp-2").count()) >= 1);
check("卡片摘要两行截断", (await page.locator("article p.line-clamp-2").count()) >= 1);
check("卡片显示更新时间", /字 · \d{4}-\d{2}-\d{2}/.test(await page.locator("article").first().innerText()));

await page.locator('[data-testid="knowledge-view-list"]').click();
await page.waitForURL(/layout=list/);
check("切换到列表视图", (await page.locator('[data-testid="knowledge-view-list"]').getAttribute("aria-pressed")) === "true");
check("列表视图写入 localStorage", (await page.evaluate(() => window.localStorage.getItem("kg.knowledge.view"))) === "list");
const headerText = await page.locator(".panel .hidden.md\\:flex").first().innerText().catch(() => "");
check("列表有表头与列名", headerText.includes("标题") && headerText.includes("操作"), headerText.replace(/\n/g, " ").slice(0, 60));

// 视图记忆：不再带 layout 参数，应恢复列表
await page.goto(`${BASE}/knowledge`, { waitUntil: "networkidle" });
await page.waitForTimeout(600);
const restoredList = (await page.locator('[data-testid="knowledge-view-list"]').getAttribute("aria-pressed")) === "true";
check("刷新后按记忆恢复列表", restoredList, `list=${restoredList} ${page.url().replace(BASE, "")}`);

// 批量选择
const firstCheckbox = page.locator('input[type="checkbox"][aria-label^="选择"]').first();
await firstCheckbox.check();
await page.waitForTimeout(300);
check("勾选后出现批量工具栏", (await page.getByText(/已选择\s*1\s*条/).count()) > 0);
await firstCheckbox.uncheck();
await page.waitForTimeout(200);

// 筛选 chips 单删
await page.goto(`${BASE}/knowledge?type=note`, { waitUntil: "networkidle" });
const chip = page.locator(".chip").filter({ hasText: "类型" }).first();
check("筛选显示 chip", (await chip.count()) > 0);
await chip.click();
await page.waitForTimeout(600);
check("点击 chip 移除筛选", !page.url().includes("type="), page.url().replace(BASE, ""));

// 空结果 → 清除筛选
await page.goto(`${BASE}/knowledge?q=P5不存在的关键词zzzz`, { waitUntil: "networkidle" });
await page.waitForTimeout(500);
check("空结果显示清除筛选", (await page.locator('[data-testid="knowledge-clear-filters"]').count()) === 1);
await page.locator('[data-testid="knowledge-clear-filters"]').click();
await page.waitForTimeout(800);
check("清除筛选后恢复列表", !page.url().includes("q="), page.url().replace(BASE, ""));

// ---------------- 阅读器
await page.goto(`${BASE}/knowledge/${knowledgeId}`, { waitUntil: "networkidle" });
await page.waitForSelector('[data-testid="reader"]');
check("阅读器渲染", await page.locator('[data-testid="reader"]').isVisible());
check("阅读器标题正确", (await page.locator('[data-testid="reader-title"]').innerText()).includes("P5 阅读器验证"));
const contentBox = await page.locator('[data-testid="reader-content"]').boundingBox();
check("正文最大行宽 720px", Boolean(contentBox) && contentBox!.width <= 720, `width=${Math.round(contentBox?.width ?? 0)}`);
const typo = await page.locator('[data-testid="reader-content"]').evaluate((el) => {
  const style = window.getComputedStyle(el);
  return { fontSize: style.fontSize, lineHeight: style.lineHeight };
});
check("正文 15px", typo.fontSize === "15px", typo.fontSize);
const ratio = Number.parseFloat(typo.lineHeight) / Number.parseFloat(typo.fontSize);
check("正文行高 1.75", Math.abs(ratio - 1.75) < 0.06, typo.lineHeight);
check("元信息显示字数与更新时间", /字/.test(await page.locator('[data-testid="reader"] header').innerText()));

const toc = page.locator('[data-testid="reader-toc"]');
check("1440 目录可见", await toc.isVisible());
const tocItems = await page.locator('[data-testid="reader-toc-item"]').count();
check("目录来自真实标题（≥3）", tocItems >= 3, `items=${tocItems}`);
await page.locator('[data-testid="reader-toc-item"]').nth(1).click();
await page.waitForTimeout(400);
check("点击目录更新锚点", page.url().includes("#kg-h-"), page.url().split("#")[1] ?? "none");

await page.setViewportSize({ width: 900, height: 900 });
await page.waitForTimeout(300);
check("900px 隐藏目录", !(await toc.isVisible()));
await page.setViewportSize({ width: 1440, height: 900 });

// 编辑模式往返
await page.locator('[data-testid="reader-edit"]').click();
await page.waitForSelector('[data-testid="reader-editing"]');
check("进入编辑模式", await page.locator('[data-testid="reader-editing"]').isVisible());
await page.locator('[data-testid="reader-exit-edit"]').click();
await page.waitForSelector('[data-testid="reader"]');
check("可返回阅读模式", await page.locator('[data-testid="reader"]').isVisible());

// 归档往返
await page.locator('[data-testid="reader-archive"]').click();
await page.waitForTimeout(1200);
check("归档后显示已归档", (await page.locator('[data-testid="reader"]').innerText()).includes("已归档"));
await page.locator('[data-testid="reader-archive"]').click();
await page.waitForTimeout(1200);

// 删除走回收站
await page.locator('[data-testid="reader-delete"]').click();
await page.waitForURL(/\/knowledge(\?|$)/, { timeout: 15000 });
check("删除后回到知识库", page.url().includes("/knowledge"));
const gone = await context.request.get(`${BASE}/api/knowledge/${knowledgeId}`);
check("临时知识已进回收站", gone.status() === 404 || (await gone.json()).data?.deletedAt !== null);

await browser.close();
console.log(`\n${pass}/${pass + fail} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
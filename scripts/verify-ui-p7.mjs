/**
 * 3.0 · P7 UI 收口验证（真实浏览器）
 * - 知识库快速预览 Drawer（打开/关闭/Esc）
 * - 链接页列表视图（默认列表 + 可切卡片）
 * - 审计中心统计头 + 时间轴分组
 * - 设置页锚点导航
 * - 图谱全屏画布（浏览器支持时验证，否则记 SKIP）
 */
import { chromium } from "playwright-core";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE = "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";

let pass = 0;
let fail = 0;
let skip = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const recordSkip = (name, reason) => {
  skip += 1;
  console.log(`SKIP  ${name} — ${reason}`);
};

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const login = await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: EMAIL, password: PASSWORD },
});
check("登录成功", login.ok(), `status=${login.status()}`);

const page = await context.newPage();

// 1) 知识快速预览 Drawer
await page.goto(`${BASE}/knowledge`, { waitUntil: "networkidle" });
const previewBtn = page.locator('[data-testid="knowledge-preview"]').first();
if ((await previewBtn.count()) > 0) {
  await previewBtn.click();
  const drawer = page.locator('[role="dialog"]');
  await drawer.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
  check("点击预览打开 Drawer", await drawer.isVisible());
  const drawerText = (await drawer.innerText().catch(() => "")) || "";
  check("Drawer 显示标题与正文区域", drawerText.length > 20, `len=${drawerText.length}`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  check("Esc 可关闭 Drawer", !(await drawer.isVisible().catch(() => false)));
} else {
  check("知识库存在预览入口", false, "没有找到 data-testid='knowledge-preview' 的按钮");
}

// 2) 链接列表视图
await page.goto(`${BASE}/links`, { waitUntil: "networkidle" });
const listPressed = await page.locator('[data-testid="links-view-list"]').first().getAttribute("aria-pressed");
check("链接页默认列表视图", listPressed === "true", `aria-pressed=${listPressed}`);
// P7 起列表内层为固定表头 + 行容器，行选择器随结构更新
const rowCount = await page.locator("div.panel .divide-y > div").count();
check("列表渲染出链接行", rowCount > 0, `rows=${rowCount}`);
await page.locator('[data-testid="links-view-card"]').first().click();
await page.waitForTimeout(200);
const cardVisible = await page.locator("article.panel").count();
check("可切换回卡片视图", cardVisible > 0, `cards=${cardVisible}`);

// 3) 审计统计头与时间轴
await page.goto(`${BASE}/audit`, { waitUntil: "networkidle" });
check("审计显示统计头", await page.locator('[data-testid="audit-stats"]').isVisible());
const hasTimeline = await page.locator("tbody tr td[colspan='6']").count();
check("审计按日期分组（时间轴）", hasTimeline > 0, `groups=${hasTimeline}`);
const hasTop = await page.locator('[data-testid="audit-top"]').count();
check("审计显示高频操作聚合", hasTop > 0, `count=${hasTop}`);

// 4) 设置锚点
await page.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
await page.locator('a[href="#appearance"]').first().click();
await page.waitForTimeout(400);
check("设置锚点跳转", (await page.url()).endsWith("#appearance"), page.url().slice(-20));
check("锚点目标可见", await page.locator("#appearance").isVisible());

// 5) 图谱全屏
await page.goto(`${BASE}/graph`, { waitUntil: "networkidle" });
const fsBtn = page.locator('[data-testid="graph-fullscreen"]').first();
if ((await fsBtn.count()) > 0) {
  await fsBtn.click();
  await page.waitForTimeout(500);
  const inFullscreen = await page.evaluate(() => Boolean(document.fullscreenElement));
  if (inFullscreen) {
    check("点击进入全屏画布", true);
    await page.keyboard.press("Escape").catch(() => {});
  } else {
    recordSkip("点击进入全屏画布", "headless Chrome 拒绝 requestFullscreen，未取得全屏证据");
  }
} else {
  check("图谱全屏按钮存在", false);
}

await context.close();
await browser.close();
console.log(`\n结果：${pass} 通过，${fail} 失败，${skip} 跳过`);
process.exit(fail === 0 ? 0 : 1);
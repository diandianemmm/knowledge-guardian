/**
 * 3.1 P3 · 驾驶舱验证（真实浏览器 + 真实接口）
 *
 * 覆盖：
 * 1) 页面渲染的 KPI / 增长图 / AI 状态 / 最近访问 / 推荐 与 /api/dashboard 返回一致，且与 Prisma 直接计数一致
 * 2) 7 / 30 / 90 天范围切换后的数据随窗口真实变化
 * 3) 空数据账号：显示引导空态而不是 0 值图表或假推荐
 * 4) 1440 首屏可见增长图、无横向溢出；顶栏 AI 状态点为真实可用性
 */
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";
import { promises as fs } from "node:fs";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE = "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";

const prisma = new PrismaClient();
let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });

// ------------------------------------------------------------------ 演示账户
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const login = await context.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
check("登录演示账户", login.ok(), `status=${login.status()}`);
const loginJson = await login.json();
const demoUserId = loginJson?.data?.id ?? "";

const cookies = await context.cookies();
await context.addCookies(cookies.map((item) => ({ ...item, secure: false })));

const api30 = await (await context.request.get(`${BASE}/api/dashboard?range=30`)).json();
const stats30 = api30?.data ?? {};
check("统计接口返回 30 天数据", api30?.ok === true && stats30.range === 30, `kpis=${stats30?.kpis?.length}`);
check("指标卡为 4 张（知识/链接/记忆/向量）", stats30?.kpis?.length === 4, (stats30?.kpis ?? []).map((k) => k.key).join(","));

const dbKnowledge = await prisma.knowledge.count({ where: { userId: demoUserId, deletedAt: null } });
const apiKnowledge = stats30?.kpis?.find((k) => k.key === "knowledge")?.value;
check("知识总量 = Prisma 真实计数", apiKnowledge === dbKnowledge, `api=${apiKnowledge} db=${dbKnowledge}`);

const page = await context.newPage();
const response = await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
check("驾驶舱页面可访问", response?.status() === 200, `status=${response?.status()}`);
await page.waitForSelector('[data-testid="dash-header"]');

check("标题区可见", await page.locator('[data-testid="dash-header"]').isVisible());
const rangeButtons = page.locator('[data-testid^="dash-range-"]');
check("时间范围 3 个档位", (await rangeButtons.count()) === 3);
check(
  "默认 30 天为当前档",
  (await page.locator('[data-testid="dash-range-30"]').getAttribute("aria-current")) === "true",
);
check("页面标题含「30 天」", (await page.locator('[data-testid="dash-subtitle"]').innerText()).includes("统计窗口 30 天"));

const kpiCards = page.locator('[data-testid^="dash-kpi-"]');
check("页面渲染 4 张指标卡", (await kpiCards.count()) === 4);
const pageKnowledge = await page.locator('[data-testid="dash-kpi-knowledge"]').getAttribute("data-value");
check("知识卡数字与接口一致", Number(pageKnowledge) === apiKnowledge, `page=${pageKnowledge} api=${apiKnowledge}`);

const sparklines = await page.locator('[data-testid^="dash-kpi-"] svg[role="img"]').count();
check("每张指标卡都有 sparkline", sparklines === 4, `count=${sparklines}`);

const growthChart = page.locator('[data-testid="dash-growth-chart"]');
const hasChart = (await growthChart.count()) > 0;
check("有数据时渲染增长面积图", hasChart || dbKnowledge === 0, `hasChart=${hasChart} db=${dbKnowledge}`);
if (hasChart) {
  const chartTotal = Number(await growthChart.getAttribute("data-total"));
  check("增长图总量与接口一致", chartTotal === stats30?.growth?.total, `chart=${chartTotal} api=${stats30?.growth?.total}`);
  const stopOpacity = await growthChart.locator("linearGradient stop").first().getAttribute("stop-opacity");
  check("面积渐变透明度 ≤12%", Number(stopOpacity) <= 0.12, `stop-opacity=${stopOpacity}`);
  const dashed = await growthChart.locator('line[stroke-dasharray]').count();
  check("栅格为虚线", dashed >= 1, `dashedLines=${dashed}`);
  const paths = await growthChart.locator("path").count();
  check("折线与面积两条路径", paths >= 2, `paths=${paths}`);
}
const growthHint = await page.locator('[data-testid="dash-growth"]').innerText();
check(
  "增长卡展示窗口新增与起点",
  growthHint.includes(`新增 ${stats30?.growth?.added} 条`) && growthHint.includes(`窗口起点 ${stats30?.growth?.base} 条`),
);

const aiPanelText = await page.locator('[data-testid="dash-ai"]').innerText();
check(
  "AI 可用性文案来自真实模型数",
  stats30?.ai?.total === 0
    ? aiPanelText.includes("尚未配置模型")
    : aiPanelText.includes(`${stats30?.ai?.connected}/${stats30?.ai?.total} 个模型可用`),
  `connected=${stats30?.ai?.connected}/${stats30?.ai?.total}`,
);
if (stats30?.ai?.total > 0) {
  const firstModel = stats30.ai.models[0];
  check("展示真实模型名称", aiPanelText.includes(firstModel.name), firstModel.name);
  check(
    "模型状态徽标与状态一致",
    aiPanelText.includes(
      firstModel.status === "connected" ? "已连接" : firstModel.status === "failed" ? "连接失败" : "待验证",
    ),
  );
}
const lastCallText = await page.locator('[data-testid="dash-ai-lastcall"]').innerText();
check(
  "最近调用与接口一致",
  stats30?.ai?.lastCall
    ? lastCallText.includes(`${stats30.ai.lastCall.latencyMs}ms`)
    : lastCallText.includes("尚无调用记录"),
  lastCallText.trim(),
);
const indexText = await page.locator('[data-testid="dash-ai-index"]').innerText();
check(
  "索引分块/向量数字真实",
  indexText.includes(`${stats30?.ai?.index?.chunkCount} 分块`) && indexText.includes(`${stats30?.ai?.index?.embeddedCount} 向量`),
);

const recentItems = page.locator('[data-testid="dash-recent-item"]');
const recentCount = await recentItems.count();
check("最近访问条目数与接口一致", recentCount === (stats30?.recent?.length ?? 0), `page=${recentCount} api=${stats30?.recent?.length}`);
if (recentCount > 0) {
  const firstTitle = (await recentItems.first().innerText()).trim();
  check("最近访问首条与接口一致", firstTitle.includes(stats30.recent[0].title), stats30.recent[0].title);
}

const recoItems = page.locator('[data-testid="dash-reco-item"]');
const recoCount = await recoItems.count();
check(
  "推荐条目数与接口一致",
  recoCount === (stats30?.recommendations?.items?.length ?? 0),
  `page=${recoCount} api=${stats30?.recommendations?.items?.length}`,
);
if (recoCount > 0) {
  const recoText = await page.locator('[data-testid="dash-reco"]').innerText();
  check("推荐展示检索模式", /关键词检索|关键词 \+ 向量混合|向量检索|短词降级检索/.test(recoText));
  check("推荐展示来源标注", recoText.includes("来源") && (recoText.includes("关键词") || recoText.includes("向量")));
  check(
    "推荐底部计数与接口一致",
    recoText.includes(`关键词 ${stats30.recommendations.counts.keyword}`) &&
      recoText.includes(`向量 ${stats30.recommendations.counts.vector}`),
  );
}

const topbar = page.locator('[data-testid="topbar-ai-status"]');
check("顶栏 AI 状态点可见", await topbar.isVisible());
const topbarText = (await topbar.innerText()).trim();
check(
  "顶栏 AI 状态与真实可用性一致",
  stats30.ai.connected > 0
    ? topbarText.includes(`AI ${stats30.ai.connected}/${stats30.ai.total}`)
    : topbarText.includes("AI 待验证") || topbarText.includes("AI 未配置"),
  topbarText,
);

const box = await page.locator('[data-testid="dash-growth-chart"]').boundingBox();
check("1440 首屏可见增长图", Boolean(box) && box.y + box.height <= 900, box ? `bottom=${Math.round(box.y + box.height)}` : "no box");
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check("1440 无横向溢出", overflow <= 0, `overflow=${overflow}`);

// ------------------------------------------------------------------ 范围切换
async function checkRange(days) {
  // App Router 是客户端路由，不会触发新的 load 事件；以「标题已随范围更新」作为切换完成信号，
  // URL 在渲染完成后同步断言（软导航期间读取 location 的等待会被导航打断，不作为唯一信号）。
  let switched = false;
  for (let attempt = 0; attempt < 3 && !switched; attempt += 1) {
    await page.locator(`[data-testid="dash-range-${days}"]`).click();
    try {
      await page.waitForFunction(
        (d) => document.querySelector('[data-testid="dash-subtitle"]')?.innerText.includes(`统计窗口 ${d} 天`),
        days,
        { timeout: 8000 },
      );
      switched = true;
    } catch {
      await page.waitForTimeout(300);
    }
  }
  check(`切换到 ${days} 天：标题更新`, switched);
  check(`切换到 ${days} 天：URL 生效`, page.url().includes(`range=${days}`), page.url());
  await page.waitForLoadState("networkidle");
  const api = await (await context.request.get(`${BASE}/api/dashboard?range=${days}`)).json();
  const stats = api.data;
  const value = Number(await page.locator('[data-testid="dash-kpi-knowledge"]').getAttribute("data-value"));
  const expected = stats.kpis.find((k) => k.key === "knowledge").value;
  check(`切换到 ${days} 天：接口范围正确`, stats.range === days);
  check(`切换到 ${days} 天：知识卡与接口一致`, value === expected, `page=${value} api=${expected}`);
  const chart = page.locator('[data-testid="dash-growth-chart"]');
  if ((await chart.count()) > 0) {
    check(`切换到 ${days} 天：增长图总量一致`, Number(await chart.getAttribute("data-total")) === stats.growth.total);
  }
  const range3 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`切换到 ${days} 天：无横向溢出`, range3 <= 0, `overflow=${range3}`);
  return stats;
}
const stats7 = await checkRange(7);
check("7 天窗口新增 ≤ 30 天新增", stats7.growth.added <= stats30.growth.added, `${stats7.growth.added} <= ${stats30.growth.added}`);
const stats90 = await checkRange(90);
check("90 天累计总量 = 当前知识总量", stats90.growth.total === stats90.growth.base + stats90.growth.added, `${stats90.growth.base}+${stats90.growth.added}=${stats90.growth.total}`);
check("90 天新增 ≥ 30 天新增", stats90.growth.added >= stats30.growth.added, `${stats90.growth.added} >= ${stats30.growth.added}`);

// ------------------------------------------------------------------ 错误态组件
const errorFile = path.join(process.cwd(), "src", "app", "(app)", "dashboard", "error.tsx");
const loadingFile = path.join(process.cwd(), "src", "app", "(app)", "dashboard", "loading.tsx");
check("存在错误边界 error.tsx", await fs.stat(errorFile).then(() => true).catch(() => false));
check("存在加载骨架 loading.tsx", await fs.stat(loadingFile).then(() => true).catch(() => false));

// ------------------------------------------------------------------ 空数据账号
const stamp = Date.now();
const emptyEmail = `dash-empty-${stamp}@kg.local`;
const emptyPassword = "DashboardEmpty#2026";
const emptyContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const register = await emptyContext.request.post(`${BASE}/api/auth/register`, {
  data: { email: emptyEmail, name: "空态验证用户", password: emptyPassword },
});
check("注册空数据临时账户", register.ok(), `status=${register.status()}`);
const emptyUserId = (await register.json())?.data?.user?.id ?? "";

const emptyPage = await emptyContext.newPage();
const emptyResp = await emptyPage.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
check("空账户驾驶舱可访问", emptyResp?.status() === 200);
await emptyPage.waitForSelector('[data-testid="dash-header"]');
check("空账户展示增长图空态引导", await emptyPage.locator('[data-testid="dash-growth-empty"]').isVisible());
check("空账户不渲染 0 值图表", (await emptyPage.locator('[data-testid="dash-growth-chart"]').count()) === 0);
check("空账户最近访问为空态", await emptyPage.locator('[data-testid="dash-recent-empty"]').isVisible());
check("空账户推荐为空态", await emptyPage.locator('[data-testid="dash-reco-empty"]').isVisible());
check(
  "空账户知识指标为 0",
  Number(await emptyPage.locator('[data-testid="dash-kpi-knowledge"]').getAttribute("data-value")) === 0,
);
const emptyRangeText = await emptyPage.locator('[data-testid="dash-range-30"]').getAttribute("aria-current");
check("空账户默认 30 天档为当前档", emptyRangeText === "true");
const emptyOverflow = await emptyPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check("空账户 1440 无横向溢出", emptyOverflow <= 0, `overflow=${emptyOverflow}`);

// 清理临时账户（级联删除知识与设置）
if (emptyUserId) {
  await prisma.user.delete({ where: { id: emptyUserId } }).catch(() => {});
  const left = await prisma.user.count({ where: { id: emptyUserId } });
  check("清理临时账户", left === 0);
}

await page.screenshot({ path: path.join(process.cwd(), "test-results", "p3-dashboard-1440.png"), fullPage: false });
await emptyPage.screenshot({ path: path.join(process.cwd(), "test-results", "p3-dashboard-empty-1440.png"), fullPage: false });

await browser.close();
await prisma.$disconnect();

console.log(`\n${pass}/${pass + fail} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
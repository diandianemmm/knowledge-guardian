/**
 * 3.1 P0 · Visual MAX 基线固化
 * 14 页 × 5 档宽度（1920/1440/1024/768/390）= 70 张截图 + 70 份 DOM 快照 + 溢出检测，
 * 输出 docs/P0-BASELINE-3.1.md 与 test-results/p0-baseline/。
 */
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";
import { promises as fs } from "node:fs";
import path from "node:path";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";
const OUT = process.env.P0_OUT || "test-results/p0-baseline";
const DOC = process.env.P0_DOC || "docs/P0-BASELINE-3.1.md";
const WIDTHS = [
  { w: 1920, h: 1080 },
  { w: 1440, h: 900 },
  { w: 1024, h: 768 },
  { w: 768, h: 1024 },
  { w: 390, h: 844 },
];

const prisma = new PrismaClient();
const sample = await prisma.knowledge.findFirst({
  where: { user: { email: "demo@kg.local" }, deletedAt: null },
  select: { id: true },
});
await prisma.$disconnect();

const pages = [
  { path: "/dashboard", slug: "dashboard", auth: true },
  { path: "/knowledge", slug: "knowledge", auth: true },
  { path: `/knowledge/${sample?.id ?? "missing"}`, slug: "knowledge-detail", auth: true },
  { path: "/ai", slug: "ai", auth: true },
  { path: "/ai/models", slug: "ai-models", auth: true },
  { path: "/graph", slug: "graph", auth: true },
  { path: "/memories", slug: "memories", auth: true },
  { path: "/links", slug: "links", auth: true },
  { path: "/taxonomy", slug: "taxonomy", auth: true },
  { path: "/audit", slug: "audit", auth: true },
  { path: "/settings", slug: "settings", auth: true },
  { path: "/login", slug: "login", auth: false },
  { path: "/register", slug: "register", auth: false },
  { path: "/", slug: "root", auth: true },
  // 3.2.1 A3：官网与下载中心纳入矩阵（公开页，无需登录）
  { path: "/site", slug: "site", auth: false },
  { path: "/site/downloads", slug: "site-downloads", auth: false },
];

await fs.mkdir(path.join(OUT, "shots"), { recursive: true });
await fs.mkdir(path.join(OUT, "dom"), { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME });

const authContext = await browser.newContext();
await authContext.request.post(`${BASE}/api/auth/login`, {
  data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
});
const cookies = await authContext.cookies();
await authContext.addCookies(cookies.map((c) => ({ ...c, secure: false })));

const anonContext = await browser.newContext();

const results = [];
let shots = 0;
let overflowCount = 0;

for (const meta of pages) {
  for (const { w, h } of WIDTHS) {
    const ctx = meta.auth ? authContext : anonContext;
    const page = await ctx.newPage();
    await page.setViewportSize({ width: w, height: h });
    let status = "ok";
    try {
      await page.goto(`${BASE}${meta.path}`, { waitUntil: "networkidle", timeout: 45_000 });
      await page.waitForTimeout(400);
      const metrics = await page.evaluate(() => {
        const headings = [...document.querySelectorAll("h1,h2,h3")].map((el) => ({
          tag: el.tagName,
          text: (el.textContent || "").trim().slice(0, 60),
        }));
        return {
          url: location.pathname,
          title: document.title,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          scrollHeight: document.documentElement.scrollHeight,
          main: Boolean(document.querySelector("main")),
          navs: [...document.querySelectorAll("nav")].map((n) => n.getAttribute("aria-label") || ""),
          headings,
          buttons: document.querySelectorAll("button").length,
          links: document.querySelectorAll("a").length,
        };
      });
      const overflow = metrics.scrollWidth > metrics.innerWidth + 1;
      if (overflow) overflowCount += 1;
      const name = `${meta.slug}-${w}`;
      await page.screenshot({ path: path.join(OUT, "shots", `${name}.png`), fullPage: false });
      shots += 1;
      await fs.writeFile(
        path.join(OUT, "dom", `${name}.json`),
        JSON.stringify(metrics, null, 2),
        "utf8",
      );
      results.push({ ...meta, width: w, ...metrics, overflow, status });
    } catch (error) {
      status = String(error?.message ?? error).slice(0, 120);
      results.push({ ...meta, width: w, overflow: false, status });
      console.log(`ERR ${meta.slug}@${w}: ${status}`);
    } finally {
      await page.close();
    }
  }
}

await browser.close();

const total = pages.length * WIDTHS.length;
const lines = [];
lines.push("# Knowledge Guardian 3.1 · 基线固化报告（自动生成）");
lines.push("");
lines.push(`生成时间：${new Date().toISOString()}　脚本：\`scripts/p0-baseline.mjs\`　服务：${BASE}`);
lines.push("");
lines.push("## 一、总览");
lines.push("");
lines.push(`- 页面 ${pages.length} 个 × 宽度 ${WIDTHS.length} 档 = **${total}** 组截图，实拍 **${shots}** 张`);
lines.push(`- 横向溢出：**${overflowCount}** 处（判定 scrollWidth > innerWidth + 1）`);
lines.push(`- 页面加载失败：**${results.filter((r) => r.status !== "ok").length}** 个`);
lines.push("");
lines.push("## 二、溢出矩阵（0 = 正常）");
lines.push("");
lines.push(`| 页面 | ${WIDTHS.map((x) => x.w).join(" | ")} |`);
lines.push(`| --- | ${WIDTHS.map(() => "---").join(" | ")} |`);
for (const meta of pages) {
  const cells = WIDTHS.map(({ w }) => {
    const row = results.find((r) => r.slug === meta.slug && r.width === w);
    if (!row) return "—";
    if (row.status !== "ok") return "ERR";
    return row.overflow ? `溢出 ${row.scrollWidth - row.innerWidth}px` : "0";
  });
  lines.push(`| ${meta.slug} | ${cells.join(" | ")} |`);
}
lines.push("");
lines.push("## 三、DOM 基线（1440 档）");
lines.push("");
lines.push("| 页面 | 实际路径 | h1 | 标题数 | button | link | nav | main | 内容高 |");
lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const meta of pages) {
  const row = results.find((r) => r.slug === meta.slug && r.width === 1440);
  if (!row || row.status !== "ok") {
    lines.push(`| ${meta.slug} | — | — | — | — | — | — | — | — |`);
    continue;
  }
  const h1 = row.headings.find((h) => h.tag === "H1")?.text ?? "";
  lines.push(
    `| ${meta.slug} | ${row.url} | ${h1.replace(/\|/g, "\\|").slice(0, 30)} | ${row.headings.length} | ${row.buttons} | ${row.links} | ${row.navs.join("/")} | ${row.main ? "有" : "无"} | ${row.scrollHeight} |`,
  );
}
lines.push("");
lines.push("## 四、缺陷与说明（如实）");
lines.push("");
if (overflowCount === 0 && results.every((r) => r.status === "ok")) {
  lines.push("- 本轮 70 组加载全部成功，横向溢出 0 处；可作为 3.1 视觉改造的对照基线。");
} else {
  for (const row of results.filter((r) => r.status !== "ok" || r.overflow)) {
    lines.push(`- \`${row.slug}@${row.width}\`：${row.status !== "ok" ? row.status : `溢出 ${row.scrollWidth - row.innerWidth}px`}`);
  }
}
lines.push("- `/` 为入口重定向（最终落在 /dashboard），保留用于确认跳转链路。");
lines.push("- `/login`、`/register` 使用未登录上下文拍摄；其余页面使用演示账户。");
lines.push(`- 截图目录：\`${OUT}/shots/<slug>-<width>.png\`；DOM 快照：\`${OUT}/dom/<slug>-<width>.json\`。`);
lines.push("");
lines.push("## 五、用途");
lines.push("");
lines.push("本报告是 3.1 Visual MAX 改造的「改造前」证据：P1 起每阶段结束后按同一矩阵重拍，与本文逐项对照，确认无回退、无新增溢出。");
lines.push("");

await fs.writeFile(DOC, lines.join("\n"), "utf8");
await fs.writeFile(path.join(OUT, "summary.json"), JSON.stringify(results, null, 2), "utf8");

console.log(`[p0-baseline] pages=${pages.length} widths=${WIDTHS.length} shots=${shots} overflow=${overflowCount} errors=${results.filter((r) => r.status !== "ok").length}`);
process.exit(overflowCount === 0 && results.every((r) => r.status === "ok") ? 0 : 1);
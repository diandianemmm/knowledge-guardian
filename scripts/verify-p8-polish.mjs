/**
 * 3.1 · P8 全局收敛验收
 *
 * 1) 静态：应用级骨架/错误边界文件、骨架类、空态覆盖、reduced-motion 规则、裸 hex 上限；
 * 2) 运行时：页面切换 180ms、侧栏折叠 220ms、reduced-motion 下动画被压到近 0、软导航重新触发页面动画；
 * 3) 空态：审计无记录时给出明确说明而不是空白表。
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const BASE = "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const ROOT = process.cwd();

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

// ---------------- 静态检查 ----------------
const loading = await fs.readFile(path.join(ROOT, "src/app/(app)/loading.tsx"), "utf8").catch(() => "");
const errorBoundary = await fs.readFile(path.join(ROOT, "src/app/(app)/error.tsx"), "utf8").catch(() => "");
const globals = await fs.readFile(path.join(ROOT, "src/app/globals.css"), "utf8");

check("应用级骨架 loading.tsx 存在", loading.includes("skeleton") && loading.includes("aria-busy"));
check("骨架覆盖列表与图表两类", loading.includes("space-y-2.5") && loading.includes("h-[180px]"));
check(
  "应用级错误边界 error.tsx 存在",
  errorBoundary.includes('role="alert"') && errorBoundary.includes("重新加载") && errorBoundary.includes("app-error"),
);
check("骨架类 .skeleton 定义存在", /\.skeleton\s*\{/.test(globals));
check("reduced-motion 全局压制规则存在", /prefers-reduced-motion:\s*reduce/.test(globals));
check("页面过渡 180ms 规则存在", /animation:\s*fadeUp 180ms/.test(globals));

const emptyStateFiles = [
  "src/components/knowledge/knowledge-workspace.tsx",
  "src/components/links/links-workspace.tsx",
  "src/components/taxonomy/taxonomy-workspace.tsx",
  "src/components/memories/memory-workspace.tsx",
  "src/components/graph/graph-canvas.tsx",
  "src/components/ai/model-manager.tsx",
  "src/app/(app)/audit/page.tsx",
];
const emptyCoverage = [];
for (const file of emptyStateFiles) {
  const source = await fs.readFile(path.join(ROOT, file), "utf8").catch(() => "");
  emptyCoverage.push(source.includes("EmptyState") ? file : `${file}(缺失)`);
}
check("七类列表/数据页均有空态", emptyCoverage.every((item) => !item.includes("缺失")), emptyCoverage.join(" | "));

// 裸 hex 静态上限（P8 收敛后应为 205 左右，阈值留 5 处余量）
const hexFiles = [];
const walk = async (dir) => {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (/\.(tsx|ts)$/.test(entry.name)) hexFiles.push(full);
  }
};
await walk(path.join(ROOT, "src"));
let hexCount = 0;
for (const file of hexFiles) {
  const source = await fs.readFile(file, "utf8");
  hexCount += (source.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).length;
}
check("裸 hex 已收敛到阈值内（≤210）", hexCount <= 210, `hex=${hexCount}`);

// ---------------- 运行时检查 ----------------
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
const loginRes = await page.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
if (!loginRes.ok()) {
  console.error(`[verify-p8-polish] 登录失败 status=${loginRes.status()}：请用 ALLOW_RATE_LIMIT_BYPASS=true 重启后重跑。`);
  process.exit(2);
}
await context.addCookies((await context.cookies()).map((c) => ({ ...c, secure: false })));

await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
await page.waitForTimeout(400);

const mainAnim = await page.evaluate(() => {
  const main = document.querySelector("main");
  if (!main) return null;
  const style = getComputedStyle(main);
  return { name: style.animationName, duration: style.animationDuration, className: main.className };
});
check(
  "页面切换过渡 180ms",
  Boolean(mainAnim) && mainAnim.duration === "0.18s" && /fadeUp/.test(mainAnim.name),
  mainAnim ? `${mainAnim.name} ${mainAnim.duration}` : "未找到 main",
);

const asideAnim = await page.evaluate(() => {
  const aside = document.querySelector("aside");
  if (!aside) return null;
  const style = getComputedStyle(aside);
  return { duration: style.transitionDuration, property: style.transitionProperty };
});
check(
  "侧栏折叠 220ms",
  Boolean(asideAnim) && asideAnim.duration.includes("0.22s"),
  asideAnim ? `${asideAnim.property} ${asideAnim.duration}` : "未找到 aside",
);

// 软导航后 main 重新挂载并播放动画（key=pathname）
await page.evaluate(() => {
  const main = document.querySelector("main");
  if (main) main.dataset.p8Mark = "before";
});
await page.locator('a[href="/knowledge"]').first().click();
await page.waitForTimeout(700);
const afterNav = await page.evaluate(() => {
  const main = document.querySelector("main");
  return { mark: main?.dataset?.p8Mark ?? "", duration: main ? getComputedStyle(main).animationDuration : "" };
});
check(
  "软导航重新触发页面动画",
  afterNav.mark !== "before" && afterNav.duration === "0.18s",
  `mark=${afterNav.mark || "(新节点)"} duration=${afterNav.duration}`,
);

// reduced-motion：动画被压到近 0
const reduced = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const reducedPage = await reduced.newPage();
await reduced.addCookies((await context.cookies()).map((c) => ({ ...c, secure: false })));
await reducedPage.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
const reducedAnim = await reducedPage.evaluate(() => {
  const main = document.querySelector("main");
  return main ? getComputedStyle(main).animationDuration : "";
});
const reducedSeconds = reducedAnim.endsWith("ms")
  ? Number.parseFloat(reducedAnim) / 1000
  : Number.parseFloat(reducedAnim);
check(
  "reduced-motion 下页面动画压到近 0（<0.05s）",
  Number.isFinite(reducedSeconds) && reducedSeconds < 0.05,
  `duration=${reducedAnim}`,
);
await reduced.close();

// 空态：审计无记录时给出说明
await page.goto(`${BASE}/audit?group=model&result=failure&page=99`, { waitUntil: "networkidle" });
await page.waitForTimeout(500);
const auditBody = await page.locator("main").innerText();
check(
  "审计空态给出明确说明",
  auditBody.includes("没有符合条件的审计记录") && !/^\s*$/.test(auditBody),
  auditBody.split("\n").filter(Boolean).slice(-2).join(" / ").slice(0, 60),
);

console.log(`\n[verify-p8-polish] PASS ${pass} / FAIL ${fail}`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
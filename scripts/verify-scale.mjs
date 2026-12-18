/**
 * 3.2 · P10.3 规模与性能实测
 *
 * 覆盖：
 *  1) 图谱 300 / 1000 / 5000 节点：首屏渲染耗时、全量渲染耗时、拖拽帧率（rAF 采样）
 *  2) ≥300 节点按分类聚簇折叠 / 展开（真实节点数变化）
 *  3) 知识列表深页：offset（page=500）与 cursor 键集分页的 P95，以及 50 页 cursor 链无重复
 *  4) 驾驶舱聚合：1 万条基线下冷启动（写操作失效缓存后）与缓存命中 P95
 *  5) 检索 LIKE 兜底超时保护（1.5s 闸门）与降级标注
 *  6) 列表 UI「下一页」真实携带 cursor；非法 cursor 回退首页
 *
 * 前置：node scripts/perf-seed.mjs（perf@kg.local / 10,000 条）；
 *      服务需带 ALLOW_RATE_LIMIT_BYPASS=true 启动（本脚本多次登录/写入）。
 * 用法：node scripts/verify-scale.mjs [BASE_URL]
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.argv[2] ?? "http://127.0.0.1:3101";
const EMAIL = "perf@kg.local";
const PASSWORD = "PerfKnowledge#2026";
const NODE_SELECTOR = '[data-testid="graph-canvas"] g.cursor-pointer';

const prisma = new PrismaClient();
let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const pct = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[index]);
};

const user = await prisma.user.findFirst({ where: { email: EMAIL } });
if (!user) {
  console.error("未找到性能样本账户，请先运行 node scripts/perf-seed.mjs");
  await prisma.$disconnect();
  process.exit(1);
}
const datasetTotal = await prisma.knowledge.count({ where: { userId: user.id, deletedAt: null } });
console.log(`样本库：${datasetTotal} 条知识（${EMAIL}）`);

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const createdIds = [];
const graphRuns = [];
const report = { generatedAt: new Date().toISOString(), base: BASE, dataset: { user: EMAIL, knowledge: datasetTotal } };

try {
  const login = await context.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
  check("性能账户登录", login.status() === 200, `status=${login.status()}`);
  if (login.status() !== 200) throw new Error("登录失败，终止取证");
  const cookies = await context.cookies();
  await context.addCookies(cookies.map((item) => ({ ...item, secure: false })));
  const csrf = cookies.find((item) => item.name === "kg_csrf")?.value ?? "";
  const headers = { "X-CSRF-Token": csrf, Origin: BASE, "Content-Type": "application/json" };

  const page = await context.newPage();

  // ============ 1. 图谱规模：300 / 1000 / 5000 ============
  for (const limit of [300, 1000, 5000]) {
    const url = `${BASE}/graph?nodes=${limit}`;
    const started = performance.now();
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="graph-canvas"]', { timeout: 60_000 });
    const firstPaintMs = Math.round(performance.now() - started);

    // 增量渲染：轮询节点数直到连续 3 次不变（渲染预算已追平）
    let stable = 0;
    let last = -1;
    let nodeCount = 0;
    const fullStart = performance.now();
    for (let i = 0; i < 200; i += 1) {
      nodeCount = await page.locator(NODE_SELECTOR).count();
      if (nodeCount === last) stable += 1;
      else stable = 0;
      last = nodeCount;
      if (stable >= 3 && nodeCount > 0) break;
      await page.waitForTimeout(60);
    }
    const fullRenderMs = Math.round(performance.now() - fullStart);

    // 拖拽帧率：rAF 采样 1.2s，期间真实拖动画布
    const box = await page.locator('[data-testid="graph-canvas"]').boundingBox();
    let fps = 0;
    if (box) {
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      const sample = page.evaluate(
        () =>
          new Promise((resolve) => {
            const start = performance.now();
            let frames = 0;
            const loop = () => {
              frames += 1;
              if (performance.now() - start < 1200) requestAnimationFrame(loop);
              else resolve(frames / ((performance.now() - start) / 1000));
            };
            requestAnimationFrame(loop);
          }),
      );
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      for (let i = 0; i < 24; i += 1) {
        await page.mouse.move(cx + i * 6, cy + i * 3);
        await page.waitForTimeout(45);
      }
      await page.mouse.up();
      fps = Math.round(await sample);
    }

    const degrade = await page.locator('[data-testid="graph-degrade"]').count();
    graphRuns.push({ limit, firstPaintMs, fullRenderMs, nodeCount, fps, degrade: degrade > 0 });
    console.log(
      `  图谱 nodes=${limit}: 首屏 ${firstPaintMs}ms / 全量 ${fullRenderMs}ms / 渲染节点 ${nodeCount} / ${fps}fps`,
    );
    check(`图谱 ?nodes=${limit} 首屏 ≤ 8000ms`, firstPaintMs <= 8000, `${firstPaintMs}ms`);
    check(`图谱 ?nodes=${limit} 渲染出节点`, nodeCount > 0, `${nodeCount} 个`);
    if (limit >= 300) {
      check(`图谱 ${limit} 节点出现降级横幅`, degrade > 0);
      check(`图谱 ${limit} 节点拖拽帧率 ≥ 45fps`, fps >= 45, `${fps}fps`);
    }
  }

  // ============ 2. 分类聚簇折叠 / 展开（5000 节点档）============
  await page.goto(`${BASE}/graph?nodes=5000`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="graph-cluster-toggle"]', { timeout: 60_000 });
  await page.waitForTimeout(1200);
  const collapsedCount = await page.locator(NODE_SELECTOR).count();
  const toggleText = (await page.locator('[data-testid="graph-cluster-toggle"]').innerText()).trim();
  check("≥300 节点默认折叠为分类簇", collapsedCount < 300, `折叠态 ${collapsedCount} 个节点`);
  check("折叠态提供展开入口", toggleText.includes("展开全部分类簇"), toggleText);
  await page.locator('[data-testid="graph-cluster-toggle"]').click();
  let expandedCount = collapsedCount;
  for (let i = 0; i < 120; i += 1) {
    expandedCount = await page.locator(NODE_SELECTOR).count();
    if (expandedCount > 1000) break;
    await page.waitForTimeout(80);
  }
  check("展开后真实渲染成员知识节点", expandedCount > collapsedCount * 5, `${collapsedCount} → ${expandedCount}`);
  const expandedFps = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const start = performance.now();
        let frames = 0;
        const loop = () => {
          frames += 1;
          if (performance.now() - start < 1000) requestAnimationFrame(loop);
          else resolve(Math.round(frames / ((performance.now() - start) / 1000)));
        };
        requestAnimationFrame(loop);
      }),
  );
  console.log(`  展开态静态帧率：${expandedFps}fps（渲染 ${expandedCount} 节点）`);
  await page.locator('[data-testid="graph-cluster-toggle"]').click();
  await page.waitForTimeout(900);
  const recollapsed = await page.locator(NODE_SELECTOR).count();
  check("可再次折叠回分类簇", recollapsed < 300, `${recollapsed} 个节点`);
  report.clusters = { collapsedCount, expandedCount, recollapsed, expandedFps };

  // ============ 3. 深页分页：offset vs cursor ============
  async function measureApi(name, pathname, samples = 10) {
    await context.request.get(`${BASE}${pathname}`, { headers });
    const times = [];
    for (let i = 0; i < samples; i += 1) {
      const started = performance.now();
      const response = await context.request.get(`${BASE}${pathname}`, { headers });
      times.push(Math.round(performance.now() - started));
      if (response.status() !== 200) throw new Error(`${name} 返回 ${response.status()}`);
    }
    return { name, p50: pct(times, 50), p95: pct(times, 95), max: Math.max(...times), times };
  }

  const offsetDeep = await measureApi("offset 深页 page=500", "/api/knowledge?page=500&pageSize=12");
  const deepRes = await context.request.get(`${BASE}/api/knowledge?page=500&pageSize=12`, { headers });
  const deepBody = await deepRes.json();
  const deepCursor = deepBody?.data?.nextCursor ?? "";
  check("深页返回 nextCursor", Boolean(deepCursor), deepCursor.slice(0, 18));
  const cursorDeep = deepCursor
    ? await measureApi("cursor 深页", `/api/knowledge?pageSize=12&cursor=${encodeURIComponent(deepCursor)}`)
    : null;
  console.log(`  offset 深页 P95=${offsetDeep.p95}ms；cursor 深页 P95=${cursorDeep?.p95 ?? "n/a"}ms`);
  check("offset 深页 P95 ≤ 1500ms", offsetDeep.p95 <= 1500, `${offsetDeep.p95}ms`);
  if (cursorDeep) check("cursor 深页 P95 ≤ 500ms", cursorDeep.p95 <= 500, `${cursorDeep.p95}ms`);

  // 50 页 cursor 链：无重复、持续有下一页
  const chainStart = performance.now();
  const seen = new Set();
  let cursor = "";
  let pages = 0;
  let duplicates = 0;
  for (let i = 0; i < 50; i += 1) {
    const url = cursor
      ? `${BASE}/api/knowledge?pageSize=12&cursor=${encodeURIComponent(cursor)}`
      : `${BASE}/api/knowledge?pageSize=12`;
    const response = await context.request.get(url, { headers });
    if (response.status() !== 200) break;
    const body = await response.json();
    const items = body?.data?.items ?? [];
    for (const item of items) {
      if (seen.has(item.id)) duplicates += 1;
      seen.add(item.id);
    }
    pages += 1;
    cursor = body?.data?.nextCursor ?? "";
    if (!cursor) break;
  }
  const chainMs = Math.round(performance.now() - chainStart);
  check("cursor 链翻满 50 页", pages === 50, `${pages} 页 / ${chainMs}ms`);
  check("cursor 链无重复记录", duplicates === 0, `重复 ${duplicates} 条，共 ${seen.size} 条`);
  check("cursor 链 50 页总耗时 ≤ 15000ms", chainMs <= 15000, `${chainMs}ms`);
  report.pagination = { offsetDeep, cursorDeep, chain: { pages, ms: chainMs, unique: seen.size, duplicates } };

  // ============ 4. 驾驶舱聚合缓存（1 万条基线）============
  const coldTimes = [];
  for (let i = 0; i < 10; i += 1) {
    // 真实写操作触发审计 → 失效该用户缓存，保证每次都是冷聚合
    const created = await context.request.post(`${BASE}/api/knowledge`, {
      headers,
      data: { title: `P10.3 缓存探针 ${i}`, type: "note", content: "用于失效驾驶舱缓存的临时知识，脚本结束即删除。" },
    });
    if (created.status() !== 200) throw new Error(`探针知识创建失败 ${created.status()}`);
    const body = await created.json();
    if (body?.data?.id) createdIds.push(body.data.id);
    const started = performance.now();
    const response = await context.request.get(`${BASE}/api/dashboard?range=30`, { headers });
    coldTimes.push(Math.round(performance.now() - started));
    if (response.status() !== 200) throw new Error(`驾驶舱返回 ${response.status()}`);
  }
  const warmTimes = [];
  for (let i = 0; i < 10; i += 1) {
    const started = performance.now();
    const response = await context.request.get(`${BASE}/api/dashboard?range=30`, { headers });
    warmTimes.push(Math.round(performance.now() - started));
    if (response.status() !== 200) throw new Error(`驾驶舱返回 ${response.status()}`);
  }
  const coldP95 = pct(coldTimes, 95);
  const warmP95 = pct(warmTimes, 95);
  console.log(`  驾驶舱冷聚合 P95=${coldP95}ms（${coldTimes.join("/")}）；缓存命中 P95=${warmP95}ms`);
  check("1 万条基线驾驶舱冷聚合 P95 < 400ms", coldP95 < 400, `${coldP95}ms`);
  check("缓存命中 P95 ≤ 60ms", warmP95 <= 60, `${warmP95}ms`);
  check("缓存显著降低聚合耗时", warmP95 < coldP95, `冷 ${coldP95}ms → 热 ${warmP95}ms`);
  report.dashboard = { coldP95, warmP95, coldTimes, warmTimes, baseline: datasetTotal };

  // ============ 5. LIKE 兜底超时保护 ============
  const likeStart = performance.now();
  const likeRes = await context.request.get(`${BASE}/api/search?q=${encodeURIComponent("索引")}&limit=12`, { headers });
  const likeMs = Math.round(performance.now() - likeStart);
  const likeBody = await likeRes.json();
  const likeMode = likeBody?.data?.mode ?? "";
  check("2 字查询走 LIKE 兜底", likeMode === "like-fallback", `mode=${likeMode}`);
  check("LIKE 兜底在 1.5s 闸门内返回", likeMs < 1500, `${likeMs}ms`);
  check("LIKE 兜底真实命中样本", (likeBody?.data?.results ?? likeBody?.data?.items ?? []).length > 0, `耗时 ${likeMs}ms`);
  report.likeFallback = { ms: likeMs, mode: likeMode };

  // ============ 6. 列表 UI cursor 分页 ============
  await page.goto(`${BASE}/knowledge`, { waitUntil: "networkidle" });
  const itemTitle = () => page.locator('main a[href^="/knowledge/"]').first().innerText().catch(() => "");
  const firstTitle = await itemTitle();
  await page.getByRole("button", { name: "下一页" }).click();
  await page.waitForURL(/cursor=/, { timeout: 20_000 }).catch(() => null);
  const url = page.url();
  check("列表「下一页」携带 cursor", url.includes("cursor="), url.replace(BASE, ""));
  await page.waitForTimeout(1200);
  const secondTitle = await itemTitle();
  check("翻页后内容真实变化", Boolean(secondTitle) && secondTitle !== firstTitle, `${firstTitle.slice(0, 14)} → ${secondTitle.slice(0, 14)}`);

  const badRes = await context.request.get(`${BASE}/api/knowledge?pageSize=12&cursor=not-a-cursor`, { headers });
  const badBody = await badRes.json();
  const firstRes = await context.request.get(`${BASE}/api/knowledge?pageSize=12`, { headers });
  const firstBody = await firstRes.json();
  check(
    "非法 cursor 回退首页",
    badRes.status() === 200 && (badBody?.data?.items?.[0]?.id ?? "") === (firstBody?.data?.items?.[0]?.id ?? "x"),
    `status=${badRes.status()}`,
  );
} catch (error) {
  check("脚本执行未中断", false, String(error?.message ?? error));
} finally {
  // 清理探针知识（物理删除，避免污染样本库计数）
  if (createdIds.length > 0) {
    await prisma.knowledgeVersion.deleteMany({ where: { knowledgeId: { in: createdIds } } });
    await prisma.knowledge.deleteMany({ where: { id: { in: createdIds } } });
  }
  const leftover = await prisma.knowledge.count({ where: { userId: user.id, title: { startsWith: "P10.3 缓存探针" } } });
  check("探针数据清理残留 0", leftover === 0, `leftover=${leftover}`);
  report.graph = graphRuns;
  report.cleanup = { deleted: createdIds.length, leftover };
  const dir = path.join(process.cwd(), "test-results");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "scale-report.json"), JSON.stringify(report, null, 2), "utf8");
  await browser.close();
  await prisma.$disconnect();
}

console.log("\n图谱规模汇总：");
for (const run of graphRuns) {
  console.log(
    `  nodes=${String(run.limit).padStart(4)}  首屏=${String(run.firstPaintMs).padStart(5)}ms  全量=${String(run.fullRenderMs).padStart(5)}ms  节点=${String(run.nodeCount).padStart(4)}  ${run.fps}fps`,
  );
}
console.log(`\n报告已写入 test-results/scale-report.json`);
console.log(`合计：PASS ${pass} / FAIL ${fail}`);
process.exit(fail > 0 ? 1 : 0);
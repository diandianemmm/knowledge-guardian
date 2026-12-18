/**
 * 3.2.1 · Bunny 帧动画验证（idle 8 帧 + 75 张动作图集）
 *
 * 素材：public/pets/{style}-idle-sheet.png（横向 8 格）、{style}-{action}-sheet.png（14 动作 × 5 角色，含第二版 thinking / sad / excited）
 * 断言：
 *  1) idle 图集渲染、8 帧、bunnyIdleSlide 1.6s、在跑、容器裁切、整帧对齐
 *  2) 暂停（paused=true）冻结动画；reduced-motion 不播动画
 *  3) 五个角色点击 → interact 16 帧单次播放，结束后回 idle
 *  （3.2.1 起动画为单一 rAF 循环写 backgroundPosition，断言读 data-pet-frame / data-pet-play）
 *  4) 菜单动作演示：舞蹈 16 帧 infinite、待机可复位
 *  5) 拖拽 → drag 4 帧循环，松手回 idle
 *  6) 双击 → wave 8 帧单次
 *  7) 眨眼 8–15s 随机自触发；30s 无操作打盹、操作唤醒
 *  8) 390 视口动作期间无横向溢出
 *  9) 75 张动作图集全部可访问
 *
 * 用法：node scripts/verify-bunny-frames.mjs [BASE]（多次登录，需 ALLOW_RATE_LIMIT_BYPASS）
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.argv[2] ?? "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const OUT = path.join(process.cwd(), "test-results", "p10.6-bunny");

const STYLES = ["whale", "autumn", "dragon", "fan", "moon"];
const ACTIONS = {
  blink: 3,
  float: 8,
  happy: 8,
  sleep: 8,
  drag: 4,
  wave: 8,
  dance: 16,
  shy: 6,
  surprise: 6,
  special: 8,
  interact: 16,
  thinking: 8,
  sad: 8,
  excited: 8,
};

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

await fs.mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME });

async function newLoggedInContext(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  await context.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
  await context.addCookies((await context.cookies()).map((item) => ({ ...item, secure: false })));
  return context;
}

// 3.2.1：动画改为单一 rAF 循环写 backgroundPosition，断言口径同步改为「帧下标 + 背景位移」
const probe = async (page) =>
  page.evaluate(() => {
    const host = document.querySelector("[data-pet-frames]");
    const sheet = host?.querySelector("[data-pet-sheet]");
    if (!host || !sheet) return null;
    const hostStyle = getComputedStyle(host);
    const sheetStyle = getComputedStyle(sheet);
    return {
      src: sheet.getAttribute("data-pet-sheet") ?? "",
      frames: host.getAttribute("data-pet-frames"),
      state: host.getAttribute("data-pet-state"),
      loop: host.getAttribute("data-pet-loop"),
      pausedAttr: host.getAttribute("data-paused"),
      frameIndex: sheet.getAttribute("data-pet-frame"),
      frameMs: sheet.getAttribute("data-pet-frame-ms"),
      play: sheet.getAttribute("data-pet-play"),
      backgroundPosition: sheetStyle.backgroundPosition,
      backgroundSize: sheetStyle.backgroundSize,
      hostWidth: Math.round(host.getBoundingClientRect().width),
      hostHeight: Math.round(host.getBoundingClientRect().height),
      sheetWidth: Math.round(sheet.getBoundingClientRect().width),
      overflow: hostStyle.overflow,
    };
  });

async function openMenu(page) {
  await page.locator("[data-pet-action='open-menu']").first().click({ force: true });
  await page.waitForSelector("[data-pet-menu]", { timeout: 5000 });
}

async function pickStyle(page, id) {
  await openMenu(page);
  await page.locator(`[data-pet-style="${id}"]`).click();
  await page.waitForTimeout(300);
}

async function boot(options = {}) {
  const context = await newLoggedInContext(options);
  const page = await context.newPage();
  await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  return { context, page };
}

try {
  // ===== 1. idle 基础 =====
  const { context: idleCtx, page: idlePage } = await boot();
  const idle = await probe(idlePage);
  check("桌宠存在且使用 idle 图集", Boolean(idle?.src.includes("-idle-sheet.png")), idle?.src);
  check("idle 声明 8 帧", idle?.frames === "8", `frames=${idle?.frames}`);
  check("帧计划：8 帧 × 120ms", idle?.frames === "8" && idle?.frameMs === "120", `frames=${idle?.frames} ms=${idle?.frameMs}`);
  check("idle 为循环播放", idle?.play === "loop", `play=${idle?.play}`);
  check(
    "容器按单帧比例裁切",
    Boolean(idle && idle.overflow === "hidden" && idle.hostWidth / idle.hostHeight > 0.7 && idle.hostWidth / idle.hostHeight < 0.9),
    `${idle?.hostWidth}x${idle?.hostHeight}`,
  );
  const bgWidth = Number((idle?.backgroundSize ?? "").split(" ")[0].replace("px", ""));
  check(
    "背景尺寸 = 单帧宽 × 8（整张图集铺开）",
    Number.isFinite(bgWidth) && bgWidth === (idle?.sheetWidth ?? 0) * 8,
    `bg=${idle?.backgroundSize} sheet=${idle?.sheetWidth}`,
  );
  await idlePage.waitForTimeout(300);
  const t1 = (await probe(idlePage))?.frameIndex;
  await idlePage.waitForTimeout(260);
  const t2 = (await probe(idlePage))?.frameIndex;
  check("rAF 真实推进帧下标", t1 !== t2, `frame ${t1} → ${t2}`);
  await idlePage.screenshot({ path: path.join(OUT, "bunny-idle-running.png") });

  let alignOk = true;
  const alignSamples = [];
  for (let k = 0; k < 4; k += 1) {
    const p = await probe(idlePage);
    const x = Math.abs(parseFloat((p?.backgroundPosition ?? "0px").split(" ")[0].replace("px", "")) || 0);
    const fw = p?.sheetWidth ?? 0;
    const idx = Number(p?.frameIndex ?? -1);
    alignSamples.push(`${idx}:${x}`);
    // 背景位移必须是「单帧宽 × 帧下标」的精确整数倍，且下标在 0..7
    if (!(idx >= 0 && idx <= 7) || fw <= 0 || x !== idx * fw) alignOk = false;
    await idlePage.waitForTimeout(210);
  }
  check("idle 帧下标与背景位移整帧对齐", alignOk, alignSamples.join(" "));
  await idleCtx.close();

  // ===== 2. 暂停与 reduced-motion =====
  const pauseCtx = await newLoggedInContext();
  const pausePage = await pauseCtx.newPage();
  await pausePage.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
  await pausePage.evaluate(() => localStorage.setItem("kg_bunny_paused", "1"));
  await pausePage.reload({ waitUntil: "networkidle" });
  await pausePage.waitForTimeout(500);
  const paused = await probe(pausePage);
  check("暂停后 data-paused=true", paused?.pausedAttr === "true", `paused=${paused?.pausedAttr}`);
  check("暂停后播放态为 static", paused?.play === "static", `play=${paused?.play}`);
  const pausedIdx1 = paused?.frameIndex;
  await pausePage.waitForTimeout(400);
  check("暂停后帧下标不推进", (await probe(pausePage))?.frameIndex === pausedIdx1, `${pausedIdx1}`);
  await pausePage.locator("[data-pet-frames]").click({ force: true });
  await pausePage.waitForTimeout(200);
  check("暂停时点击不触发动作", (await probe(pausePage))?.state === "idle");
  await pauseCtx.close();

  const redCtx = await newLoggedInContext({ reducedMotion: "reduce" });
  const redPage = await redCtx.newPage();
  await redPage.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
  await redPage.waitForTimeout(500);
  const reduced = await probe(redPage);
  check("减少动态效果时不播动画", reduced?.play === "static", `play=${reduced?.play}`);
  check("减少动态效果时停在首帧", reduced?.frameIndex === "0", `frame=${reduced?.frameIndex}`);
  await redPage.locator("[data-pet-frames]").click({ force: true });
  await redPage.waitForTimeout(200);
  check("减少动态效果时点击不触发动作", (await probe(redPage))?.state === "idle");
  await redPage.screenshot({ path: path.join(OUT, "bunny-idle-reduced.png") });
  await redCtx.close();

  // ===== 3. 五角色点击互动（interact 16 帧）=====
  for (const style of STYLES) {
    const { context, page } = await boot();
    if (style !== "whale") await pickStyle(page, style);
    await page.locator("[data-pet-frames]").click({ force: true });
    await page.waitForTimeout(200);
    const during = await probe(page);
    check(
      `${style} 点击进入 interact 且使用 interact 图集`,
      during?.state === "interact" && Boolean(during?.src.includes(`${style}-interact-sheet.png`)),
      `${during?.state} ${during?.src}`,
    );
    check(
      `${style} interact 16 帧单次播放`,
      during?.frames === "16" && during?.play === "once",
      `frames=${during?.frames} play=${during?.play}`,
    );
    if (style === "moon") await page.screenshot({ path: path.join(OUT, "bunny-interact-moon.png") });
    await page.waitForTimeout(2100);
    const after = await probe(page);
    check(
      `${style} interact 结束回 idle`,
      after?.state === "idle" && Boolean(after?.src.includes("-idle-sheet.png")),
      `${after?.state} ${after?.src}`,
    );
    await context.close();
  }

  // ===== 4. 菜单动作演示 =====
  const { context: menuCtx, page: menuPage } = await boot();
  await openMenu(menuPage);
  const animCount = await menuPage.locator("[data-pet-anim]").count();
  check("菜单列出 14 个动作 + 待机", animCount === 15, `count=${animCount}`);
  await menuPage.locator('[data-pet-anim="dance"]').click();
  await menuPage.waitForTimeout(250);
  const dance = await probe(menuPage);
  check(
    "舞蹈 16 帧循环播放",
    dance?.state === "dance" && dance?.frames === "16" && dance?.loop === "true" && dance?.play === "loop",
    `${dance?.state} frames=${dance?.frames} loop=${dance?.loop} play=${dance?.play}`,
  );
  await menuPage.screenshot({ path: path.join(OUT, "bunny-action-dance.png") });

  // 第二版新增动作：thinking / sad 单次，excited 循环
  await openMenu(menuPage);
  await menuPage.locator('[data-pet-anim="thinking"]').click();
  await menuPage.waitForTimeout(220);
  const thinking = await probe(menuPage);
  check(
    "菜单「思考」8 帧单次",
    thinking?.state === "thinking" && thinking?.frames === "8" && thinking?.loop === "false",
    `${thinking?.state} frames=${thinking?.frames} loop=${thinking?.loop}`,
  );
  await menuPage.waitForTimeout(1200);
  check("思考结束回 idle", (await probe(menuPage))?.state === "idle");

  await openMenu(menuPage);
  await menuPage.locator('[data-pet-anim="excited"]').click();
  await menuPage.waitForTimeout(220);
  const excited = await probe(menuPage);
  check(
    "菜单「兴奋」8 帧循环",
    excited?.state === "excited" && excited?.frames === "8" && excited?.loop === "true",
    `${excited?.state} loop=${excited?.loop}`,
  );

  await openMenu(menuPage);
  await menuPage.locator('[data-pet-anim="sad"]').click();
  await menuPage.waitForTimeout(220);
  const sad = await probe(menuPage);
  check(
    "菜单「难过」8 帧单次",
    sad?.state === "sad" && sad?.frames === "8" && sad?.loop === "false",
    `${sad?.state} frames=${sad?.frames}`,
  );

  await openMenu(menuPage);
  await menuPage.locator('[data-pet-anim="idle"]').click();
  await menuPage.waitForTimeout(200);
  check("待机按钮复位回 idle", (await probe(menuPage))?.state === "idle");
  await menuCtx.close();

  // ===== 5. 拖拽 =====
  const { context: dragCtx, page: dragPage } = await boot();
  const box = await dragPage.locator("[data-pet-frames]").boundingBox();
  await dragPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await dragPage.mouse.down();
  await dragPage.mouse.move(box.x + box.width / 2 - 40, box.y + box.height / 2 - 24, { steps: 5 });
  await dragPage.waitForTimeout(150);
  const dragging = await probe(dragPage);
  check(
    "拖拽中播放 drag 4 帧循环",
    dragging?.state === "drag" && dragging?.frames === "4" && dragging?.loop === "true" && dragging?.play === "loop",
    `${dragging?.state} frames=${dragging?.frames}`,
  );
  await dragPage.mouse.up();
  await dragPage.waitForTimeout(250);
  check("松手回 idle", (await probe(dragPage))?.state === "idle");
  await dragCtx.close();

  // ===== 6. 双击挥手 =====
  const { context: dblCtx, page: dblPage } = await boot();
  await dblPage.locator("[data-pet-frames]").dblclick({ force: true });
  await dblPage.waitForTimeout(250);
  const wave = await probe(dblPage);
  check(
    "双击播放 wave 8 帧",
    wave?.state === "wave" && wave?.frames === "8" && wave?.play === "once",
    `${wave?.state} frames=${wave?.frames} play=${wave?.play}`,
  );
  await dblPage.waitForTimeout(1200);
  check("挥手结束回 idle", (await probe(dblPage))?.state === "idle");
  await dblCtx.close();

  // ===== 7. 眨眼自触发（8–15s 随机）=====
  const { context: blinkCtx, page: blinkPage } = await boot();
  await blinkPage.evaluate(() => {
    window.__states = [];
    const host = document.querySelector("[data-pet-frames]");
    window.__obs = new MutationObserver(() => {
      const s = host.getAttribute("data-pet-state");
      if (s && window.__states[window.__states.length - 1] !== s) window.__states.push(s);
    });
    window.__obs.observe(host, { attributes: true, attributeFilter: ["data-pet-state"] });
  });
  await blinkPage.waitForTimeout(16000);
  const seen = await blinkPage.evaluate(() => window.__states);
  check("16s 内出现眨眼（8–15s 随机间隔）", Array.isArray(seen) && seen.includes("blink"), JSON.stringify(seen));
  await blinkCtx.close();

  // ===== 8. 30s 无操作打盹 + 唤醒 =====
  const { context: sleepCtx, page: sleepPage } = await boot();
  let slept = null;
  for (let i = 0; i < 66; i += 1) {
    const p = await probe(sleepPage);
    if (p?.state === "sleep") {
      slept = p;
      break;
    }
    await sleepPage.waitForTimeout(500);
  }
  check(
    "30s 无操作进入 sleep 循环",
    Boolean(slept && slept.frames === "8" && slept.loop === "true" && slept.play === "loop"),
    `${slept?.state} frames=${slept?.frames}`,
  );
  if (slept) await sleepPage.screenshot({ path: path.join(OUT, "bunny-sleep.png") });
  await sleepPage.mouse.move(200, 200);
  await sleepPage.waitForTimeout(300);
  check("有操作唤醒回 idle", (await probe(sleepPage))?.state === "idle");
  await sleepCtx.close();

  // ===== 9. 390 视口动作期间无横向溢出 =====
  const { context: mobCtx, page: mobPage } = await boot({ viewport: { width: 390, height: 844 } });
  await pickStyle(mobPage, "moon");
  await mobPage.locator("[data-pet-frames]").click({ force: true });
  await mobPage.waitForTimeout(200);
  const mob = await mobPage.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    state: document.querySelector("[data-pet-frames]")?.getAttribute("data-pet-state"),
  }));
  check("390 视口 interact 期间无横向溢出", mob.state === "interact" && mob.sw <= 390, `scrollWidth=${mob.sw} state=${mob.state}`);
  await mobCtx.close();

  // ===== 10. 55 张动作图集可访问 =====
  const sheetCtx = await newLoggedInContext();
  const missing = [];
  for (const style of STYLES) {
    for (const action of Object.keys(ACTIONS)) {
      const res = await sheetCtx.request.get(`${BASE}/pets/${style}-${action}-sheet.png`);
      if (res.status() !== 200) missing.push(`${style}-${action}(${res.status()})`);
    }
  }
  check("75 张动作图集全部返回 200", missing.length === 0, missing.join(","));
  await sheetCtx.close();
} catch (error) {
  check("脚本执行未中断", false, String(error?.message ?? error));
} finally {
  await browser.close();
}

console.log(`\n[verify-bunny-frames] PASS ${pass} / FAIL ${fail}`);
console.log(`截图：${OUT}`);
process.exit(fail === 0 ? 0 : 1);
/**
 * 3.2.1 · Bunny 业务埋点与 §11 设置的真实触发验证（真实浏览器 + 真实请求，不伪造事件）
 *
 * 断言（每项都走产品自身的用户路径）：
 *  W1 ai-done：本地 OpenAI 兼容 mock 流式回答跑完后，桌宠出现「ai 类 + 播报」气泡（且过程先有 ai-start 的静默气泡）
 *  W2 error：拦截并中断 /api/ai/chat/stream（真实网络失败），桌宠出现「error 类 + 播报」气泡
 *  W3 knowledge-created：UI 新建知识保存成功，桌宠出现「knowledge 类 + 播报」气泡
 *  W4 气泡开关：关闭后点击角色无气泡；重新开启后恢复
 *  W5 安静模式：开启后重新进入会话不再出现问候气泡（自主/问候被静默），关闭后恢复
 *  W6 动画强度：切「克制动画」后 localStorage 落 `kg_bunny_motion=calm`、悬浮位移动画类移除、刷新后设置保持
 *  W7 频率：切「低频」后 localStorage 落 `kg_bunny_freq=low`
 *  W8 间隔采样：标准频率下真实排程延迟落在 60–180s，低频下 ≥120s（观察产品传给 setTimeout 的实际毫秒数）
 *  W9 情绪引擎：失败后能量下降且情绪转低落；点击交互提升能量（读 data-pet-energy / data-pet-emotion）
 *  W10 服务端为准：直接改服务端能量后重载，界面跟随（不依赖本机缓存）
 *  W11 毫秒精度衰减：服务端记 60 点/90s 前，重载后为 58.5（旧「整分钟 floor」会得到 59）
 *  W12 非法值防护：PATCH 非法能量返回 400；本机缓存为垃圾串时页面不崩且仍以服务端为准
 *  W13 暂停不衰减：暂停后 65s 能量不变（真实等待，不靠假象）
 *  W14 跨设备同步：A 页点击提能量 → 服务端落库 → 全新浏览器上下文（空 localStorage）读到同一能量
 *  W15 低落持久：失败后 sadUntil 落服务端 → 全新上下文仍为 sad
 *
 * 运行环境（需要放行内网模型地址与限流绕过）：
 *   ALLOW_RATE_LIMIT_BYPASS=true ALLOW_PRIVATE_MODEL_URL=true npx next start -p 3101
 *   node scripts/verify-bunny-wiring.mjs [BASE]     默认 http://127.0.0.1:3101
 */
import http from "node:http";
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.argv[2] ?? "http://127.0.0.1:3101";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const MOCK_PORT = 4598;
const TMP_TITLE = "桌宠接线测试";

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

/* ---------------------------------------------------------------- 本地流式 mock */
const ANSWER = "桌宠接线测试回答：这是一段由本地模拟模型返回的完整回答。";
const mockStats = { hits: 0 };
const mock = http.createServer((req, res) => {
  if (req.method !== "POST") {
    res.writeHead(404).end();
    return;
  }
  req.on("data", () => {});
  req.on("end", () => {
    mockStats.hits += 1;
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    const pieces = ANSWER.match(/[\s\S]{1,12}/g) ?? [ANSWER];
    let index = 0;
    const timer = setInterval(() => {
      if (index < pieces.length) {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: pieces[index] } }] })}\n\n`);
        index += 1;
        return;
      }
      res.write(`data: ${JSON.stringify({ choices: [{ delta: {} }], usage: { prompt_tokens: 20, completion_tokens: 12 } })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
      clearInterval(timer);
    }, 40);
    res.on("close", () => clearInterval(timer));
    res.on("error", () => clearInterval(timer));
  });
});
await new Promise((resolve) => mock.listen(MOCK_PORT, "127.0.0.1", () => resolve()));

const prisma = new PrismaClient();
const browser = await chromium.launch({ executablePath: CHROME });
let context = null;
let page = null;

try {
  /* ---------------------------------------------------------------- 登录与模型准备 */
  context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const loginRes = await context.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
  const cookies = await context.cookies();
  await context.addCookies(cookies.map((item) => ({ ...item, secure: false })));
  check("登录演示账户", loginRes.ok() && cookies.length > 0, `${loginRes.status()}`);
  const csrf = cookies.find((item) => item.name === "kg_csrf")?.value ?? "";
  const headers = { "X-CSRF-Token": csrf, Origin: BASE, "Content-Type": "application/json" };

  await context.addInitScript(() => {
    // 采样自主气泡的真实排程延迟：不改产品代码，只观察它实际传给 setTimeout 的毫秒数
    window.__kgLongTimers = [];
    const rawSetTimeout = window.setTimeout.bind(window);
    window.setTimeout = (handler, delay, ...args) => {
      if (typeof delay === "number" && delay >= 60_000 && delay <= 400_000) {
        window.__kgLongTimers.push(delay);
      }
      return rawSetTimeout(handler, delay, ...args);
    };
    window.__kgBubbles = [];
    setInterval(() => {
      const node = document.querySelector("[data-pet-bubble]");
      if (!node) return;
      const text = node.textContent?.replace("关闭气泡", "").trim() ?? "";
      if (!text) return;
      const item = { text, mode: node.getAttribute("data-pet-bubble"), cat: node.getAttribute("data-pet-bubble-cat") ?? "" };
      const last = window.__kgBubbles[window.__kgBubbles.length - 1];
      if (!last || last.text !== item.text) window.__kgBubbles.push(item);
    }, 100);
  });

  const modelsRes = await context.request.get(`${BASE}/api/models`);
  const modelsPayload = (await modelsRes.json()) ?? {};
  const previousDefault = modelsPayload?.data?.items?.find((item) => item.isDefault)?.id ?? "";
  const createdModelRes = await context.request.post(`${BASE}/api/models`, {
    headers,
    data: {
      name: "Mock 桌宠接线",
      service: "Mock",
      baseUrl: `http://127.0.0.1:${MOCK_PORT}/stream/v1`,
      modelId: "mock-model",
      purpose: "通用问答",
      apiKey: "sk-test-123456",
      isDefault: true,
    },
  });
  const createdModel = (await createdModelRes.json().catch(() => ({}))) ?? {};
  const modelId = createdModel?.data?.id ?? "";
  check("创建本地流式模型（需 ALLOW_PRIVATE_MODEL_URL）", createdModelRes.ok() && createdModel.ok === true && Boolean(modelId), createdModel.error ?? `${createdModelRes.status()}`);
  if (modelId) {
    // 与真实设置页一致：默认模型指向该模型，状态置 connected（否则服务端会回退默认模型）
    const patch = await context.request.patch(`${BASE}/api/settings`, { headers, data: { defaultModelId: modelId } });
    check("默认模型指到本地 mock", patch.ok(), `${patch.status()}`);
    await prisma.aIModel.update({ where: { id: modelId }, data: { status: "connected" } });
  }

  page = await context.newPage();
  const bubbles = async () => page.evaluate(() => window.__kgBubbles ?? []);
  const clearBubbles = async () => page.evaluate(() => { window.__kgBubbles = []; });
  const findCat = async (cat, mode, timeoutMs = 20000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const list = await bubbles();
      const hit = list.find((item) => item.cat === cat && (!mode || item.mode === mode));
      if (hit) return hit;
      await page.waitForTimeout(200);
    }
    return null;
  };
  const waitIdle = async (timeoutMs = 15000) => {
    // 等气泡彻底消失，避免把上一轮仍在展示的气泡当成新事件（曾出现假失败）
    const start = Date.now();
    let clearSince = 0;
    while (Date.now() - start < timeoutMs) {
      const present = await page.evaluate(() => Boolean(document.querySelector("[data-pet-bubble]")));
      if (present) clearSince = 0;
      else if (!clearSince) clearSince = Date.now();
      else if (Date.now() - clearSince > 400) return true;
      await page.waitForTimeout(150);
    }
    return false;
  };
  const clickPet = async () => {
    await page.locator("[data-pet-frames]").click({ force: true, position: { x: 20, y: 20 } });
  };
  const openMenu = async () => {
    await page.locator('[data-pet-action="open-menu"]').first().click({ force: true });
    await page.waitForSelector('[data-pet-pref="bubbles"]');
  };
  const closeMenu = async () => {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  };
  const clickPref = async (key) => {
    await page.locator(`[data-pet-pref="${key}"]`).click({ force: true });
    await page.waitForTimeout(120);
  };

  const demoUser = async () => prisma.user.findUnique({ where: { email: EMAIL } });
  const readServerVitals = async () => {
    const user = await demoUser();
    if (!user) return { energy: null, sadUntil: null };
    const setting = await prisma.userSetting.findUnique({ where: { userId: user.id } });
    return {
      energy: setting?.petEnergy ?? null,
      sadUntil: setting?.petSadUntil ? setting.petSadUntil.getTime() : null,
    };
  };
  const setServerVitals = async ({ energy, secondsAgo = 0, sadUntil = null }) => {
    const user = await demoUser();
    if (!user) throw new Error("演示用户不存在");
    const data = {
      petEnergy: energy,
      petEnergyAt: new Date(Date.now() - secondsAgo * 1000),
      petSadUntil: sadUntil === null ? null : new Date(sadUntil),
    };
    await prisma.userSetting.upsert({ where: { userId: user.id }, update: data, create: { userId: user.id, ...data } });
  };
  const pageEnergy = async (target = page) => Number(await target.getAttribute("[data-pet-frames]", "data-pet-energy"));
  const pageEmotion = async (target = page) => target.getAttribute("[data-pet-frames]", "data-pet-emotion");
  // 全新浏览器上下文 = 空 localStorage，能读到服务端值才说明「跨设备」
  const openFreshPage = async () => {
    const fresh = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await fresh.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
    await fresh.addCookies((await fresh.cookies()).map((item) => ({ ...item, secure: false })));
    const freshPage = await fresh.newPage();
    await freshPage.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
    await freshPage.waitForSelector("[data-pet-frames]");
    await freshPage.waitForTimeout(1500);
    return { context: fresh, page: freshPage };
  };

  /* ---------------------------------------------------------------- W1 ai-done */
  await page.goto(`${BASE}/ai`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="ai-input"]');
  await waitIdle();
  await clearBubbles();
  await page.locator('[data-testid="ai-input"]').fill("桌宠接线测试：请用一句话回答");
  await page.locator('[data-testid="ai-send"]').click();
  const aiDone = await findCat("ai", "announce", 25000);
  const seenAI = await bubbles();
  check("W1 AI 回答完成后出现 ai 类播报气泡", Boolean(aiDone?.text), JSON.stringify(aiDone));
  check("W1 同一请求先有 ai-start 静默气泡", seenAI.some((item) => item.cat === "ai" && item.mode === "quiet"), JSON.stringify(seenAI.map((i) => `${i.cat}/${i.mode}`)));
  check("W1 完成气泡来自文案库（≤20 字、无开发者术语）", Boolean(aiDone?.text) && aiDone.text.length <= 20 && !/API|token|索引|HTTP/i.test(aiDone.text), aiDone?.text);

  /* ---------------------------------------------------------------- W2 error（真实网络失败） */
  await page.route("**/api/ai/chat/stream", (route) => route.abort("failed"));
  const vitalsBeforeError = await page.evaluate(() => {
    const host = document.querySelector("[data-pet-frames]");
    return { energy: Number(host?.getAttribute("data-pet-energy") ?? -1), emotion: host?.getAttribute("data-pet-emotion") ?? "" };
  });
  await clearBubbles();
  await page.locator('[data-testid="ai-input"]').fill("桌宠接线测试：这条请求会被中断");
  await page.locator('[data-testid="ai-send"]').click();
  const errorBubble = await findCat("error", "announce", 15000);
  check("W2 请求失败后出现 error 类播报气泡", Boolean(errorBubble?.text), JSON.stringify(errorBubble));
  const vitalsAfterError = await page.evaluate(() => {
    const host = document.querySelector("[data-pet-frames]");
    return { energy: Number(host?.getAttribute("data-pet-energy") ?? -1), emotion: host?.getAttribute("data-pet-emotion") ?? "" };
  });
  check(
    "W9 失败后情绪转低落且能量下降",
    vitalsAfterError.emotion === "sad" && vitalsAfterError.energy < vitalsBeforeError.energy,
    JSON.stringify({ before: vitalsBeforeError, after: vitalsAfterError }),
  );
  await page.unroute("**/api/ai/chat/stream");

  /* ---------------------------------------------------------------- W3 knowledge-created */
  await page.goto(`${BASE}/knowledge`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "新建知识" }).first().click();
  await page.waitForSelector("#k-title");
  await page.locator("#k-title").fill(`${TMP_TITLE} ${Date.now()}`);
  await page.locator("#k-content").fill("这是由脚本新建的一条知识，用于验证桌宠的 knowledge-created 埋点。");
  await clearBubbles();
  await page.getByRole("button", { name: "保存知识" }).click();
  const createdBubble = await findCat("knowledge", "announce", 15000);
  check("W3 新建知识保存成功后出现 knowledge 类播报气泡", Boolean(createdBubble?.text), JSON.stringify(createdBubble));

  /* ---------------------------------------------------------------- W4 气泡开关 */
  await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-pet-frames]");
  await openMenu();
  await clickPref("bubbles");
  await closeMenu();
  await waitIdle();
  await clearBubbles();
  const energyBeforeClick = await page.evaluate(() => Number(
    document.querySelector("[data-pet-frames]")?.getAttribute("data-pet-energy") ?? -1,
  ));
  await clickPet();
  await page.waitForTimeout(1500);
  const offBubbles = await bubbles();
  check("W4 关闭气泡后点击角色无气泡", offBubbles.length === 0, JSON.stringify(offBubbles));
  await openMenu();
  await clickPref("bubbles");
  await closeMenu();
  await waitIdle();
  await clearBubbles();
  await clickPet();
  await page.waitForTimeout(800);
  const onBubbles = await bubbles();
  check("W4 重新开启气泡后点击恢复", onBubbles.length > 0 && onBubbles[0].mode === "announce", JSON.stringify(onBubbles));
  const vitalsAfterClick = await page.evaluate(() => Number(
    document.querySelector("[data-pet-frames]")?.getAttribute("data-pet-energy") ?? -1,
  ));
  check("W9 点击交互提升能量", vitalsAfterClick > energyBeforeClick, `${energyBeforeClick} → ${vitalsAfterClick}`);

  /* ---------------------------------------------------------------- W5 安静模式 */
  await openMenu();
  await clickPref("quiet");
  await closeMenu();
  await waitIdle();
  await page.evaluate(() => sessionStorage.removeItem("kg_bunny_greet"));
  await clearBubbles();
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(3500);
  const quietBubbles = await bubbles();
  check("W5 安静模式下重进会话不出现问候气泡", quietBubbles.length === 0, JSON.stringify(quietBubbles));
  await openMenu();
  await clickPref("quiet");
  await closeMenu();
  await waitIdle();
  await page.evaluate(() => sessionStorage.removeItem("kg_bunny_greet"));
  await clearBubbles();
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(3500);
  const loudBubbles = await bubbles();
  check("W5 关闭安静模式后问候恢复", loudBubbles.some((item) => item.mode === "quiet"), JSON.stringify(loudBubbles));

  /* ---------------------------------------------------------------- W6 动画强度 */
  await openMenu();
  await clickPref("motion");
  await closeMenu();
  const motionStored = await page.evaluate(() => localStorage.getItem("kg_bunny_motion"));
  const floatClass = await page.evaluate(() => document.querySelector("[data-pet-frames]")?.parentElement?.className ?? "");
  check("W6 克制动画写入 kg_bunny_motion=calm", motionStored === "calm", `${motionStored}`);
  check("W6 克制动画移除悬浮位移动画类", !floatClass.includes("floaty"), floatClass.slice(0, 60));
  await page.reload({ waitUntil: "networkidle" });
  const persisted = await page.getAttribute('[data-pet-frames]', "data-x").catch(() => null);
  await openMenu();
  const motionPref = await page.getAttribute('[data-pet-pref="motion"]', "data-pet-pref-value");
  check("W6 刷新后克制动画仍为开启态", motionPref === "true", `${motionPref} ${persisted ?? ""}`);
  await closeMenu();

  /* ---------------------------------------------------------------- W7 频率 */
  await openMenu();
  await clickPref("freq");
  await closeMenu();
  const freqStored = await page.evaluate(() => localStorage.getItem("kg_bunny_freq"));
  check("W7 低频设置写入 kg_bunny_freq=low", freqStored === "low", `${freqStored}`);

  /* ---------------------------------------------------------------- W8 间隔采样 */
  // 切换频率会让自主气泡 effect 重新排程，取「切换后最新的长定时器」作为该配置的真实延迟；
  // 不能取页面里第一个长定时器（会话续期/轮询等也在 60s 以上，会串味，已实测踩过）。
  await page.evaluate(() => { window.__kgLongTimers = []; });
  await openMenu();
  await clickPref("freq"); // low → normal
  await closeMenu();
  await page.waitForTimeout(400);
  const normalTimers = await page.evaluate(() => window.__kgLongTimers ?? []);
  const normalDelay = normalTimers[normalTimers.length - 1] ?? 0;
  check(
    "W8 标准频率真实排程延迟落在 60–180s",
    normalDelay >= 60_000 && normalDelay <= 180_000,
    `delay=${Math.round(normalDelay)} 采样数=${normalTimers.length}`,
  );

  await page.evaluate(() => { window.__kgLongTimers = []; });
  await openMenu();
  await clickPref("freq"); // normal → low
  await closeMenu();
  await page.waitForTimeout(400);
  const lowTimers = await page.evaluate(() => window.__kgLongTimers ?? []);
  const lowDelay = lowTimers[lowTimers.length - 1] ?? 0;
  check(
    "W8 低频真实排程延迟落在 120–360s（×2）",
    lowDelay >= 120_000 && lowDelay <= 360_000,
    `delay=${Math.round(lowDelay)} 采样数=${lowTimers.length}`,
  );

  /* ---------------------------------------------------------------- W10 服务端为准（刷新续值） */
  await setServerVitals({ energy: 42 });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const w10Energy = await pageEnergy();
  check("W10 服务端能量 42 重载后界面跟随", Math.abs(w10Energy - 42) <= 0.4, `energy=${w10Energy}`);

  /* ---------------------------------------------------------------- W11 毫秒精度衰减 */
  await setServerVitals({ energy: 60, secondsAgo: 90 });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const w11Energy = await pageEnergy();
  check(
    "W11 90s 离线衰减按毫秒折算为 58.5（非整分钟 floor 的 59）",
    Math.abs(w11Energy - 58.5) <= 0.4,
    `energy=${w11Energy}`,
  );

  /* ---------------------------------------------------------------- W12 非法值防护 */
  const badPatch = await context.request.patch(`${BASE}/api/pet/vitals`, {
    headers,
    data: { energy: "not-a-number" },
  });
  const badBody = (await badPatch.json().catch(() => ({}))) ?? {};
  check("W12 非法能量 PATCH 返回 400", badPatch.status() === 400 && badBody.ok !== true, `${badPatch.status()} ${badBody.error ?? ""}`);
  await page.evaluate(() => localStorage.setItem("kg_bunny_vitals", "not-json"));
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const w12Energy = await pageEnergy();
  check("W12 本机缓存损坏时页面不崩且仍以服务端为准", Number.isFinite(w12Energy) && Math.abs(w12Energy - 60) <= 1.5, `energy=${w12Energy}`);

  /* ---------------------------------------------------------------- W13 暂停不衰减（真实等待 65s） */
  await setServerVitals({ energy: 50 });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await openMenu();
  await page.locator('[data-pet-action="toggle-pause"]').first().click({ force: true });
  await closeMenu();
  await page.waitForTimeout(300);
  const pausedEnergyBefore = await pageEnergy();
  await page.waitForTimeout(65000);
  const pausedEnergyAfter = await pageEnergy();
  check(
    "W13 暂停 65s 能量不衰减",
    Math.abs(pausedEnergyAfter - pausedEnergyBefore) <= 0.05,
    `${pausedEnergyBefore} → ${pausedEnergyAfter}`,
  );
  await openMenu();
  await page.locator('[data-pet-action="toggle-pause"]').first().click({ force: true });
  await closeMenu();
  await page.waitForTimeout(300);

  /* ---------------------------------------------------------------- W14 跨设备同步 */
  const beforeCross = await readServerVitals();
  await clickPet();
  await page.waitForTimeout(2600);
  const afterCross = await readServerVitals();
  check(
    "W14 点击后服务端能量上升（说明已写回服务端）",
    typeof afterCross.energy === "number" && typeof beforeCross.energy === "number" && afterCross.energy > beforeCross.energy,
    `${beforeCross.energy} → ${afterCross.energy}`,
  );
  const deviceB = await openFreshPage();
  const deviceBEnergy = await pageEnergy(deviceB.page);
  check(
    "W14 全新浏览器上下文读到同一能量（跨设备）",
    typeof afterCross.energy === "number" && Math.abs(deviceBEnergy - afterCross.energy) <= 1.5,
    `服务端=${afterCross.energy} 设备B=${deviceBEnergy}`,
  );

  /* ---------------------------------------------------------------- W15 低落持久 */
  await page.route("**/api/ai/chat/stream", (route) => route.abort("failed"));
  await page.goto(`${BASE}/ai`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="ai-input"]');
  await page.locator('[data-testid="ai-input"]').fill("桌宠低落持久测试");
  await page.locator('[data-testid="ai-send"]').click();
  await page.waitForTimeout(2600);
  const sadServer = await readServerVitals();
  check("W15 失败后 sadUntil 已落服务端", typeof sadServer.sadUntil === "number" && sadServer.sadUntil > Date.now() - 5000, `${sadServer.sadUntil}`);
  const deviceC = await openFreshPage();
  check("W15 全新上下文仍为 sad（低落可持久）", (await pageEmotion(deviceC.page)) === "sad", `${await pageEmotion(deviceC.page)}`);
  await deviceB.context.close();
  await deviceC.context.close();
  await setServerVitals({ energy: 80, sadUntil: null });
  await page.unroute("**/api/ai/chat/stream");

  /* ---------------------------------------------------------------- 复位现场 */
  await openMenu();
  await clickPref("motion");
  await clickPref("freq");
  await closeMenu();
  const resetOk = await page.evaluate(() => ({
    motion: localStorage.getItem("kg_bunny_motion"),
    freq: localStorage.getItem("kg_bunny_freq"),
    quiet: localStorage.getItem("kg_bunny_quiet"),
    bubbles: localStorage.getItem("kg_bunny_bubbles"),
  }));
  check("收尾 · 设置项已复位为默认", resetOk.motion !== "calm" && resetOk.freq !== "low" && resetOk.quiet !== "1" && resetOk.bubbles !== "0", JSON.stringify(resetOk));
  await page.waitForTimeout(600);
  const afterResetTimers = await page.evaluate(() => window.__kgLongTimers ?? []);
  const afterReset = afterResetTimers[afterResetTimers.length - 1] ?? 0;
  check(
    "W8 复位后回到标准频率区间",
    afterReset >= 60_000 && afterReset <= 180_000,
    `delay=${Math.round(afterReset)}`,
  );
} catch (error) {
  check("脚本执行未中断", false, String(error?.message ?? error));
} finally {
  try {
    if (context) {
      // 清理：临时知识、mock 模型、默认模型还原
      const demo = await prisma.user.findUnique({ where: { email: EMAIL } });
      if (demo) {
        const removed = await prisma.knowledge.deleteMany({ where: { userId: demo.id, title: { startsWith: TMP_TITLE } } });
        if (removed.count > 0) console.log(`清理：删除临时知识 ${removed.count} 条`);
        const models = await prisma.aIModel.findMany({ where: { userId: demo.id, name: "Mock 桌宠接线" } });
        for (const item of models) {
          await prisma.aIModel.delete({ where: { id: item.id } }).catch(() => {});
        }
        const chats = await prisma.aIConversation.deleteMany({ where: { userId: demo.id, title: { contains: TMP_TITLE } } });
        if (chats.count > 0) console.log(`清理：删除临时会话 ${chats.count} 条`);
      }
      const leftover = await prisma.aIModel.count({ where: { name: "Mock 桌宠接线" } });
      if (leftover > 0) console.log(`警告：仍有 ${leftover} 个 mock 模型未清理`);
    }
  } catch (error) {
    console.log(`清理失败：${String(error?.message ?? error)}`);
  }
  await prisma.$disconnect().catch(() => {});
  if (browser) await browser.close();
  mock.close();
}

console.log(`\n[verify-bunny-wiring] PASS ${pass} / FAIL ${fail}`);
if (fail > 0) process.exit(1);
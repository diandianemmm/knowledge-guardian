/**
 * 3.2 · P10.6 双浏览器兼容实测（Firefox + WebKit）
 *
 * 覆盖：
 *  1) 关键页面可渲染、无 JS 报错：/dashboard、/knowledge、/settings
 *  2) backdrop-filter 支持情况（含 -webkit- 前缀），并确认顶栏毛玻璃有实测回退不糊
 *  3) color-scheme 计算结果
 *  4) 深浅主题切换后 body 背景真实变化
 *  5) 1440 / 390 宽度无横向溢出
 *  6) 双浏览器截图（test-results/p10.6-compat/）
 *
 * 前置：实例运行中（默认 3100，登录演示账户）；用法 node scripts/verify-compat.mjs [BASE]
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { firefox, webkit } from "playwright-core";

const BASE = process.argv[2] ?? "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const OUT = path.join(process.cwd(), "test-results", "p10.6-compat");

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

await fs.mkdir(OUT, { recursive: true });
const report = { generatedAt: new Date().toISOString(), base: BASE, browsers: {} };

for (const [name, type] of [
  ["firefox", firefox],
  ["webkit", webkit],
]) {
  let browser;
  try {
    browser = await type.launch();
  } catch (error) {
    check(`${name} 浏览器可启动`, false, String(error?.message ?? error).slice(0, 120));
    continue;
  }
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const login = await context.request.post(`${BASE}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
  const cookies = await context.cookies();
  await context.addCookies(cookies.map((item) => ({ ...item, secure: false })));
  check(`${name} 登录成功`, login.status() === 200, `status=${login.status()}`);

  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err.message).slice(0, 120)));

  const supports = await page.evaluate(() => ({
    backdrop: CSS.supports("backdrop-filter: blur(2px)"),
    webkitBackdrop: CSS.supports("-webkit-backdrop-filter: blur(2px)"),
    colorSchemeDark: CSS.supports("color-scheme: dark"),
  })).catch(() => null);

  for (const route of ["/dashboard", "/knowledge", "/settings"]) {
    await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    const mainVisible = await page.locator("main").count();
    check(`${name} ${route} 渲染主区域`, mainVisible === 1);
    await page.screenshot({ path: path.join(OUT, `${name}${route.replace(/\//g, "-")}.png`), fullPage: false });
  }

  check(`${name} 无未捕获 JS 报错`, errors.length === 0, errors.slice(0, 2).join(" | "));

  // 毛玻璃：至少一种前缀被支持，且顶栏计算样式不是 none
  const headerStyle = await page.evaluate(() => {
    const header = document.querySelector("header");
    if (!header) return null;
    const style = getComputedStyle(header);
    const value = style.backdropFilter || style.webkitBackdropFilter || "";
    return { value, colorScheme: getComputedStyle(document.documentElement).colorScheme };
  });
  check(
    `${name} 支持 backdrop-filter（含 -webkit- 前缀）`,
    Boolean(supports?.backdrop || supports?.webkitBackdrop),
    `backdrop=${supports?.backdrop} webkit=${supports?.webkitBackdrop}`,
  );
  check(`${name} 顶栏毛玻璃已生效`, Boolean(headerStyle?.value) && headerStyle.value !== "none", headerStyle?.value ?? "none");
  check(`${name} color-scheme 已声明`, Boolean(headerStyle?.colorScheme), headerStyle?.colorScheme ?? "none");

  // 主题切换：浅色后 body 背景应变亮
  const csrf = cookies.find((item) => item.name === "kg_csrf")?.value ?? "";
  const headers = { "X-CSRF-Token": csrf, Origin: BASE };
  const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await context.request.patch(`${BASE}/api/settings`, { headers, data: { theme: "light" } });
  await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const luminance = (rgb) => {
    const parts = rgb.match(/\d+/g)?.map(Number) ?? [0, 0, 0];
    return parts[0] * 0.299 + parts[1] * 0.587 + parts[2] * 0.114;
  };
  check(
    `${name} 浅色主题背景真实变亮`,
    luminance(lightBg) > luminance(darkBg) + 60,
    `dark=${darkBg} light=${lightBg}`,
  );
  await page.screenshot({ path: path.join(OUT, `${name}-light-dashboard.png`) });
  await context.request.patch(`${BASE}/api/settings`, { headers, data: { theme: "dark" } });

  // 响应式：1440 与 390 无横向溢出
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto(`${BASE}/knowledge`, { waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${name} ${width}px 无横向溢出`, overflow <= 1, `overflow=${overflow}`);
  }

  report.browsers[name] = { supports, header: headerStyle, errors, darkBg, lightBg };
  await browser.close();
}

await fs.writeFile(path.join(OUT, "report.json"), JSON.stringify(report, null, 2), "utf8");
console.log(`\n[verify-compat] PASS ${pass} / FAIL ${fail}`);
console.log(`截图与报告：${OUT}`);
process.exit(fail === 0 ? 0 : 1);
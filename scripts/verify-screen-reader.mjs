/**
 * 3.0.2 P3-5 补充 · 屏幕阅读器可达性（Chromium 无障碍树）验证
 *
 * 说明（如实）：本机没有 NVDA/JAWS/VoiceOver，无法做真人屏读实测；
 * 本脚本通过 CDP `Accessibility.getFullAXTree` 读取 Chromium 无障碍树——
 * 这是屏读器实际消费的数据源，可验证“会读到什么”，但不能代替真实语音输出体验。
 */
import { chromium } from "playwright-core";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
});
const cookies = await context.cookies();
await context.addCookies(cookies.map((c) => ({ ...c, secure: false })));

const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send("Accessibility.enable");

const tree = async () => {
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  return nodes
    .filter((n) => !n.ignored)
    .map((n) => ({
      role: n.role?.value ?? "",
      name: (n.name?.value ?? "").trim(),
      level: n.properties?.find((p) => p.name === "level")?.value?.value ?? null,
    }));
};

for (const path of ["/dashboard", "/knowledge", "/settings", "/audit"]) {
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  const nodes = await tree();
  const controls = nodes.filter((n) => ["button", "link", "textbox", "combobox", "checkbox"].includes(n.role));
  const unnamed = controls.filter((n) => n.name.length === 0);
  check(`${path} 控件在无障碍树中均有可读名`, unnamed.length === 0, `unnamed=${unnamed.length}/${controls.length}`);
  const navs = nodes.filter((n) => n.role === "navigation").map((n) => n.name);
  check(`${path} 主导航地标有名称`, navs.includes("主导航"), navs.join("|"));
  const headings = nodes.filter((n) => n.role === "heading");
  check(`${path} 存在标题层级`, headings.length > 0 && headings.some((h) => Number(h.level) <= 2), `headings=${headings.length}`);
  check(`${path} 存在主区域`, nodes.some((n) => n.role === "main"));
}

// 移动视口：底部导航应以“移动端底部导航”暴露
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
await mobile.request.post(`${BASE}/api/auth/login`, { data: { email: "demo@kg.local", password: "DemoKnowledge#2026" } });
const mcookies = await mobile.cookies();
await mobile.addCookies(mcookies.map((c) => ({ ...c, secure: false })));
const mp = await mobile.newPage();
await mp.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
const mcdp = await mobile.newCDPSession(mp);
await mcdp.send("Accessibility.enable");
const mNodes = (await mcdp.send("Accessibility.getFullAXTree")).nodes.filter((n) => !n.ignored);
const mNavs = mNodes.filter((n) => n.role?.value === "navigation").map((n) => (n.name?.value ?? "").trim());
check("390px 底部导航以名称暴露", mNavs.includes("移动端底部导航"), mNavs.join("|"));
await mobile.close();

// 命令面板：dialog 有名称、搜索框有名称、Esc 关闭
await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
await page.keyboard.press("Control+k");
await page.waitForTimeout(500);
let nodes = await tree();
const dialogs = nodes.filter((n) => n.role === "dialog");
check("搜索面板以 dialog 暴露且带名称", dialogs.length > 0 && dialogs.every((d) => d.name.length > 0), dialogs.map((d) => d.name).join("|"));
const searchBox = nodes.find((n) => n.role === "textbox" || n.role === "searchbox");
check("搜索输入框有可读名", Boolean(searchBox?.name), searchBox?.name ?? "(none)");
await page.keyboard.press("Escape");
await page.waitForTimeout(400);
nodes = await tree();
check("Esc 后 dialog 已从无障碍树移除", !nodes.some((n) => n.role === "dialog"));

// 知识详情：打开预览 Drawer，确认 dialog 名称与正文可读
await page.goto(`${BASE}/knowledge`, { waitUntil: "networkidle" });
const preview = page.locator('[data-testid="knowledge-preview"]').first();
if ((await preview.count()) > 0) {
  await preview.click();
  await page.waitForTimeout(500);
  nodes = await tree();
  const drawer = nodes.find((n) => n.role === "dialog");
  check("预览 Drawer 以 dialog 暴露", Boolean(drawer), drawer?.name ?? "(none)");
  check("Drawer 有可读名称", Boolean(drawer?.name), drawer?.name ?? "");
  const text = await page.locator('[role="dialog"]').innerText().catch(() => "");
  check("Drawer 正文进入无障碍树（可被朗读）", text.length > 20, `len=${text.length}`);
} else {
  check("知识页存在预览入口", false, "未找到 knowledge-preview");
}

await browser.close();
console.log(`\n[verify-screen-reader] PASS ${pass} / FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);
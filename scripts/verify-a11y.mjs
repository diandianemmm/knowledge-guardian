/**
 * 3.0.2 P3-5 · 基础无障碍审计
 * 覆盖：lang/main/nav 地标、交互元素可读名、输入框标签、图片 alt、键盘 Tab 可达与焦点可见、关键文本对比度。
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

const audit = async (path) => {
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const visible = (el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const name = (el) =>
      (el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent || el.getAttribute("alt") || "").trim();

    const unnamedButtons = [...document.querySelectorAll("button")].filter((el) => visible(el) && !name(el)).length;
    const unnamedLinks = [...document.querySelectorAll("a")].filter((el) => visible(el) && !name(el)).length;
    const unlabeledInputs = [...document.querySelectorAll("input,textarea,select")].filter((el) => {
      if (!visible(el)) return false;
      const id = el.getAttribute("id");
      const labelled = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.getAttribute("placeholder");
      const byFor = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
      return !(labelled || byFor || el.closest("label"));
    }).length;
    const imgsNoAlt = [...document.querySelectorAll("img")].filter((el) => !el.getAttribute("alt") && el.getAttribute("aria-hidden") !== "true").length;

    const parse = (color) => {
      const m = color.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const [r, g, b, a = 1] = m[1].split(",").map((v) => Number(v.trim()));
      return { r, g, b, a };
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const bgOf = (el) => {
      let node = el;
      while (node) {
        const s = getComputedStyle(node).backgroundColor;
        const c = parse(s);
        if (c && c.a > 0.5) return c;
        node = node.parentElement;
      }
      return { r: 8, g: 11, b: 18, a: 1 };
    };
    const sample = document.querySelector("h1") || document.querySelector("h2") || document.body;
    const fg = parse(getComputedStyle(sample).color);
    const bg = bgOf(sample);
    let ratio = null;
    if (fg && bg) {
      const l1 = lum(fg);
      const l2 = lum(bg);
      ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    return {
      lang: document.documentElement.lang,
      hasMain: Boolean(document.querySelector("main")),
      navLabels: [...document.querySelectorAll("nav")].map((n) => n.getAttribute("aria-label") || ""),
      unnamedButtons,
      unnamedLinks,
      unlabeledInputs,
      imgsNoAlt,
      ratio: ratio ? Number(ratio.toFixed(2)) : null,
      title: document.title,
    };
  });
};

const pages = ["/dashboard", "/knowledge", "/ai", "/settings", "/graph", "/audit", "/links", "/taxonomy", "/memories"];
let worst = { ratio: 99, path: "" };
for (const path of pages) {
  const r = await audit(path);
  check(`${path} 有 lang 与 main 地标`, r.lang.startsWith("zh") && r.hasMain, `lang=${r.lang} main=${r.hasMain}`);
  check(`${path} nav 均有 aria-label`, r.navLabels.every((label) => label.length > 0), r.navLabels.join("|"));
  check(`${path} 无未命名按钮`, r.unnamedButtons === 0, `unnamed=${r.unnamedButtons}`);
  check(`${path} 无未命名链接`, r.unnamedLinks === 0, `unnamed=${r.unnamedLinks}`);
  check(`${path} 输入控件均有标签/占位`, r.unlabeledInputs === 0, `unlabeled=${r.unlabeledInputs}`);
  check(`${path} 图片均有 alt`, r.imgsNoAlt === 0, `noAlt=${r.imgsNoAlt}`);
  if (r.ratio !== null && r.ratio < worst.ratio) worst = { ratio: r.ratio, path };
  check(`${path} 主标题对比度 ≥ 3:1`, r.ratio === null || r.ratio >= 3, `ratio=${r.ratio}`);
}

const login = await context.newPage();
await login.goto(`${BASE}/login`, { waitUntil: "networkidle" });
const loginLang = await login.evaluate(() => document.documentElement.lang);
check("/login 有 lang 与主标题", loginLang.startsWith("zh") && Boolean(await login.locator("h1, h2").count()));

// 键盘可达：Tab 5 次焦点持续前移且焦点可见
await page.goto(`${BASE}/knowledge`, { waitUntil: "networkidle" });
const focusSteps = [];
for (let i = 0; i < 5; i += 1) {
  await page.keyboard.press("Tab");
  focusSteps.push(
    await page.evaluate(() => {
      const el = document.activeElement;
      const style = el ? getComputedStyle(el) : null;
      return {
        tag: el?.tagName ?? "",
        text: (el?.getAttribute("aria-label") || el?.textContent || "").trim().slice(0, 18),
        outline: style?.outlineStyle ?? "",
        width: style?.outlineWidth ?? "",
      };
    }),
  );
}
check("Tab 焦点进入页面控件", focusSteps.every((s) => s.tag !== "BODY"), focusSteps.map((s) => s.tag).join(">"));
check(
  "焦点具有可见轮廓",
  focusSteps.some((s) => s.outline !== "none" && s.width !== "0px"),
  focusSteps.map((s) => `${s.outline}:${s.width}`).join("|"),
);

await browser.close();
console.log(`\n[verify-a11y] PASS ${pass} / FAIL ${fail} · 最低对比度 ${worst.ratio}（${worst.path}）`);
process.exit(fail === 0 ? 0 : 1);
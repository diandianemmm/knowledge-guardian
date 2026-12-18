/** 3.0.2 P1-2 · 设置页「备份与恢复」分区 UI 验证 + 截图 */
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

const csrf = cookies.find((c) => c.name === "kg_csrf")?.value ?? "";
const headers = { "X-CSRF-Token": csrf, Origin: BASE };
const page = await context.newPage();
await page.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
const nav = page.locator("#backup-nav, a[href='#backup'], button:has-text('备份与恢复')").first();
check("侧栏出现「备份与恢复」锚点", await nav.count() > 0);
const body = await page.locator("body").innerText();
check("设置页包含备份说明", body.includes("VACUUM INTO") && body.includes("SHA-256"), body.slice(0, 60));
check("显示创建备份按钮", await page.locator('[data-testid="backup-create"]').count() > 0);

await page.locator('[data-testid="backup-create"]').click();
await page.waitForTimeout(2500);
const after = await page.locator("body").innerText();
check("界面创建后出现备份行", after.includes("kg-") && after.includes("就绪"), after.match(/kg-[^\s]+\.db/)?.[0] ?? "未找到");
check("显示恢复命令", after.includes("npm run db:restore"));

await page.locator("#backup").screenshot({ path: "test-results/settings-backup.png" });
await page.screenshot({ path: "test-results/settings-backup-full.png", fullPage: false });

// 清理界面创建的备份
const list = await context.request.get(`${BASE}/api/backups`);
const items = (await list.json())?.data?.items ?? [];
for (const row of items) {
  await context.request.delete(`${BASE}/api/backups/${row.id}`, { headers });
}
const left = (await (await context.request.get(`${BASE}/api/backups`)).json())?.data?.items ?? [];
check("清理后备份列表为空", left.length === 0, `items=${left.length}`);

await browser.close();
console.log(`\n[verify-backup-ui] PASS ${pass} / FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);
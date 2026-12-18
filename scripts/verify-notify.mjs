/**
 * 3.2 · P10.6 通知中心验证
 *
 * 覆盖：
 *  1) 新账户通知为空（不预置假数据）
 *  2) 真实事件产生通知：创建备份 → data 类通知 + 未读计数
 *  3) 单条已读 / 全部已读，未读计数与界面徽标同步
 *  4) 用户隔离：另一账户看不到该通知
 *  5) 界面：铃铛徽标、面板分类、空态
 *  6) 清理：通知与备份文件不留残留
 *
 * 前置：ALLOW_RATE_LIMIT_BYPASS=true 启动实例；用法 node scripts/verify-notify.mjs [BASE]
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.argv[2] ?? "http://127.0.0.1:3101";
const stamp = Date.now();
const EMAIL_A = `notify-a-${stamp}@kg.local`;
const EMAIL_B = `notify-b-${stamp}@kg.local`;
const PASSWORD = "NotifyProbe#2026";

const prisma = new PrismaClient();
let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });
const backupFiles = [];

async function registerAndLogin(email) {
  const context = await browser.newContext();
  const reg = await context.request.post(`${BASE}/api/auth/register`, {
    data: { email, password: PASSWORD, name: email.split("@")[0] },
  });
  if (reg.status() !== 200) throw new Error(`注册失败 ${reg.status()}: ${await reg.text()}`);
  const login = await context.request.post(`${BASE}/api/auth/login`, { data: { email, password: PASSWORD } });
  if (login.status() !== 200) throw new Error(`登录失败 ${login.status()}`);
  const cookies = await context.cookies();
  await context.addCookies(cookies.map((item) => ({ ...item, secure: false })));
  const csrf = cookies.find((item) => item.name === "kg_csrf")?.value ?? "";
  return { context, csrf, headers: { "X-CSRF-Token": csrf, Origin: BASE } };
}

try {
  // ===== 1. 新账户通知为空 =====
  const a = await registerAndLogin(EMAIL_A);
  const empty = await a.context.request.get(`${BASE}/api/notifications`, { headers: a.headers });
  const emptyBody = await empty.json();
  check("新账户通知列表为空", empty.status() === 200 && (emptyBody.data?.items ?? []).length === 0);
  check("新账户未读为 0", emptyBody.data?.unread === 0, `unread=${emptyBody.data?.unread}`);

  // ===== 2. 备份事件产生 data 通知 =====
  const backup = await a.context.request.post(`${BASE}/api/backups`, { headers: a.headers, data: { note: "P10.6 通知验证" } });
  const backupBody = await backup.json();
  check("创建备份成功", backup.status() === 200, `status=${backup.status()}`);
  if (backupBody?.data?.item?.filename) backupFiles.push(backupBody.data.item.filename);

  const afterBackup = await a.context.request.get(`${BASE}/api/notifications`, { headers: a.headers });
  const afterBody = await afterBackup.json();
  const items = afterBody.data?.items ?? [];
  const item = items[0];
  check("备份产生 1 条通知", items.length === 1, `items=${items.length}`);
  check("通知分类为 data", item?.kind === "data", `kind=${item?.kind}`);
  check("通知标题为「备份已完成」", item?.title === "备份已完成", item?.title);
  check("通知未读数 1 且分类计数一致", afterBody.data?.unread === 1 && afterBody.data?.counts?.data === 1, `unread=${afterBody.data?.unread} data=${afterBody.data?.counts?.data}`);
  check("通知带跳转地址（设置备份区）", item?.href === "/settings#backup", item?.href);

  // ===== 3. 单条已读 =====
  const mark = await a.context.request.post(`${BASE}/api/notifications`, { headers: a.headers, data: { id: item.id } });
  const markBody = await mark.json();
  check("单条已读后未读归零", markBody.data?.unread === 0 && markBody.data?.updated === 1, `updated=${markBody.data?.updated} unread=${markBody.data?.unread}`);
  const reread = await a.context.request.get(`${BASE}/api/notifications`, { headers: a.headers });
  const rereadBody = await reread.json();
  check("已读标记持久化", rereadBody.data?.items?.[0]?.read === true);

  // ===== 4. 再次备份 + 全部已读 =====
  const backup2 = await a.context.request.post(`${BASE}/api/backups`, { headers: a.headers, data: { note: "P10.6 通知验证 2" } });
  const backup2Body = await backup2.json();
  if (backup2Body?.data?.item?.filename) backupFiles.push(backup2Body.data.item.filename);
  const beforeAll = await a.context.request.get(`${BASE}/api/notifications`, { headers: a.headers });
  const beforeAllBody = await beforeAll.json();
  check("第二次备份后未读为 1", beforeAllBody.data?.unread === 1, `unread=${beforeAllBody.data?.unread}`);
  const markAll = await a.context.request.post(`${BASE}/api/notifications`, { headers: a.headers, data: { all: true } });
  const markAllBody = await markAll.json();
  check("全部已读更新 1 条且未读归零", markAllBody.data?.updated === 1 && markAllBody.data?.unread === 0, `updated=${markAllBody.data?.updated} unread=${markAllBody.data?.unread}`);

  // ===== 5. 用户隔离 =====
  const b = await registerAndLogin(EMAIL_B);
  const isolated = await b.context.request.get(`${BASE}/api/notifications`, { headers: b.headers });
  const isolatedBody = await isolated.json();
  check("另一账户看不到该通知", (isolatedBody.data?.items ?? []).length === 0 && isolatedBody.data?.unread === 0, `items=${(isolatedBody.data?.items ?? []).length}`);

  // ===== 6. 界面：徽标与面板 =====
  const pageA = await a.context.newPage();
  // 让 A 账户再产生一条未读，便于观察徽标
  await a.context.request.post(`${BASE}/api/backups`, { headers: a.headers, data: { note: "P10.6 通知验证 3" } }).then(async (response) => {
    const body = await response.json();
    if (body?.data?.item?.filename) backupFiles.push(body.data.item.filename);
  });
  await pageA.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
  await pageA.waitForTimeout(900);
  const badge = await pageA.locator('[data-testid="notify-badge"]').innerText().catch(() => "");
  check("顶栏铃铛显示未读徽标", badge.trim() === "1", `badge=${badge.trim()}`);
  await pageA.locator('[data-testid="notify-bell"]').click();
  await pageA.waitForTimeout(600);
  const panelVisible = await pageA.locator('[data-testid="notify-panel"]').count();
  check("点击铃铛打开通知面板", panelVisible === 1);
  const kindChip = await pageA.locator('[data-testid="notify-kind-data"]').count();
  check("面板提供分类筛选（含数据类）", kindChip === 1);
  const rowCount = await pageA.locator('[data-testid^="notify-item-"]').count();
  check("面板列出真实通知条目", rowCount >= 3, `rows=${rowCount}`);
  await pageA.locator('[data-testid="notify-mark-all"]').click();
  await pageA.waitForTimeout(500);
  const badgeGone = await pageA.locator('[data-testid="notify-badge"]').count();
  check("全部已读后徽标消失", badgeGone === 0);
  await pageA.locator('[data-testid="notify-kind-ai"]').click();
  await pageA.waitForTimeout(300);
  const aiEmpty = await pageA.locator('[data-testid="notify-empty"]').count();
  check("无 AI 通知的分类显示空态", aiEmpty === 1);

  // ===== 7. system：备份保留策略清理（P10.6 追加触发点）=====
  // A 账户此时有 3 份备份（步骤 2/4/6），再建 3 份，第 6 份起触发 BACKUP_KEEP=5 清理
  for (let i = 4; i <= 6; i += 1) {
    const res = await a.context.request.post(`${BASE}/api/backups`, {
      headers: a.headers,
      data: { note: `P10.6 保留策略 ${i}` },
    });
    const body = await res.json().catch(() => ({}));
    if (body?.data?.item?.filename) backupFiles.push(body.data.item.filename);
  }
  const afterKeep = await a.context.request.get(`${BASE}/api/notifications`, { headers: a.headers });
  const keepBody = await afterKeep.json();
  const systemItem = (keepBody.data?.items ?? []).find((row) => row.kind === "system");
  check("保留策略清理产生 system 通知", Boolean(systemItem) && systemItem.title.includes("清理"), systemItem?.title ?? "无");
  check("system 通知写明清理份数", /本次清理 \d+ 份/.test(systemItem?.body ?? ""), systemItem?.body ?? "");
  check("system 通知分类计数可见", (keepBody.data?.counts?.system ?? 0) >= 1, `counts.system=${keepBody.data?.counts?.system}`);

  // ===== 8. ai：索引重建任务终态（P10.6 追加触发点）=====
  const queued = await a.context.request.post(`${BASE}/api/ai/index`, {
    headers: a.headers,
    data: { action: "queue" },
  });
  const queuedBody = await queued.json().catch(() => ({}));
  check("索引重建任务已入队", queued.status() === 200 && Boolean(queuedBody?.data?.taskId), `status=${queued.status()}`);
  let taskStatus = "";
  for (let i = 0; i < 40; i += 1) {
    const statusRes = await a.context.request.get(`${BASE}/api/ai/index`, { headers: a.headers });
    const statusBody = await statusRes.json().catch(() => ({}));
    taskStatus = statusBody?.data?.lastTask?.status ?? "";
    if (taskStatus === "done" || taskStatus === "failed") break;
    await pageA.waitForTimeout(1000);
  }
  check("索引任务到达终态", taskStatus === "done" || taskStatus === "failed", `status=${taskStatus}`);
  const afterIndex = await a.context.request.get(`${BASE}/api/notifications`, { headers: a.headers });
  const indexBody = await afterIndex.json();
  const aiItem = (indexBody.data?.items ?? []).find((row) => row.kind === "ai");
  check("索引任务终态产生 ai 通知", Boolean(aiItem), aiItem?.title ?? "无");
  check("ai 通知分类计数可见", (indexBody.data?.counts?.ai ?? 0) >= 1, `counts.ai=${indexBody.data?.counts?.ai}`);
  check("ai 通知跳转到模型管理", aiItem?.href === "/ai/models", aiItem?.href ?? "");
} catch (error) {
  check("脚本执行未中断", false, String(error?.message ?? error));
} finally {
  // 清理：通知随用户级联删除；备份行与磁盘文件单独清理
  for (const email of [EMAIL_A, EMAIL_B]) {
    const user = await prisma.user.findFirst({ where: { email } });
    if (!user) continue;
    await prisma.backup.deleteMany({ where: { userId: user.id } }).catch(() => undefined);
    await prisma.notification.deleteMany({ where: { userId: user.id } }).catch(() => undefined);
    await prisma.user.delete({ where: { id: user.id } }).catch(() => undefined);
  }
  for (const filename of backupFiles) {
    await fs.unlink(path.join(process.cwd(), "storage", "backups", filename)).catch(() => undefined);
    await fs.unlink(path.join(process.cwd(), "storage", "backups", `${filename}.manifest.json`)).catch(() => undefined);
  }
  const leftoverUsers = await prisma.user.count({ where: { email: { in: [EMAIL_A, EMAIL_B] } } });
  const leftoverNotifs = await prisma.notification.count({ where: { title: { contains: "备份已完成" }, user: { email: { in: [EMAIL_A, EMAIL_B] } } } });
  check("测试账户与通知已清理", leftoverUsers === 0 && leftoverNotifs === 0, `users=${leftoverUsers} notifs=${leftoverNotifs}`);
  await browser.close();
  await prisma.$disconnect();
}

console.log(`\n[verify-notify] PASS ${pass} / FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);
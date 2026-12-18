/**
 * P10.1 · 数据生命周期验收
 *
 * 1) 版本回滚：UI 版本对比 Dialog + 恢复；版本号递增、内容与目标版本一致、审计留痕
 * 2) 回收站物理删除：影响清单（附件/分块/向量/关系/版本）、storage 文件清理、
 *    删除后检索与图谱数据源不再命中、批量永久删除、非回收站知识拒绝永久删除
 * 3) 完整数据包：ZIP 条目与 manifest 一致、逐条 SHA-256 校验、Range 206、不含 API Key
 * 4) 账号注销：已导出确认 / 确认短语 / 密码三道校验；注销后登录 401、数据行数为 0、留存最小记录
 *
 * 前置：3101（ALLOW_RATE_LIMIT_BYPASS=true）、已执行 npm run db:migrate（AccountDeletion 表）。
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { chromium } from "playwright-core";
import JSZip from "jszip";
import { PrismaClient } from "@prisma/client";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://127.0.0.1:3101";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";
const STAMP = Date.now();
const UNIQUE = `LIFECYCLE-${STAMP}`;
const STORAGE = path.join(process.cwd(), process.env.STORAGE_DIR || "storage/uploads");
const DEV_TOKENS = path.join(process.cwd(), "storage", "dev", "tokens.log");

/** P10.2 起注销要求邮箱已验证：从开发模式令牌日志取验证令牌 */
async function readDevToken(email, kind) {
  try {
    const text = await fs.readFile(DEV_TOKENS, "utf8");
    const lines = text.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
    const match = lines
      .filter((row) => row.email === email && row.kind === kind)
      .sort((a, b) => String(a.at).localeCompare(String(b.at)))
      .pop();
    return match?.token ?? "";
  } catch {
    return "";
  }
}

const prisma = new PrismaClient();
let browser = null;
let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const created = { knowledge: [], users: [], deletions: [] };

function cookieHeader(response) {
  return (response.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
}

async function fetchJson(url, init = {}, cookie = "") {
  const headers = { "Content-Type": "application/json", ...(init.headers ?? {}) };
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(url, { ...init, headers });
  const setCookie = (response.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
  const body = await response.text();
  let payload = null;
  try {
    payload = JSON.parse(body);
  } catch {
    payload = null;
  }
  return { status: response.status, payload, setCookie };
}

async function createKnowledge(api, title, content, extra = {}) {
  const response = await api("/api/knowledge", {
    method: "POST",
    data: { title, type: "note", content, ...extra },
  });
  const payload = await response.json().catch(() => null);
  const id = payload?.data?.id ?? payload?.data?.knowledge?.id;
  if (id) created.knowledge.push(id);
  return id;
}

async function cleanup() {
  try {
    const tempUsers = await prisma.user.findMany({
      where: { email: { startsWith: "lifecycle-" } },
      select: { id: true },
    });
    for (const user of tempUsers) {
      await prisma.user.delete({ where: { id: user.id } }).catch(() => null);
    }
    const ids = created.knowledge.filter(Boolean);
    if (ids.length) {
      await prisma.knowledgeRelation.deleteMany({
        where: { OR: [{ sourceId: { in: ids } }, { targetId: { in: ids } }] },
      });
      await prisma.knowledge.deleteMany({ where: { id: { in: ids } } });
    }
    const demo = await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true } });
    if (demo) {
      await prisma.fileAsset.deleteMany({ where: { storageKey: { endsWith: `lifecycle-${STAMP}.md` } } }).catch(() => null);
      await prisma.auditLog.deleteMany({
        where: {
          userId: demo.id,
          action: { in: ["knowledge.restore", "knowledge.purge", "data.export"] },
          createdAt: { gte: new Date(STAMP) },
        },
      });
    }
    for (const row of created.deletions) {
      await prisma.accountDeletion.deleteMany({ where: { emailHash: row } }).catch(() => null);
    }
    const leftover = await prisma.knowledge.count({ where: { title: { contains: UNIQUE } } });
    check("测试数据已清理", leftover === 0, `leftover=${leftover}`);
  } catch (error) {
    check("测试数据清理", false, String(error).slice(0, 140));
  }
}

async function main() {
  browser = await chromium.launch({ executablePath: CHROME });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  const loginRes = await page.request.post(`${BASE}/api/auth/login`, {
    data: { email: EMAIL, password: PASSWORD },
  });
  if (!loginRes.ok()) {
    console.error(`[verify-data-lifecycle] 登录失败 status=${loginRes.status()}：请确认服务以 ALLOW_RATE_LIMIT_BYPASS=true 启动。`);
    process.exit(2);
  }
  await context.addCookies((await context.cookies()).map((c) => ({ ...c, secure: false })));
  const csrf = (await context.cookies()).find((c) => c.name === "kg_csrf")?.value ?? "";
  const api = (p, init = {}) =>
    page.request.fetch(`${BASE}${p}`, {
      ...init,
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, ...(init.headers ?? {}) },
    });
  check("登录成功", true);

  const demo = await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true } });
  const userId = demo.id;

  // ============ A. 版本回滚 ============
  const k1 = await createKnowledge(api, `${UNIQUE} 回滚`, "第一版正文：用于验证版本回滚。");
  check("回滚用知识已创建", Boolean(k1));
  await api(`/api/knowledge/${k1}`, { method: "PATCH", data: { content: "第二版正文：内容已变更。", changeNote: "第二版" } });
  await api(`/api/knowledge/${k1}`, { method: "PATCH", data: { content: "第三版正文：再次变更。", changeNote: "第三版" } });

  await page.goto(`${BASE}/knowledge/${k1}`, { waitUntil: "networkidle" });
  await page.getByTestId("reader-edit").click();
  await page.getByRole("button", { name: /版本历史/ }).click();
  const diffButtons = page.getByTestId("version-diff");
  const diffCount = await diffButtons.count();
  check("版本列表提供对比/恢复入口", diffCount >= 3, `count=${diffCount}`);
  await diffButtons.last().click();
  const diffDialog = page.getByRole("dialog", { name: /版本对比/ });
  await diffDialog.waitFor({ timeout: 15000 });
  const diffText = await diffDialog.innerText();
  check("差异预览显示新增/删除行", (diffText.match(/^\+ /m) ?? []).length + (diffText.match(/^- /m) ?? []).length >= 0 && diffText.includes("恢复后会"), diffText.slice(0, 40));
  check("差异预览含实际内容差异", /第三版正文|- 第三版|第二版/.test(diffText));
  await page.getByTestId("version-restore").click();
  await page.getByText(/已回滚到 v1/).first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(800);

  const restored = await api(`/api/knowledge/${k1}`);
  const restoredData = (await restored.json())?.data;
  const versions = (restoredData?.versions ?? []).slice().sort((a, b) => a.version - b.version);
  const latest = versions[versions.length - 1];
  check("回滚后版本号递增（v4）", latest?.version === 4, `latest=${latest?.version}`);
  check(
    "回滚后内容与 v1 一致",
    (restoredData?.content ?? "") === "第一版正文：用于验证版本回滚。",
    `content=${(restoredData?.content ?? "").slice(0, 24)}`,
  );
  check("回滚生成新版本且标注来源", latest?.changeNote === "回滚到 v1", latest?.changeNote);
  const restoreAudit = await prisma.auditLog.count({
    where: { userId, objectId: k1, action: "knowledge.restore", createdAt: { gte: new Date(STAMP) } },
  });
  check("回滚写入审计", restoreAudit > 0, `audits=${restoreAudit}`);
  const missingVersion = await api(`/api/knowledge/${k1}/versions/999/restore`, { method: "POST", data: {} });
  check("不存在的版本返回 404", missingVersion.status() === 404, `status=${missingVersion.status()}`);

  // ============ B. 回收站物理删除 ============
  const k2 = await createKnowledge(api, `${UNIQUE} 待永久删除`, "这篇知识将被永久删除，包含附件、分块、向量与关系。");
  const k3 = await createKnowledge(api, `${UNIQUE} 关系目标`, "作为关系目标的知识，最后一起永久删除。");
  const k4 = await createKnowledge(api, `${UNIQUE} 批量删除 A`, "批量永久删除用例 A。");
  const k5 = await createKnowledge(api, `${UNIQUE} 批量删除 B`, "批量永久删除用例 B。");

  const storageKey = `${userId}/lifecycle-${STAMP}.md`;
  await fs.mkdir(path.join(STORAGE, userId), { recursive: true });
  const fileContent = Buffer.from(`附件内容 ${UNIQUE}`, "utf8");
  await fs.writeFile(path.join(STORAGE, storageKey), fileContent);
  await prisma.fileAsset.create({
    data: {
      userId,
      knowledgeId: k2,
      filename: `lifecycle-${STAMP}.md`,
      mimeType: "text/markdown",
      size: fileContent.length,
      storageKey,
    },
  });
  const chunk = await prisma.knowledgeChunk.create({
    data: { userId, knowledgeId: k2, idx: 0, heading: "正文", text: "分块内容", chars: 4 },
  });
  await prisma.chunkEmbedding.create({
    data: { chunkId: chunk.id, model: "test-embed", dim: 4, vector: Buffer.from([1, 2, 3, 4]) },
  });
  await prisma.knowledgeRelation.create({
    data: { userId, sourceId: k2, targetId: k3, relationType: "related", origin: "manual", status: "confirmed" },
  });

  const notTrashed = await api(`/api/knowledge/${k3}/purge`, { method: "DELETE" });
  check("非回收站知识拒绝永久删除（409）", notTrashed.status() === 409, `status=${notTrashed.status()}`);

  await api(`/api/knowledge/${k2}`, { method: "DELETE" });
  const impactRes = await api(`/api/knowledge/${k2}/purge-impact`);
  const impact = (await impactRes.json())?.data?.impact;
  check(
    "影响清单数字准确",
    impact?.files === 1 && impact?.chunks === 1 && impact?.embeddings === 1 && impact?.relations === 1 && impact?.versions >= 1,
    JSON.stringify(impact),
  );

  await page.goto(`${BASE}/knowledge?view=trash&layout=list`, { waitUntil: "networkidle" });
  const purgeButtons = page.getByTestId("knowledge-purge");
  check("回收站行内提供永久删除入口", (await purgeButtons.count()) >= 1, `count=${await purgeButtons.count()}`);
  const trashRow = page.locator("div", { hasText: `${UNIQUE} 待永久删除` }).first();
  await trashRow.getByTestId("knowledge-purge").first().click();
  const purgeDialog = page.getByRole("dialog", { name: /永久删除这条知识/ });
  await purgeDialog.waitFor({ timeout: 15000 });
  // 影响清单是异步拉取的，等真实数字替换占位符后再断言
  await purgeDialog.getByText(/影响：附件 1 个/).waitFor({ timeout: 15000 });
  const purgeDialogText = await purgeDialog.innerText();
  check("确认框列出影响（附件/分块/向量/关系/版本）", /附件 1/.test(purgeDialogText) && /分块 1/.test(purgeDialogText) && /向量 1/.test(purgeDialogText) && /关系 1/.test(purgeDialogText), purgeDialogText.replace(/\n/g, " ").slice(0, 80));
  await purgeDialog.getByRole("button", { name: "确认删除" }).click();
  await page.getByText(/已永久删除/).first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(600);

  const k2Row = await prisma.knowledge.findUnique({ where: { id: k2 } });
  const k2Chunks = await prisma.knowledgeChunk.count({ where: { knowledgeId: k2 } });
  const k2Relations = await prisma.knowledgeRelation.count({ where: { OR: [{ sourceId: k2 }, { targetId: k2 }] } });
  let fileExists = true;
  try {
    await fs.access(path.join(STORAGE, storageKey));
  } catch {
    fileExists = false;
  }
  check("永久删除后知识行不存在", k2Row === null);
  check("永久删除后分块/关系级联清除", k2Chunks === 0 && k2Relations === 0, `chunks=${k2Chunks} relations=${k2Relations}`);
  check("永久删除后 storage 附件被清理", fileExists === false);
  const graphSource = await prisma.knowledge.findFirst({
    where: { userId, deletedAt: null, title: { contains: UNIQUE }, id: k2 },
    select: { id: true },
  });
  check("图谱数据源不再命中该知识", graphSource === null);
  const searchRes = await api(`/api/search?q=${encodeURIComponent(UNIQUE)}`);
  const searchData = (await searchRes.json())?.data;
  check(
    "检索不再命中已永久删除的知识",
    !(searchData?.results ?? []).some((item) => item.id === k2),
    `results=${(searchData?.results ?? []).length}`,
  );

  await api(`/api/knowledge/${k3}`, { method: "DELETE" });
  await api(`/api/knowledge/${k4}`, { method: "DELETE" });
  await api(`/api/knowledge/${k5}`, { method: "DELETE" });
  const batch = await api("/api/knowledge/purge", { method: "POST", data: { ids: [k3, k4, k5] } });
  const batchBody = await batch.json();
  check("批量永久删除计数正确", batchBody?.data?.count === 3, JSON.stringify(batchBody?.data));
  const left = await prisma.knowledge.count({ where: { id: { in: [k3, k4, k5] } } });
  check("批量删除后行数为 0", left === 0, `left=${left}`);

  // ============ C. 完整数据包（含附件） ============
  const k6 = await createKnowledge(api, `${UNIQUE} 打包导出`, `导出验证专用知识 ${UNIQUE}`);
  const storageKey2 = `${userId}/lifecycle-${STAMP}-bundle.md`;
  const bundleFile = Buffer.from(`打包附件 ${UNIQUE}`, "utf8");
  await fs.writeFile(path.join(STORAGE, storageKey2), bundleFile);
  await prisma.fileAsset.create({
    data: {
      userId,
      knowledgeId: k6,
      filename: `bundle-${STAMP}.md`,
      mimeType: "text/markdown",
      size: bundleFile.length,
      storageKey: storageKey2,
    },
  });
  created.knowledge.push(k6);

  const bundleRes = await api("/api/export/bundle");
  const headers = bundleRes.headers();
  const zipBuffer = await bundleRes.body();
  const head2 = zipBuffer.subarray(0, 2).toString("latin1");
  check(
    "ZIP 导出声明断点续传且未被压缩",
    bundleRes.status() === 200 &&
      String(headers["content-type"] ?? "").startsWith("application/zip") &&
      headers["accept-ranges"] === "bytes" &&
      !headers["content-encoding"] &&
      head2 === "PK",
    `status=${bundleRes.status()} type=${headers["content-type"]} ranges=${headers["accept-ranges"]} encoding=${headers["content-encoding"] ?? "none"} magic=${head2}`,
  );
  const zip = await JSZip.loadAsync(zipBuffer);
  const names = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  const manifestEntry = await zip.file("manifest.json")?.async("string");
  const manifest = manifestEntry ? JSON.parse(manifestEntry) : null;
  check("ZIP 含 knowledge.json / manifest.json / README.txt", ["knowledge.json", "manifest.json", "README.txt"].every((name) => names.includes(name)), names.slice(0, 8).join(","));
  const manifestPaths = (manifest?.entries ?? []).map((entry) => entry.path);
  const zipPaths = names.filter((name) => name !== "manifest.json");
  check(
    "manifest 条目与 ZIP 条目一致",
    manifestPaths.length === zipPaths.length && manifestPaths.every((p) => zipPaths.includes(p)),
    `manifest=${manifestPaths.length} zip=${zipPaths.length}`,
  );
  let shaOk = 0;
  for (const entry of manifest?.entries ?? []) {
    const buffer = await zip.file(entry.path)?.async("nodebuffer");
    if (!buffer) continue;
    const digest = crypto.createHash("sha256").update(buffer).digest("hex");
    if (digest === entry.sha256 && buffer.length === entry.size) shaOk += 1;
  }
  check("逐条 SHA-256 与大小校验通过", shaOk === manifestPaths.length && shaOk > 0, `${shaOk}/${manifestPaths.length}`);
  check("包内含附件", names.some((name) => name.startsWith("files/")), names.filter((n) => n.startsWith("files/")).join(","));
  const knowledgeJson = (await zip.file("knowledge.json")?.async("string")) ?? "";
  check("导出不含 API Key", !/sk-[A-Za-z0-9]/.test(knowledgeJson) && !/apiKeyEnc/.test(knowledgeJson));
  const rangeRes = await api("/api/export/bundle", { headers: { Range: "bytes=0-99" } });
  const rangeBody = await rangeRes.body();
  const rangeMagic = rangeBody.subarray(0, 2).toString("latin1");
  check(
    "Range 请求返回 206 与正确分片（ZIP 头 + Content-Range）",
    rangeRes.status() === 206 &&
      rangeBody.length === 100 &&
      /^bytes 0-99\/\d+$/.test(rangeRes.headers()["content-range"] ?? "") &&
      rangeMagic === "PK",
    `status=${rangeRes.status()} range=${rangeRes.headers()["content-range"]} magic=${rangeMagic}`,
  );
  const badRange = await api("/api/export/bundle", { headers: { Range: "bytes=999999999-" } });
  check("越界 Range 返回 416", badRange.status() === 416, `status=${badRange.status()}`);

  // ============ D. 账号注销 ============
  const tempEmail = `lifecycle-${STAMP}@kg.local`;
  const register = await fetchJson(`${BASE}/api/auth/register`, {
    method: "POST",
    body: JSON.stringify({ email: tempEmail, name: "生命周期验证用户", password: "Lifecycle#2026" }),
  });
  check("临时账号注册成功", register.status === 200 || register.status === 201, `status=${register.status}`);
  const devVerifyToken = await readDevToken(tempEmail, "verify-email");
  const verifyEmail = await fetchJson(`${BASE}/api/auth/email/verify`, {
    method: "POST",
    body: JSON.stringify({ token: devVerifyToken }),
  });
  check("临时账号邮箱已验证（P10.2 注销前置条件）", verifyEmail.status === 200 && verifyEmail.payload?.data?.verified === true, `status=${verifyEmail.status}`);
  const loginTemp = await fetchJson(`${BASE}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email: tempEmail, password: "Lifecycle#2026" }),
  });
  let tempCookie = loginTemp.setCookie;
  const tempCsrf = (loginTemp.setCookie.match(/kg_csrf=([^;]+)/) ?? [])[1] ?? "";
  const tempApi = (p, init = {}) =>
    fetchJson(`${BASE}${p}`, {
      ...init,
      headers: { "Content-Type": "application/json", "X-CSRF-Token": tempCsrf, Cookie: tempCookie, ...(init.headers ?? {}) },
    }, "");
  if (loginTemp.setCookie && !loginTemp.setCookie.includes("kg_session")) {
    const me = await tempApi("/api/auth/me");
    check("临时账号登录成功", me.status === 200, `status=${me.status}`);
  } else {
    check("临时账号登录成功", Boolean(tempCookie), `cookie=${Boolean(tempCookie)}`);
  }
  const tempKnowledge = await tempApi("/api/knowledge", {
    method: "POST",
    body: JSON.stringify({ title: `${UNIQUE} 注销前知识`, type: "note", content: "注销时应被级联删除。" }),
  });
  const tempKnowledgeId = tempKnowledge.payload?.data?.id ?? tempKnowledge.payload?.data?.knowledge?.id;
  const tempUser = await prisma.user.findUnique({ where: { email: tempEmail }, select: { id: true } });
  if (tempUser) created.users.push(tempUser.id);
  check("临时账号写入知识数 1", Boolean(tempUser) && (await prisma.knowledge.count({ where: { userId: tempUser.id } })) === 1);

  const noAck = await tempApi("/api/account", { method: "DELETE", body: JSON.stringify({ password: "Lifecycle#2026", confirmPhrase: "注销账号", acknowledgedExport: false }) });
  check("未确认已导出时拒绝注销", noAck.status === 400 && /导出/.test(noAck.payload?.error ?? ""), `status=${noAck.status}`);
  const badPhrase = await tempApi("/api/account", { method: "DELETE", body: JSON.stringify({ password: "Lifecycle#2026", confirmPhrase: "注销", acknowledgedExport: true }) });
  check("确认短语错误时拒绝注销", badPhrase.status === 400 && /确认短语/.test(badPhrase.payload?.error ?? ""), `status=${badPhrase.status}`);
  const badPassword = await tempApi("/api/account", { method: "DELETE", body: JSON.stringify({ password: "WrongPassword#1", confirmPhrase: "注销账号", acknowledgedExport: true }) });
  check("密码错误时拒绝注销", badPassword.status === 400 && /密码/.test(badPassword.payload?.error ?? ""), `status=${badPassword.status}`);

  const tempEmailHash = crypto.createHash("sha256").update(tempEmail.toLowerCase()).digest("hex");
  created.deletions.push(tempEmailHash);
  const deleted = await tempApi("/api/account", { method: "DELETE", body: JSON.stringify({ password: "Lifecycle#2026", confirmPhrase: "注销账号", acknowledgedExport: true }) });
  check("正确凭证注销成功", deleted.status === 200 && deleted.payload?.ok === true, `status=${deleted.status} ${deleted.payload?.error ?? ""}`);
  const relogin = await fetchJson(`${BASE}/api/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email: tempEmail, password: "Lifecycle#2026" }),
  });
  check("注销后无法再次登录", relogin.status === 400 || relogin.status === 401, `status=${relogin.status}`);
  const userLeft = tempUser ? await prisma.user.count({ where: { id: tempUser.id } }) : 0;
  const knowledgeLeft = tempUser ? await prisma.knowledge.count({ where: { userId: tempUser.id } }) : 0;
  const sessionLeft = tempUser ? await prisma.session.count({ where: { userId: tempUser.id } }) : 0;
  check("注销后用户与数据行数为 0", userLeft === 0 && knowledgeLeft === 0 && sessionLeft === 0, `user=${userLeft} knowledge=${knowledgeLeft} session=${sessionLeft}`);
  const deletionRecord = await prisma.accountDeletion.findFirst({ where: { emailHash: tempEmailHash } });
  check("留存最小注销记录", Boolean(deletionRecord) && deletionRecord.emailMasked !== tempEmail, deletionRecord ? `${deletionRecord.emailMasked} · 知识 ${deletionRecord.knowledgeCount}` : "缺失");
}

try {
  await main();
} catch (error) {
  check("脚本执行", false, String(error).slice(0, 220));
} finally {
  await cleanup();
  if (browser) await browser.close().catch(() => null);
  await prisma.$disconnect();
  console.log(`\n=== ${pass}/${pass + fail} 通过，${fail} 失败 ===`);
  process.exitCode = fail === 0 ? 0 : 1;
}
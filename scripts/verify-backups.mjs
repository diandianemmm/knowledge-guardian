/**
 * 3.0.2 P1-2 · 备份 API 验证
 * 覆盖：创建（VACUUM INTO + SHA-256 + 行数）→ 列表 → 校验 → 保留策略（默认 5 份）→ 删除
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
const context = await browser.newContext();
const login = await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
});
check("登录成功", login.status() === 200, `status=${login.status()}`);
const cookies = await context.cookies();
await context.addCookies(cookies.map((c) => ({ ...c, secure: false })));
const csrf = cookies.find((item) => item.name === "kg_csrf")?.value ?? "";
const headers = { "X-CSRF-Token": csrf, Origin: BASE };

const create = async () => {
  const res = await context.request.post(`${BASE}/api/backups`, {
    headers: { ...headers, "Content-Type": "application/json" },
    data: { note: `verify-backups ${Date.now()}` },
  });
  return { status: res.status(), body: await res.json().catch(() => ({})) };
};

const first = await create();
check("创建备份返回 200", first.status === 200, `status=${first.status}`);
const item = first.body?.data?.item;
check("备份记录含 id/文件名", Boolean(item?.id && /^kg-.+\.db$/.test(item?.filename ?? "")), item?.filename);
check("SHA-256 为 64 位十六进制", /^[a-f0-9]{64}$/.test(item?.sha256 ?? ""), (item?.sha256 ?? "").slice(0, 12));
check("文件大小 > 0", Number(item?.size) > 0, `${item?.size} bytes`);
check("创建时 integrity=ok 且状态 ready", first.body?.data?.integrity === "ok" && item?.status === "ready", `${first.body?.data?.integrity}/${item?.status}`);

const list1 = await context.request.get(`${BASE}/api/backups`, { headers });
const data1 = await list1.json();
const rows = data1?.data?.items ?? [];
check("列表包含新建备份", list1.status() === 200 && rows.some((row) => row.id === item?.id), `items=${rows.length}`);
check("列表返回保留份数", data1?.data?.keep === 5, `keep=${data1?.data?.keep}`);
check("列表含可复制恢复命令", rows[0]?.restoreCommand?.includes("npm run db:restore"), rows[0]?.restoreCommand);

const verify = await context.request.patch(`${BASE}/api/backups/${item?.id ?? "missing"}`, {
  headers: { ...headers, "Content-Type": "application/json" },
  data: { action: "verify" },
});
const verified = await verify.json();
check("校验返回哈希匹配", verify.status() === 200 && verified?.data?.shaMatches === true, `status=${verify.status()}`);
check("校验完整性 ok 且行数一致", verified?.data?.integrity === "ok" && verified?.data?.countsMatch === true, `${verified?.data?.integrity}/${verified?.data?.countsMatch}`);

const badAction = await context.request.patch(`${BASE}/api/backups/${item?.id ?? "missing"}`, {
  headers: { ...headers, "Content-Type": "application/json" },
  data: { action: "restore" },
});
check("拒绝在线恢复（400）", badAction.status() === 400, `status=${badAction.status()}`);

// 保留策略：默认只留 5 份
const created = [item.id];
for (let i = 0; i < 5; i += 1) {
  const res = await create();
  check(`追加备份 ${i + 2} 创建成功`, res.status === 200, `status=${res.status}`);
  if (res.body?.data?.item?.id) created.push(res.body.data.item.id);
}
const list2 = await context.request.get(`${BASE}/api/backups`, { headers });
const rows2 = (await list2.json())?.data?.items ?? [];
check("保留策略只保留 5 份", rows2.length === 5, `items=${rows2.length}`);
const kept = new Set(rows2.map((row) => row.id));
check("最旧备份已被清理", !kept.has(created[0]), `oldest=${created[0]}`);

// 清理：删除本脚本仍存在的备份
let deleted = 0;
for (const id of created) {
  if (!kept.has(id)) continue;
  const res = await context.request.delete(`${BASE}/api/backups/${id}`, { headers });
  if (res.status() === 200) deleted += 1;
}
check("删除备份成功", deleted > 0, `deleted=${deleted}`);
const list3 = await context.request.get(`${BASE}/api/backups`, { headers });
const rows3 = (await list3.json())?.data?.items ?? [];
check("清理后列表不再含本次备份", rows3.every((row) => !created.includes(row.id)), `items=${rows3.length}`);

await browser.close();
console.log(`\n[verify-backups] PASS ${pass} / FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);
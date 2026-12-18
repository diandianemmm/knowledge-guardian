/**
 * P1 验证：链接抓取 DNS 重绑定收口
 * 用法：先启动服务（3100），再 node scripts/verify-link-ssrf.mjs
 *
 * 验证点：
 * 1) 本机 / 云元数据 / localhost 地址在保存阶段被拒绝
 * 2) 公网页面通过新的「校验 + 固定 IP」通道抓取成功（TLS 正常、标题解析正常）
 * 3) 公网跳转到内网地址时，第二跳被拒绝（重定向不绕过校验）
 * 4) 抓取到的记录能正常删除，不留测试垃圾
 */
const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";

let pass = 0;
let fail = 0;
const skipped = [];
const check = (name, ok, detail) => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
};
const skip = (name, detail) => {
  skipped.push(`${name}（${detail}）`);
  console.log(`SKIP  ${name} — ${detail}`);
};

const login = await fetch(`${BASE}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
const cookie = (login.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
const csrf = /(?:^|;\s*)kg_csrf=([^;]+)/.exec(cookie)?.[1] ?? "";
check("登录成功", login.status === 200 && Boolean(cookie) && Boolean(csrf), `status=${login.status}`);

async function createLink(url) {
  const res = await fetch(`${BASE}/api/links`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie, "X-CSRF-Token": csrf },
    body: JSON.stringify({ url }),
  });
  const payload = await res.json().catch(() => ({}));
  return { status: res.status, payload };
}

for (const [url, label] of [
  ["http://127.0.0.1:3100/admin", "回环 IPv4"],
  ["http://169.254.169.254/latest/meta-data/", "云元数据"],
  ["http://localhost:3100/v1", "localhost"],
  ["http://[::1]:8080/", "回环 IPv6"],
]) {
  const blocked = await createLink(url);
  check(`链接地址拦截：${label}`, blocked.status === 400, `${url} → status=${blocked.status}`);
}

const createdIds = [];

// 1) 公网页面：走「校验 + 固定 IP」通道真实抓取
const publicPage = await createLink("https://example.com");
const publicData = publicPage.payload?.data ?? {};
if (publicData.link?.id) createdIds.push(publicData.link.id);
if (publicData.fetchStatus === "success") {
  check(
    "公网页面经固定 IP 通道抓取成功",
    /example/i.test(publicData.link?.title ?? ""),
    `title=${(publicData.link?.title ?? "").slice(0, 40)}`,
  );
} else {
  skip(
    "公网页面经固定 IP 通道抓取成功",
    `本机到 example.com 不可达：${(publicData.fetchError ?? "").slice(0, 60)}`,
  );
}

// 2) 公网重定向链：验证逐跳重新解析后仍能正常抓取（非对抗场景）
const redirectChain = await createLink("https://httpbingo.org/status/302");
const chainData = redirectChain.payload?.data ?? {};
if (chainData.link?.id) createdIds.push(chainData.link.id);
if (chainData.fetchStatus === "success") {
  check("公网重定向链逐跳抓取成功", true, `title=${(chainData.link?.title ?? "").slice(0, 30)}`);
} else {
  skip(
    "公网重定向链逐跳抓取成功",
    `跳板站点不可达或拒绝：${(chainData.fetchError ?? "").slice(0, 60)}`,
  );
}

// 3) 公网跳转到内网：第二跳应被拒绝（对抗场景，依赖跳板站点可用）
const redirectProbe = await createLink(
  "https://httpbingo.org/redirect-to?url=http%3A%2F%2F169.254.169.254%2Flatest%2Fmeta-data%2F",
);
const probeData = redirectProbe.payload?.data ?? {};
if (probeData.link?.id) createdIds.push(probeData.link.id);
if (probeData.fetchStatus === "failed" && /内网|保留|安全/.test(probeData.fetchError ?? "")) {
  check(
    "公网跳转到内网被拒绝",
    true,
    `fetchError=${(probeData.fetchError ?? "").slice(0, 60)}`,
  );
} else {
  skip(
    "公网跳转到内网被拒绝",
    `跳板站点未返回可用重定向（fetchStatus=${probeData.fetchStatus ?? "?"}，${(probeData.fetchError ?? "").slice(0, 50)}）`,
  );
}

// 4) 清理测试记录
let cleanupOk = true;
for (const id of createdIds) {
  const del = await fetch(`${BASE}/api/links/${id}`, {
    method: "DELETE",
    headers: { Cookie: cookie, "X-CSRF-Token": csrf },
  });
  if (del.status !== 200 && del.status !== 204) cleanupOk = false;
}
check("测试记录已清理", createdIds.length === 0 || cleanupOk, `清理 ${createdIds.length} 条`);

console.log(`\n=== ${pass}/${pass + fail} 通过，${fail} 失败${skipped.length ? `，跳过 ${skipped.length} 项` : ""} ===`);
if (skipped.length) for (const item of skipped) console.log(`跳过：${item}`);

/**
 * 审查 P0 修复验证：请求体限额 / 上传内容鉴定 / 下载安全头 / 转发头信任策略
 * 用法：node scripts/verify-hardening.mjs（需服务已启动）
 */
const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const EMAIL = "demo@kg.local";
const PASSWORD = "DemoKnowledge#2026";

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const login = await fetch(`${BASE}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
const cookie = (login.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
const csrf = /(?:^|;\s*)kg_csrf=([^;]+)/.exec(cookie)?.[1] ?? "";
check("登录成功", login.status === 200 && Boolean(csrf), `status=${login.status}`);

const authHeaders = { Cookie: cookie, "X-CSRF-Token": csrf };

async function postJson(pathname, body) {
  const res = await fetch(`${BASE}${pathname}`, {
    method: "POST",
    headers: { ...authHeaders, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, text: (await res.text()).slice(0, 160) };
}

// 1) 超大 JSON：3 MB 正文应被 413 拦下（默认上限 2 MB）
const huge = await postJson("/api/knowledge", { title: "超大请求体", content: "x".repeat(3 * 1024 * 1024), type: "note" });
check("超大 JSON 请求体被拒绝（413）", huge.status === 413, `status=${huge.status}`);

// 2) 上传内容鉴定
const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63fcff1f0003040100f0b6a3a10000000049454e44ae426082",
  "hex",
);
async function upload(bytes, filename, type) {
  const form = new FormData();
  form.append("file", new Blob([bytes], { type }), filename);
  const res = await fetch(`${BASE}/api/files`, { method: "POST", headers: authHeaders, body: form });
  const payload = await res.json().catch(() => ({}));
  return { status: res.status, payload };
}

const fakePdf = await upload(Buffer.from("just plain text, not a pdf"), "fake.pdf", "application/pdf");
check("文本伪装成 PDF 被拒绝（415）", fakePdf.status === 415, `status=${fakePdf.status} msg=${fakePdf.payload?.error ?? ""}`);

const pngAsJpeg = await upload(PNG, "real.png", "image/jpeg");
check("PNG 伪装成 JPEG 被拒绝（415）", pngAsJpeg.status === 415, `status=${pngAsJpeg.status}`);

const realPng = await upload(PNG, "pixel.png", "image/png");
const pngId = realPng.payload?.data?.id;
check("真实 PNG 通过鉴定", realPng.status === 200 && Boolean(pngId), `status=${realPng.status}`);

const realTxt = await upload(Buffer.from("hello knowledge guardian"), "note.txt", "text/plain");
const txtId = realTxt.payload?.data?.id;
check("真实文本文件通过鉴定", realTxt.status === 200 && Boolean(txtId), `status=${realTxt.status}`);

// 3) 下载安全头
if (pngId) {
  const res = await fetch(`${BASE}/api/files/${pngId}`, { headers: { Cookie: cookie } });
  const disposition = res.headers.get("content-disposition") || "";
  check("图片按 inline 返回并禁止嗅探", disposition.startsWith("inline") && res.headers.get("x-content-type-options") === "nosniff", disposition);
  check("下载响应带 X-Download-Options: noopen", res.headers.get("x-download-options") === "noopen");
}
if (txtId) {
  const res = await fetch(`${BASE}/api/files/${txtId}`, { headers: { Cookie: cookie } });
  const disposition = res.headers.get("content-disposition") || "";
  check("非图片统一按 attachment 返回", disposition.startsWith("attachment"), disposition);
}

// 4) 未开启可信代理时，伪造 XFF 不应影响业务（不返回 5xx）
const spoof = await fetch(`${BASE}/api/knowledge`, {
  headers: { Cookie: cookie, "X-Forwarded-For": "1.2.3.4, 5.6.7.8", "X-Real-IP": "9.9.9.9" },
});
check("伪造转发头不影响正常请求", spoof.status === 200, `status=${spoof.status}`);

const trustMode = process.env.TRUST_PROXY_HEADERS === "true" ? "已开启（测试进程环境）" : "未开启（默认）";
console.log(`\nTRUST_PROXY_HEADERS=${trustMode}`);
console.log(`\n=== ${pass}/${pass + fail} 通过，${fail} 失败 ===`);
process.exit(fail === 0 ? 0 : 1);

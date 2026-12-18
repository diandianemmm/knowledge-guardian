/**
 * 3.0 · 文档抽取验证：DOCX/TXT 文本抽取 → 附件知识 → 分块 → 检索命中
 * 用法：EMBEDDING_PROVIDER=hash 启动服务后 node scripts/verify-extract.mjs
 */
import JSZip from "jszip";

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

const auth = { Cookie: cookie, "X-CSRF-Token": csrf };
async function call(pathname, init = {}) {
  const res = await fetch(`${BASE}${pathname}`, { ...init, headers: { ...auth, ...(init.headers || {}) } });
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 150) };
  }
  return { status: res.status, json };
}
const postJson = (path, body) =>
  call(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

async function buildDocx(text) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "nodebuffer" });
}

async function upload(bytes, filename, mime, knowledgeId) {
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mime }), filename);
  if (knowledgeId) form.append("knowledgeId", knowledgeId);
  const res = await fetch(`${BASE}/api/files`, { method: "POST", headers: auth, body: form });
  const payload = await res.json().catch(() => ({}));
  return { status: res.status, id: payload?.data?.id ?? "" };
}

const uniq = `p6${Date.now()}`;
const created = await postJson("/api/knowledge", {
  title: `附件抽取测试 ${uniq}`,
  content: "用于挂载附件",
  type: "note",
});
const sourceId = created.json?.data?.id ?? "";
check("创建承载知识", created.status === 200 && Boolean(sourceId), `status=${created.status}`);

// 1) DOCX 抽取
const docx = await buildDocx(`${uniq} 文档抽取验证：向量检索与分块索引`);
const upDocx = await upload(docx, `${uniq}.docx`, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", sourceId);
check("上传 DOCX", upDocx.status === 200 && Boolean(upDocx.id), `status=${upDocx.status}`);

const extractDocx = await call(`/api/files/${upDocx.id}/extract`, { method: "POST" });
const d = extractDocx.json?.data;
check("DOCX 抽取成功", extractDocx.status === 200 && d?.status === "done", `status=${extractDocx.status} msg=${extractDocx.json?.error || ""}`);
check("抽取出正文并分块", (d?.chars ?? 0) > 0 && (d?.chunks ?? 0) >= 1, `chars=${d?.chars} chunks=${d?.chunks} embedded=${d?.embedded}`);
check("生成附件知识", Boolean(d?.knowledgeId), `knowledgeId=${d?.knowledgeId}`);

// 2) 附件知识可检索
const retrieved = await postJson("/api/ai/retrieve", { question: `${uniq} 向量检索 分块`, limit: 8 });
const hit = (retrieved.json?.data?.items ?? []).some((item) => item.knowledgeId === d?.knowledgeId);
check("抽取文本被检索命中", hit, `mode=${retrieved.json?.data?.mode} items=${retrieved.json?.data?.items?.length}`);

// 3) TXT 抽取
const txt = Buffer.from(`${uniq} 纯文本附件：GBK 与 UTF-8 都要能读。`, "utf8");
const upTxt = await upload(txt, `${uniq}.txt`, "text/plain", sourceId);
const extractTxt = await call(`/api/files/${upTxt.id}/extract`, { method: "POST" });
check("TXT 抽取成功", extractTxt.status === 200 && extractTxt.json?.data?.status === "done", `status=${extractTxt.status}`);

// 4) 图片不支持抽取
const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63fcff1f0003040100f0b6a3a10000000049454e44ae426082",
  "hex",
);
const upPng = await upload(PNG, `${uniq}.png`, "image/png", sourceId);
const extractPng = await call(`/api/files/${upPng.id}/extract`, { method: "POST" });
check("图片抽取返回 400", extractPng.status === 400, `status=${extractPng.status} msg=${extractPng.json?.error || ""}`);

// 5) 重复抽取同一附件（幂等，版本递增而非重复建知识）
const again = await call(`/api/files/${upDocx.id}/extract`, { method: "POST" });
check("重复抽取复用同一知识", again.status === 200 && again.json?.data?.knowledgeId === d?.knowledgeId && again.json?.data?.created === false, `knowledgeId=${again.json?.data?.knowledgeId} created=${again.json?.data?.created}`);

// 清理
for (const id of [d?.knowledgeId, extractTxt.json?.data?.knowledgeId, sourceId]) {
  if (id) {
    const res = await fetch(`${BASE}/api/knowledge/${id}`, { method: "DELETE", headers: auth });
    check(`清理 ${id.slice(-6)}`, res.status === 200, `status=${res.status}`);
  }
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
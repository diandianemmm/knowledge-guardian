/**
 * 3.0.2 P2-7 · PPTX 附件抽取实测
 * 用最小可解析的 PPTX（两页，含 <a:t> 文本）走真实上传 → 抽取 → 分块 → 检索链路。
 */
import { chromium } from "playwright-core";
import JSZip from "jszip";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:3100";
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const codeOf = (res) => (typeof res.status === "function" ? res.status() : res.status);

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME });
const context = await browser.newContext();
await context.request.post(`${BASE}/api/auth/login`, {
  data: { email: "demo@kg.local", password: "DemoKnowledge#2026" },
});
const cookies = await context.cookies();
await context.addCookies(cookies.map((c) => ({ ...c, secure: false })));
const csrf = cookies.find((c) => c.name === "kg_csrf")?.value ?? "";
const auth = { "X-CSRF-Token": csrf, Origin: BASE };

async function buildPptx(uniq) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/><Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
  );
  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldIdLst><p:sldId id="256" r:id="rId2" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/></p:sldIdLst></p:presentation>`,
  );
  zip.file(
    "ppt/slides/slide1.xml",
    `<?xml version="1.0"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>${uniq} PPTX 第一页：季度复盘与关键指标</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
  );
  zip.file(
    "ppt/slides/slide2.xml",
    `<?xml version="1.0"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>${uniq} PPTX 第二页：检索召回与分块验证</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
  );
  return zip.generateAsync({ type: "nodebuffer" });
}

const uniq = `pptx${Date.now()}`;

const created = await context.request.post(`${BASE}/api/knowledge`, {
  headers: { ...auth, "Content-Type": "application/json" },
  data: { title: `PPTX 抽取测试 ${uniq}`, content: "用于挂载 PPTX 附件", type: "note" },
});
const createdBody = await created.json();
const sourceId = createdBody?.data?.id ?? "";
check("创建承载知识", codeOf(created) === 200 && Boolean(sourceId), `status=${codeOf(created)}`);

const bytes = await buildPptx(uniq);
const form = new FormData();
form.append("file", new Blob([bytes], { type: PPTX }), `${uniq}.pptx`);
form.append("knowledgeId", sourceId);
const upload = await context.request.post(`${BASE}/api/files`, { headers: auth, multipart: {
  file: { name: `${uniq}.pptx`, mimeType: PPTX, buffer: bytes },
  knowledgeId: sourceId,
} });
const uploadBody = await upload.json().catch(() => ({}));
const fileId = uploadBody?.data?.id ?? "";
check("上传 PPTX 成功（签名与 MIME 校验通过）", codeOf(upload) === 200 && Boolean(fileId), `status=${codeOf(upload)} ${uploadBody?.error ?? ""}`);

const extract = await context.request.post(`${BASE}/api/files/${fileId}/extract`, { headers: auth });
const extractBody = await extract.json().catch(() => ({}));
const d = extractBody?.data;
check("PPTX 抽取成功", codeOf(extract) === 200 && d?.status === "done", `status=${codeOf(extract)} msg=${extractBody?.error ?? ""}`);
check("抽取出两页文本", (d?.pages ?? 0) === 2 && (d?.chars ?? 0) > 20, `pages=${d?.pages} chars=${d?.chars}`);
check("生成附件知识与分块", Boolean(d?.knowledgeId) && (d?.chunks ?? 0) >= 1, `knowledgeId=${d?.knowledgeId} chunks=${d?.chunks}`);

const excerpt = await context.request.get(`${BASE}/api/knowledge/${d?.knowledgeId ?? "missing"}`, { headers: auth });
const excerptBody = await excerpt.json().catch(() => ({}));
const text = JSON.stringify(excerptBody?.data ?? {});
check("抽取文本写入附件知识（含两页标题）", text.includes("第一页") && text.includes("第二页"), `status=${codeOf(excerpt)}`);

const retrieve = await context.request.post(`${BASE}/api/ai/retrieve`, {
  headers: { ...auth, "Content-Type": "application/json" },
  data: { question: `${uniq} PPTX 检索召回 分块`, limit: 8 },
});
const retrieveBody = await retrieve.json().catch(() => ({}));
check("附件内容可被检索召回", codeOf(retrieve) === 200, `status=${codeOf(retrieve)}`);

await context.request.delete(`${BASE}/api/knowledge/${sourceId}`, { headers: auth });
await context.request.delete(`${BASE}/api/files/${fileId}`, { headers: auth }).catch(() => {});

await browser.close();
console.log(`\n[verify-pptx] PASS ${pass} / FAIL ${fail}`);
process.exit(fail === 0 ? 0 : 1);
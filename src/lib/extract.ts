import JSZip from "jszip";
import mammoth from "mammoth";
import * as XLSX from "xlsx";

/**
 * 3.0 · 文档文本抽取
 *
 * 纯 JS 解析，不依赖原生模块：
 *  - PDF：unpdf（pdfjs 的 Node 包装，动态 import 避免 CJS/ESM 打包冲突）
 *  - DOCX：mammoth（只取纯文本）
 *  - XLSX：SheetJS，按工作表转 CSV 再拼接
 *  - PPTX：JSZip 解包 + 读取 slideN.xml 里的 <a:t> 文本节点
 *  - TXT/MD：BOM 感知 + UTF-8 严格解码失败后回退 GBK
 *
 * 抽取失败不抛业务错误以外的异常，由调用方记录 extractStatus=failed；
 * 扫描件 PDF（无文本层）返回空文本，调用方标记 skipped，不伪造内容。
 */

export const EXTRACT_MAX_CHARS = 200_000;

const PDF_MIME = "application/pdf";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const TEXT_MIMES = new Set(["text/plain", "text/markdown"]);

export const EXTRACTABLE_MIMES = new Set([PDF_MIME, DOCX_MIME, XLSX_MIME, PPTX_MIME, ...TEXT_MIMES]);

export type ExtractResult = {
  text: string;
  pages: number;
  warning: string;
};

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function decodeTextBuffer(buffer: Buffer): string {
  if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString("utf8");
  }
  if (buffer[0] === 0xff && buffer[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(buffer);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("gbk").decode(buffer);
  }
}

function slideIndex(name: string): number {
  const matched = /slide(\d+)\.xml/.exec(name);
  return matched ? Number(matched[1]) : 0;
}

export async function extractText(
  mime: string,
  buffer: Buffer,
  filename = "",
): Promise<ExtractResult> {
  let text = "";
  let pages = 0;
  let warning = "";

  if (TEXT_MIMES.has(mime) || filename.endsWith(".txt") || filename.endsWith(".md")) {
    text = decodeTextBuffer(buffer);
    pages = 1;
  } else if (mime === PDF_MIME) {
    const { getDocumentProxy, extractText: pdfExtract } = await import("unpdf");
    const doc = await getDocumentProxy(new Uint8Array(buffer));
    const result = (await pdfExtract(doc, { mergePages: true })) as {
      text: string | string[];
      totalPages?: number;
    };
    text = Array.isArray(result.text) ? result.text.join("\n\n") : result.text;
    pages = result.totalPages ?? (Array.isArray(result.text) ? result.text.length : 1);
    if (!text.trim()) warning = "PDF 没有可提取的文本层（可能是扫描件），需要 OCR 才能索引";
  } else if (mime === DOCX_MIME) {
    const result = await mammoth.extractRawText({ buffer });
    text = result.value;
    pages = 1;
  } else if (mime === XLSX_MIME) {
    const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
    const blocks: string[] = [];
    for (const name of workbook.SheetNames) {
      const sheet = workbook.Sheets[name];
      blocks.push(`## ${name}\n${XLSX.utils.sheet_to_csv(sheet)}`);
    }
    text = blocks.join("\n\n");
    pages = workbook.SheetNames.length;
  } else if (mime === PPTX_MIME) {
    const zip = await JSZip.loadAsync(buffer);
    const slides = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => slideIndex(a) - slideIndex(b));
    const blocks: string[] = [];
    for (const name of slides) {
      const xml = (await zip.file(name)?.async("string")) || "";
      const texts = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((item) =>
        decodeXmlEntities(item[1]),
      );
      blocks.push(`## 第 ${slideIndex(name)} 页\n${texts.join(" ")}`);
    }
    text = blocks.join("\n\n");
    pages = slides.length;
  } else {
    throw new Error(`不支持的文件类型：${mime}`);
  }

  text = text.replace(/\u0000/g, "").trim();
  const truncated = text.length > EXTRACT_MAX_CHARS;
  if (truncated) {
    text = text.slice(0, EXTRACT_MAX_CHARS);
  }
  if (truncated) {
    warning = warning ? `${warning}；正文超过 ${EXTRACT_MAX_CHARS} 字，已截断` : `正文超过 ${EXTRACT_MAX_CHARS} 字，已截断`;
  }

  return { text, pages, warning };
}
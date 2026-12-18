/**
 * 轻量、安全的 Markdown 渲染器。
 * 先对全文做 HTML 转义，再按白名单语法重建标签，因此用户输入无法注入 HTML/脚本（防 XSS）。
 */

export function escapeHtml(input: string) {
  return input.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

function safeUrl(raw: string) {
  const url = raw.trim();
  if (/^https?:\/\//i.test(url)) return escapeHtml(url);
  if (url.startsWith("/api/files/")) return escapeHtml(url);
  return "";
}

function inline(text: string) {
  let out = text;
  // 图片
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, alt, url) => {
    const safe = safeUrl(url);
    if (!safe) return escapeHtml(alt || "");
    return `<img src="${safe}" alt="${alt}" loading="lazy" />`;
  });
  // 链接
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, url) => {
    const safe = safeUrl(url);
    if (!safe) return label;
    return `<a href="${safe}" target="_blank" rel="noopener noreferrer nofollow">${label}</a>`;
  });
  // 行内代码
  out = out.replace(/`([^`\n]+)`/g, (_m, code) => `<code>${code}</code>`);
  // 粗体
  out = out.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  // 斜体
  out = out.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  // 删除线
  out = out.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  return out;
}

export function renderMarkdown(source: string, options: { citations?: boolean } = {}): string {
  const codeBlocks: string[] = [];
  let text = source.replace(/\r\n/g, "\n");

  // 引用角标 [n]：先变成占位符，渲染完成后再替换成按钮（代码块已被抽出，不受影响）
  if (options.citations) {
    text = text.replace(/\[(\d{1,2})\](?!\()/g, "\u0000CITE$1\u0000");
  }

  text = text.replace(/```([\w+-]*)\n([\s\S]*?)```/g, (_match, lang: string, code: string) => {
    const token = `\u0000BLOCK${codeBlocks.length}\u0000`;
    codeBlocks.push(
      `<pre><code data-lang="${escapeHtml(lang || "")}">${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`,
    );
    return token;
  });

  text = escapeHtml(text);
  const lines = text.split("\n");
  const html: string[] = [];
  let paragraph: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let quote: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      html.push(`<p>${inline(paragraph.join("<br/>"))}</p>`);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (listType) {
      html.push(`</${listType}>`);
      listType = null;
    }
  };
  const flushQuote = () => {
    if (quote.length) {
      html.push(`<blockquote>${inline(quote.join("<br/>"))}</blockquote>`);
      quote = [];
    }
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  const isTableRow = (value: string) => value.includes("|");
  const isTableSeparator = (value: string) => {
    const cells = value.replace(/^\||\|$/g, "").split("|");
    return cells.length > 0 && cells.every((cell) => /^\s*:?-{2,}:?\s*$/.test(cell));
  };
  const splitCells = (value: string) =>
    value
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((cell) => cell.trim());

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    const trimmed = line.trim();

    // 表格：首行 + 分隔行 + 若干数据行
    if (isTableRow(trimmed) && lineIndex + 1 < lines.length && isTableSeparator(lines[lineIndex + 1].trim())) {
      flushAll();
      const header = splitCells(trimmed);
      const rows: string[][] = [];
      let cursor = lineIndex + 2;
      while (cursor < lines.length && isTableRow(lines[cursor].trim()) && lines[cursor].trim()) {
        rows.push(splitCells(lines[cursor].trim()));
        cursor += 1;
      }
      html.push(
        `<div class="md-table-wrap"><table><thead><tr>${header
          .map((cell) => `<th>${inline(cell)}</th>`)
          .join("")}</tr></thead><tbody>${rows
          .map((row) => `<tr>${header.map((_, index) => `<td>${inline(row[index] ?? "")}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`,
      );
      lineIndex = cursor - 1;
      continue;
    }

    if (!trimmed) {
      flushAll();
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushAll();
      const level = Math.min(6, heading[1].length);
      html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }

    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      flushAll();
      html.push("<hr/>");
      continue;
    }

    const blockToken = /^\u0000BLOCK(\d+)\u0000$/.exec(trimmed);
    if (blockToken) {
      flushAll();
      html.push(codeBlocks[Number(blockToken[1])] ?? "");
      continue;
    }

    const quoteMatch = /^&gt;\s?(.*)$/.exec(trimmed);
    if (quoteMatch) {
      flushParagraph();
      flushList();
      quote.push(quoteMatch[1]);
      continue;
    }

    const ulMatch = /^[-*+]\s+(.*)$/.exec(trimmed);
    const olMatch = /^\d+\.\s+(.*)$/.exec(trimmed);
    if (ulMatch || olMatch) {
      flushParagraph();
      flushQuote();
      const target = ulMatch ? "ul" : "ol";
      if (listType !== target) {
        flushList();
        listType = target;
        html.push(`<${target}>`);
      }
      html.push(`<li>${inline((ulMatch ?? olMatch)![1])}</li>`);
      continue;
    }

    flushList();
    flushQuote();
    paragraph.push(trimmed);
  }

  flushAll();
  const rendered = html.join("\n");
  if (!options.citations) return rendered;
  return rendered.replace(
    /\u0000CITE(\d{1,2})\u0000/g,
    (_match, index: string) =>
      `<button type="button" class="md-cite" data-cite="${index}" aria-label="查看来源 ${index}">[${index}]</button>`,
  );
}

/** 纯文本摘要（用于卡片预览） */
export function plainExcerpt(markdown: string, max = 160) {
  const text = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_~`-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}
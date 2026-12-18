/**
 * 3.0 · 文本分块
 *
 * 目标：把 Markdown 正文切成"可检索单元"，保留标题层级语义。
 * 规则：先按 # 标题切节 → 段内按空行切段 → 超长段落按句切 → 相邻块保留 120 字重叠。
 * 纯函数，无副作用，便于单测。
 */

export type Chunk = {
  idx: number;
  heading: string;
  text: string;
  chars: number;
};

export const DEFAULT_MAX_CHARS = 900;
const MIN_CHARS = 120;
const OVERLAP = 120;

function splitLongParagraph(paragraph: string, maxChars: number): string[] {
  if (paragraph.length <= maxChars) return [paragraph];
  const sentences = paragraph.split(/(?<=[。！？!?；;\n])/);
  const out: string[] = [];
  let buffer = "";
  for (const sentence of sentences) {
    if (!sentence) continue;
    if (buffer.length + sentence.length > maxChars && buffer.length > 0) {
      out.push(buffer);
      buffer = "";
    }
    if (sentence.length > maxChars) {
      for (let i = 0; i < sentence.length; i += maxChars) {
        out.push(sentence.slice(i, i + maxChars));
      }
      continue;
    }
    buffer += sentence;
  }
  if (buffer.trim()) out.push(buffer);
  return out;
}

function packBody(body: string, maxChars: number): string[] {
  const paragraphs = body.split(/\n{2,}/).map((item) => item.trim()).filter(Boolean);
  const pieces: string[] = [];
  let buffer = "";
  for (const paragraph of paragraphs) {
    for (const part of splitLongParagraph(paragraph, maxChars)) {
      if (buffer.length + part.length + 2 > maxChars && buffer.length >= MIN_CHARS) {
        pieces.push(buffer.trim());
        // 重叠前缀只在块容量允许时携带，否则丢弃重叠，保证任何块都不超过 maxChars
        const carry = buffer.slice(-OVERLAP);
        buffer = carry.length + part.length + 1 <= maxChars ? `${carry}\n${part}` : part;
      } else {
        buffer = buffer ? `${buffer}\n\n${part}` : part;
      }
    }
  }
  if (buffer.trim()) pieces.push(buffer.trim());
  return pieces;
}

export function chunkMarkdown(input: string, maxChars = DEFAULT_MAX_CHARS): Chunk[] {
  const text = (input || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!text) return [];

  const sections: { heading: string; body: string[] }[] = [];
  let current: { heading: string; body: string[] } = { heading: "", body: [] };

  for (const line of text.split("\n")) {
    const matched = /^(#{1,6})\s+(.+)$/.exec(line);
    if (matched) {
      if (current.heading || current.body.join("").trim()) sections.push(current);
      current = { heading: matched[2].trim(), body: [] };
    } else {
      current.body.push(line);
    }
  }
  sections.push(current);

  const chunks: { heading: string; text: string }[] = [];
  for (const section of sections) {
    const body = section.body.join("\n").trim();
    if (!body) {
      if (section.heading) chunks.push({ heading: section.heading, text: section.heading });
      continue;
    }
    packBody(body, maxChars).forEach((piece, index) => {
      const heading = index === 0 ? section.heading : `${section.heading}（续 ${index + 1}）`;
      chunks.push({ heading, text: piece });
    });
  }

  // 过短的尾块并入前一块，避免碎片化
  const merged: { heading: string; text: string }[] = [];
  for (const chunk of chunks) {
    const prev = merged[merged.length - 1];
    if (prev && chunk.text.length < MIN_CHARS && prev.text.length + chunk.text.length <= maxChars) {
      prev.text = `${prev.text}\n${chunk.text}`;
    } else {
      merged.push({ ...chunk });
    }
  }

  return merged.map((chunk, idx) => ({
    idx,
    heading: chunk.heading,
    text: chunk.text,
    chars: chunk.text.length,
  }));
}
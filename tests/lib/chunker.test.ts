import { describe, expect, it } from "vitest";
import { chunkMarkdown, DEFAULT_MAX_CHARS } from "@/lib/chunker";

describe("chunkMarkdown", () => {
  it("空输入返回空数组", () => {
    expect(chunkMarkdown("")).toEqual([]);
    expect(chunkMarkdown("   \n\n  ")).toEqual([]);
  });

  it("短文档单块且保留标题", () => {
    const chunks = chunkMarkdown("# 检索原理\n\nBM25 是关键词打分函数。");
    expect(chunks).toHaveLength(1);
    expect(chunks[0].heading).toBe("检索原理");
    expect(chunks[0].idx).toBe(0);
    expect(chunks[0].text).toContain("BM25");
    expect(chunks[0].chars).toBe(chunks[0].text.length);
  });

  it("只有标题的分节：独立文档保留标题，短分节按规则并入前块", () => {
    const only = chunkMarkdown("## 只有标题");
    expect(only).toHaveLength(1);
    expect(only[0].heading).toBe("只有标题");

    const merged = chunkMarkdown(`# 一\n\n## 只有标题\n\n## 正文节\n\n${"正".repeat(200)}`);
    expect(merged.some((chunk) => chunk.heading.startsWith("正文节"))).toBe(true);
  });

  it("多节按标题切分且 idx 递增（短块会并入前块，故用完整段落）", () => {
    const chunks = chunkMarkdown(`# A\n\n${"甲".repeat(160)}\n\n# B\n\n${"乙".repeat(160)}`);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks.map((chunk) => chunk.idx)).toEqual(chunks.map((_, index) => index));
    expect(chunks.map((chunk) => chunk.heading)).toEqual(expect.arrayContaining(["A", "B"]));
  });

  it("超长正文被切块且每块不超过 maxChars", () => {
    const paragraph = "句子内容反复出现用于测试切块。".repeat(200);
    const chunks = chunkMarkdown(`# 长文\n\n${paragraph}`, 300);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(300);
      expect(chunk.heading.length).toBeGreaterThan(0);
    }
  });

  it("默认上限为 900，且续块标题带（续 n）标记", () => {
    expect(DEFAULT_MAX_CHARS).toBe(900);
    const paragraph = "内容段落内容段落内容段落内容段落。".repeat(80);
    const chunks = chunkMarkdown(`# 续块测试\n\n${paragraph}`);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[1].heading).toContain("续 2");
  });

  it("CRLF 与 CR 统一为 LF 后切分", () => {
    const chunks = chunkMarkdown("# 回车\r\n\r\n第一段\r\n\r\n第二段");
    expect(chunks[0].text).not.toContain("\r");
  });
});
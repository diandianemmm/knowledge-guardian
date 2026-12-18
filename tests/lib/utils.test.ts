import { describe, expect, it } from "vitest";
import { countWords, highlightParts, safeDomain, stripMarkdown, truncate } from "@/lib/utils";

describe("countWords", () => {
  it("中文按字、英文数字按词计数", () => {
    expect(countWords("你好世界")).toBe(4);
    expect(countWords("hello world")).toBe(2);
    expect(countWords("你好 hello 2026")).toBe(2 + 2);
  });

  it("空文本为 0", () => {
    expect(countWords("")).toBe(0);
  });
});

describe("truncate", () => {
  it("短文本原样（压缩空白）", () => {
    expect(truncate("a   b", 10)).toBe("a b");
  });

  it("超长文本截断并加省略号", () => {
    const out = truncate("x".repeat(50), 10);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBe(11);
  });
});

describe("stripMarkdown", () => {
  it("移除代码块、行内代码、图片语法，保留链接文字", () => {
    const out = stripMarkdown("```js\nconst a = 1\n```\n正文 `code` ![图](a.png) [链接](https://x.y)");
    expect(out).not.toContain("const a");
    expect(out).not.toContain("code");
    expect(out).not.toContain("a.png");
    expect(out).toContain("链接");
    expect(out).not.toContain("https://x.y");
  });

  it("移除标题/强调标记符号", () => {
    const out = stripMarkdown("# 标题\n**加粗** ~~删除~~ > 引用");
    expect(out).toContain("标题");
    expect(out).not.toContain("#");
    expect(out).not.toContain("**");
  });
});

describe("safeDomain", () => {
  it("去掉协议、路径与 www 前缀", () => {
    expect(safeDomain("https://www.example.com/a/b")).toBe("example.com");
    expect(safeDomain("http://sub.example.com")).toBe("sub.example.com");
  });

  it("非法 URL 返回空串", () => {
    expect(safeDomain("not-a-url")).toBe("");
  });
});

describe("highlightParts", () => {
  it("按关键词切分并标记命中片段", () => {
    const parts = highlightParts("向量检索与关键词检索", "检索");
    expect(parts.filter((part) => part.match).length).toBe(2);
    expect(parts.map((part) => part.text).join("")).toBe("向量检索与关键词检索");
  });

  it("空关键词返回单段未命中", () => {
    const parts = highlightParts("abc", "  ");
    expect(parts).toHaveLength(1);
    expect(parts[0].match).toBe(false);
  });

  it("正则特殊字符按字面匹配不抛错", () => {
    const parts = highlightParts("a.b(c)", ".");
    expect(parts.some((part) => part.match)).toBe(true);
  });
});
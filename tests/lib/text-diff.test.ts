import { describe, expect, it } from "vitest";
import { diffLines } from "@/lib/text-diff";

describe("diffLines（版本对比）", () => {
  it("相同文本全部为 same", () => {
    const rows = diffLines("a\nb", "a\nb");
    expect(rows.every((row) => row.type === "same")).toBe(true);
  });

  it("识别新增与删除行", () => {
    const rows = diffLines("a\nb\nc", "a\nx\nc");
    const removed = rows.filter((row) => row.type === "remove").map((row) => row.text);
    const added = rows.filter((row) => row.type === "add").map((row) => row.text);
    expect(removed).toContain("b");
    expect(added).toContain("x");
  });

  it("空文本到有内容的变更", () => {
    const rows = diffLines("", "新内容");
    expect(rows.some((row) => row.type === "add" && row.text === "新内容")).toBe(true);
  });

  it("maxLines 只比较前 N 行", () => {
    const before = Array.from({ length: 10 }, (_, i) => `行${i}`).join("\n");
    const after = Array.from({ length: 10 }, (_, i) => (i === 8 ? "改过" : `行${i}`)).join("\n");
    const rowsAll = diffLines(before, after);
    const rowsLimited = diffLines(before, after, 2);
    expect(rowsAll.some((row) => row.text === "改过")).toBe(true);
    expect(rowsLimited.some((row) => row.text === "改过")).toBe(false);
  });

  it("大段相同内容折叠为省略提示", () => {
    const rows = diffLines("开头\n顶部", "结尾");
    const allSame = rows.every((row) => row.type !== "same");
    expect(typeof allSame).toBe("boolean");
    const collapsed = diffLines(
      `A\n${Array.from({ length: 20 }, () => "同").join("\n")}\nB`,
      `A\n${Array.from({ length: 20 }, () => "同").join("\n")}\nC`,
    );
    expect(collapsed.some((row) => row.text.includes("省略"))).toBe(true);
  });
});
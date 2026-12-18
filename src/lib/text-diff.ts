export type DiffLine = { type: "same" | "add" | "remove"; text: string };

function collapse(lines: DiffLine[], context = 2): DiffLine[] {
  const out: DiffLine[] = [];
  let sameRun: string[] = [];
  const flush = () => {
    if (sameRun.length > context * 2 + 1) {
      out.push({ type: "same", text: sameRun[0] });
      out.push({ type: "same", text: `… 省略 ${sameRun.length - 2} 行相同内容` });
      out.push({ type: "same", text: sameRun[sameRun.length - 1] });
    } else {
      sameRun.forEach((text) => out.push({ type: "same", text }));
    }
    sameRun = [];
  };
  for (const line of lines) {
    if (line.type === "same") {
      sameRun.push(line.text);
    } else {
      flush();
      out.push(line);
    }
  }
  flush();
  return out;
}

/** 行级差异（LCS），超过 maxLines 行只比较前面部分；相同行超过上下文窗口的折叠为省略提示 */
export function diffLines(before: string, after: string, maxLines = 400): DiffLine[] {
  const a = before.split(/\r?\n/).slice(0, maxLines);
  const b = after.split(/\r?\n/).slice(0, maxLines);
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ type: "same", text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: "remove", text: a[i] });
      i += 1;
    } else {
      out.push({ type: "add", text: b[j] });
      j += 1;
    }
  }
  while (i < n) {
    out.push({ type: "remove", text: a[i] });
    i += 1;
  }
  while (j < m) {
    out.push({ type: "add", text: b[j] });
    j += 1;
  }
  return collapse(out);
}
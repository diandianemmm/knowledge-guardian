/**
 * 自主气泡间隔的确定性测试（补「低频 ×2 只验证了配置写入」的证据缺口）
 *
 * 依据：BUNNY 文档 §9 —— 自主气泡 60–180s 随机；页面隐藏 ×3；低频 ×2。
 * 这里直接测产品实际调用的 `idleBubbleDelay`，不复制公式。
 */
import { describe, expect, it } from "vitest";
import { idleBubbleDelay } from "@/components/bunny-scheduler";

describe("idleBubbleDelay · 自主气泡间隔", () => {
  it("标准频率 · 随机下界为 60s", () => {
    expect(idleBubbleDelay("normal", false, () => 0)).toBe(60_000);
  });

  it("标准频率 · 随机上界为 180s", () => {
    expect(idleBubbleDelay("normal", false, () => 1)).toBe(180_000);
  });

  it("低频恰好是标准频率的 2 倍（同一随机值对比）", () => {
    for (const random of [() => 0, () => 0.5, () => 1]) {
      expect(idleBubbleDelay("low", false, random)).toBe(idleBubbleDelay("normal", false, random) * 2);
    }
    expect(idleBubbleDelay("low", false, () => 0)).toBe(120_000);
    expect(idleBubbleDelay("low", false, () => 1)).toBe(360_000);
  });

  it("页面隐藏再 ×3，与低频叠加共 ×6", () => {
    expect(idleBubbleDelay("normal", true, () => 0)).toBe(180_000);
    expect(idleBubbleDelay("low", true, () => 0.5)).toBe(120_000 * 2 * 3);
  });

  it("1000 次随机采样都落在文档区间内", () => {
    for (let i = 0; i < 1000; i += 1) {
      const r = Math.random();
      const rnd = () => r;
      const normal = idleBubbleDelay("normal", false, rnd);
      const low = idleBubbleDelay("low", false, rnd);
      expect(normal).toBeGreaterThanOrEqual(60_000);
      expect(normal).toBeLessThanOrEqual(180_000);
      expect(low).toBe(normal * 2);
    }
  });
});
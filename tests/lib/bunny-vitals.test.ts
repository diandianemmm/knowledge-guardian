/**
 * 情绪引擎与能量持久化的确定性测试
 *
 * 依据：BUNNY 2.0 §8 —— 能量 0–100；失败后低落一段时间；能量低会困、能量高会开心。
 * 3.2.1 追加：低落改用「绝对截止时间」（可持久化）、衰减改毫秒小数（不丢零头）、快照解析容错。
 * 这里测产品实际使用的纯函数，不复制规则。
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_ENERGY,
  ENERGY_DELTA,
  ERROR_MOOD_MS,
  applyEnergy,
  decayEnergyByMs,
  emotionForVitals,
  parseVitalsSnapshot,
  serializeVitalsSnapshot,
} from "@/components/bunny-copy";

const NOW = 1_700_000_000_000;

describe("emotionForVitals · 情绪折算", () => {
  it("能量充足时为开心，居中为平静，偏低为困倦", () => {
    expect(emotionForVitals({ energy: 90, sadUntil: null }, NOW)).toBe("happy");
    expect(emotionForVitals({ energy: 50, sadUntil: null }, NOW)).toBe("calm");
    expect(emotionForVitals({ energy: 10, sadUntil: null }, NOW)).toBe("sleepy");
  });

  it("低落截止时间未到时优先级最高（即使能量很高）", () => {
    expect(emotionForVitals({ energy: 95, sadUntil: NOW + 1 }, NOW)).toBe("sad");
    expect(emotionForVitals({ energy: 95, sadUntil: NOW + ERROR_MOOD_MS }, NOW)).toBe("sad");
  });

  it("截止时间到达后恢复按能量折算", () => {
    expect(emotionForVitals({ energy: 95, sadUntil: NOW }, NOW)).toBe("happy");
    expect(emotionForVitals({ energy: 95, sadUntil: NOW - 1 }, NOW)).toBe("happy");
  });

  it("能量边界：25 与 75 的临界值归属", () => {
    expect(emotionForVitals({ energy: 25, sadUntil: null }, NOW)).toBe("calm");
    expect(emotionForVitals({ energy: 24, sadUntil: null }, NOW)).toBe("sleepy");
    expect(emotionForVitals({ energy: 75, sadUntil: null }, NOW)).toBe("calm");
    expect(emotionForVitals({ energy: 76, sadUntil: null }, NOW)).toBe("happy");
  });
});

describe("applyEnergy · 能量增减", () => {
  it("夹在 0–100 之间", () => {
    expect(applyEnergy(98, ENERGY_DELTA.error)).toBe(90);
    expect(applyEnergy(5, ENERGY_DELTA.error)).toBe(0);
    expect(applyEnergy(99, ENERGY_DELTA.click)).toBe(100);
    expect(applyEnergy(Number.NaN, 5)).toBe(0);
  });

  it("同一事件类型的增量为正，失败为负", () => {
    expect(ENERGY_DELTA["knowledge-created"]).toBeGreaterThan(0);
    expect(ENERGY_DELTA.error).toBeLessThan(0);
    expect(ENERGY_DELTA.decay).toBeLessThan(0);
  });
});

describe("decayEnergyByMs · 毫秒精度衰减", () => {
  it("每 60s 扣 1 点，不足 1 分钟也按比例扣", () => {
    expect(decayEnergyByMs(80, 60_000)).toBe(79);
    expect(decayEnergyByMs(80, 90_000)).toBe(78.5);
    expect(decayEnergyByMs(80, 30_000)).toBe(79.5);
  });

  it("零头会累计而不是被丢弃（90 次 1 分钟 = 一次 90 分钟）", () => {
    let stepwise = 80;
    for (let i = 0; i < 90; i += 1) stepwise = decayEnergyByMs(stepwise, 60_000);
    expect(stepwise).toBe(decayEnergyByMs(80, 90 * 60_000));
    // 旧实现按整分钟 floor，会把 30s×2 算成 0 衰减；现在必须扣满 1 点
    let half = 80;
    half = decayEnergyByMs(half, 30_000);
    half = decayEnergyByMs(half, 30_000);
    expect(half).toBe(79);
  });

  it("非法/负时长不动，且不越过 0", () => {
    expect(decayEnergyByMs(80, -5)).toBe(80);
    expect(decayEnergyByMs(80, Number.NaN)).toBe(80);
    expect(decayEnergyByMs(1, 10 * 60_000)).toBe(0);
  });
});

describe("vitals 快照 · 序列化与容错", () => {
  it("往返一致（能量保留两位小数）", () => {
    const raw = serializeVitalsSnapshot({ energy: 78.456, sadUntil: NOW + 1000 }, NOW);
    const parsed = parseVitalsSnapshot(raw);
    expect(parsed.vitals.energy).toBe(78.46);
    expect(parsed.vitals.sadUntil).toBe(NOW + 1000);
    expect(parsed.at).toBe(NOW);
  });

  it("缺失/非法内容退回默认", () => {
    expect(parseVitalsSnapshot(null).vitals).toEqual({ energy: DEFAULT_ENERGY, sadUntil: null });
    expect(parseVitalsSnapshot("not-json").vitals.energy).toBe(DEFAULT_ENERGY);
    expect(parseVitalsSnapshot('{"energy":"abc"}').vitals.energy).toBe(DEFAULT_ENERGY);
    expect(parseVitalsSnapshot('{"energy":999}').vitals.energy).toBe(100);
    expect(parseVitalsSnapshot('{"energy":-5}').vitals.energy).toBe(0);
  });
});
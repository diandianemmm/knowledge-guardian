/**
 * 帧播放器纯函数的确定性测试（3.2.1 · rAF 改造后补的证据）
 *
 * 依据：BUNNY 文档 §6 —— 0.12s/帧；idle 8 帧循环；动作 one-shot 播完回 idle。
 */
import { describe, expect, it } from "vitest";
import { FRAME_MS, adaptiveFrameMs, frameAt, frameOffsetX } from "@/components/bunny-frame-player";

const loop8 = { frames: 8, frameMs: FRAME_MS, loop: true };
const once8 = { frames: 8, frameMs: FRAME_MS, loop: false };

describe("frameAt · 帧序列", () => {
  it("循环播放：按下标整除推进，并在总时长处回卷", () => {
    expect(frameAt(0, loop8)).toEqual({ index: 0, done: false });
    expect(frameAt(FRAME_MS - 1, loop8)).toEqual({ index: 0, done: false });
    expect(frameAt(FRAME_MS, loop8)).toEqual({ index: 1, done: false });
    expect(frameAt(FRAME_MS * 7 + 10, loop8)).toEqual({ index: 7, done: false });
    expect(frameAt(FRAME_MS * 8, loop8)).toEqual({ index: 0, done: false });
    expect(frameAt(FRAME_MS * 8 + FRAME_MS * 2, loop8)).toEqual({ index: 2, done: false });
  });

  it("单次播放：最后一帧播完即 done，且不会越界", () => {
    expect(frameAt(0, once8)).toEqual({ index: 0, done: false });
    expect(frameAt(FRAME_MS * 7, once8)).toEqual({ index: 7, done: false });
    expect(frameAt(FRAME_MS * 8 - 1, once8)).toEqual({ index: 7, done: false });
    expect(frameAt(FRAME_MS * 8, once8)).toEqual({ index: 7, done: true });
    expect(frameAt(FRAME_MS * 100, once8)).toEqual({ index: 7, done: true });
  });

  it("16 帧动作（interact/dance）按 1.92s 播完", () => {
    const once16 = { frames: 16, frameMs: FRAME_MS, loop: false };
    expect(frameAt(FRAME_MS * 16 - 1, once16).done).toBe(false);
    expect(frameAt(FRAME_MS * 16, once16)).toEqual({ index: 15, done: true });
  });

  it("负数与零帧的兜底", () => {
    expect(frameAt(-100, loop8).index).toBe(0);
    expect(frameAt(0, { frames: 0, frameMs: FRAME_MS, loop: false })).toEqual({ index: 0, done: false }); // 0 帧被夹到 1 帧
  });
});

describe("frameOffsetX · 位移", () => {
  it("每帧左移一个单帧宽，且为整数像素", () => {
    expect(frameOffsetX(0, 496)).toBe(0);
    expect(frameOffsetX(1, 496)).toBe(-496);
    expect(frameOffsetX(7, 496)).toBe(-3472);
    expect(Number.isInteger(frameOffsetX(3, 495.6))).toBe(true);
  });
});
describe("adaptiveFrameMs · 帧率自适应", () => {
  it("掉帧时拉长帧间隔，且不超过 360ms 上限", () => {
    expect(adaptiveFrameMs(50, 120)).toBe(180);
    expect(adaptiveFrameMs(60, 240)).toBe(360);
    expect(adaptiveFrameMs(200, 360)).toBe(360);
  });

  it("顺畅时逐步收回，最快回到 120ms", () => {
    expect(adaptiveFrameMs(16, 360)).toBe(240);
    expect(adaptiveFrameMs(16, 180)).toBe(120);
    expect(adaptiveFrameMs(10, 120)).toBe(120);
  });

  it("中间区间保持不动（滞回，避免抖动）", () => {
    expect(adaptiveFrameMs(30, 180)).toBe(180);
    expect(adaptiveFrameMs(44, 120)).toBe(120);
    expect(adaptiveFrameMs(23, 240)).toBe(240);
  });

  it("非法间隔返回当前值", () => {
    expect(adaptiveFrameMs(Number.NaN, 180)).toBe(180);
    expect(adaptiveFrameMs(0, 180)).toBe(180);
    expect(adaptiveFrameMs(-10, 180)).toBe(180);
  });
});

/**
 * Bunny 帧播放器（3.2.1 · rAF + backgroundPosition 单循环）
 *
 * 为什么不用 CSS steps 动画：动画时长/帧数一变就要重建 keyframes，单次播放与循环播放
 * 同名关键帧会被浏览器合并（已实测会立即 animationend），且多动作并行时容易残留动画。
 * 这里改为单一 requestAnimationFrame 循环写 backgroundPosition，帧序列由纯函数决定，可确定性测试。
 */
export type FramePlan = { frames: number; frameMs: number; loop: boolean };

/** 统一帧间隔（文档 §6：0.12s/帧） */
export const FRAME_MS = 120;

/** 给定已播放毫秒数，返回当前帧下标与是否播完（单次播放） */
export function frameAt(elapsedMs: number, plan: FramePlan): { index: number; done: boolean } {
  const frames = Math.max(1, Math.floor(plan.frames));
  const frameMs = plan.frameMs > 0 ? plan.frameMs : FRAME_MS;
  const elapsed = Math.max(0, elapsedMs);
  if (plan.loop) {
    const total = frames * frameMs;
    const index = Math.floor((elapsed % total) / frameMs);
    return { index: Math.min(frames - 1, Math.max(0, index)), done: false };
  }
  if (elapsed >= frames * frameMs) return { index: frames - 1, done: true };
  return { index: Math.min(frames - 1, Math.floor(elapsed / frameMs)), done: false };
}

/**
 * 帧率自适应：按实测的 rAF 间隔调整「切帧间隔」（带滞回，避免来回抖动）
 * - 掉帧（平均间隔 ≥45ms）→ 帧间隔 ×1.5（上限 360ms）：少切几帧换平滑
 * - 顺畅（平均间隔 ≤22ms）→ 逐步收回，最快回到 120ms
 * 帧序列本身由时间驱动，动画总时长不变；这里只降低切帧频率，避免低端机出现半帧闪烁。
 */
export function adaptiveFrameMs(avgDeltaMs: number, currentMs: number = FRAME_MS): number {
  if (!Number.isFinite(avgDeltaMs) || avgDeltaMs <= 0) return currentMs;
  if (avgDeltaMs >= 45) return Math.min(360, Math.round(currentMs * 1.5));
  if (avgDeltaMs <= 22) return Math.max(FRAME_MS, Math.round(currentMs / 1.5));
  return currentMs;
}

/** 第 index 帧在横向 sprite sheet 上的 backgroundPosition-x（像素，负值左移） */
export function frameOffsetX(index: number, frameWidth: number): number {
  const offset = Math.round(Math.max(0, index) * frameWidth);
  // 0 帧返回 +0：避免 `-0px` 这类合法但难读的样式值
  return offset === 0 ? 0 : -offset;
}
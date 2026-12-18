import {
  bubbleHoldMs,
  pickBubble,
  type BubbleLine,
  type BunnyBubbleType,
  type BunnyEmotion,
} from "./bunny-copy";

/**
 * Bunny 2.0 · 气泡调度（L3 层）
 *
 * 实现 `docs/external-bunny/BUNNY-2.0-DESIGN.md` §9 与 `BUNNY-BUBBLE-LIBRARY.md` §3 的约束：
 * - 同一文案 10 分钟内不重复（Windows 按 id 记录时间戳，过期自动清理）；
 * - 同类别 60 秒内最多 1 条；
 * - 优先级：error(85) > knowledge/ai(70) > reaction(60/65) > 自主(10/45)；高优先级可替换当前气泡，
 *   低优先级入队，队列上限 2 条，溢出丢最旧；
 * - 用户主动触发不受冷却限制，但调用方需自行做 300ms 防抖；
 * - `error` 类没有隐含入口，只能由调用方显式 `request("error", …)` 且在真实失败分支里调用。
 */

export type BubblePriority = 10 | 45 | 50 | 60 | 65 | 68 | 70 | 85;

type Pending = { line: BubbleLine; priority: BubblePriority; announce: boolean; forced: boolean };

export type BubbleRequestOptions = {
  /** 用户主动触发：跳过类别冷却，但同一 id 的 10 分钟去重仍生效 */
  forced?: boolean;
  /** 覆盖同类冷却：用于「同一件事的后续状态」（如 ai-start → ai-done），不应被开场气泡的冷却挡住 */
  supersede?: boolean;
  /** 是否交给读屏播报（用户触发/错误为 true，自主气泡为 false） */
  announce?: boolean;
  emotion?: BunnyEmotion;
};

export type BubbleShowMeta = { priority: BubblePriority; announce: boolean; at: number };

export class BubbleScheduler {
  private recent = new Map<string, number>();
  private categoryAt = new Map<BunnyBubbleType, number>();
  private queue: Pending[] = [];
  private current: { meta: BubbleShowMeta } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly onShow: (line: BubbleLine, meta: BubbleShowMeta) => void,
    private readonly onHide: () => void,
    private readonly now: () => number = () => Date.now(),
    private readonly recentMs = 10 * 60_000,
    private readonly categoryMs = 60_000,
    private readonly maxQueue = 2,
  ) {}

  /** 最近 10 分钟内用过的 id（按需给 pickBubble 做去重） */
  recentIds(): string[] {
    const cutoff = this.now() - this.recentMs;
    for (const [id, at] of this.recent) if (at < cutoff) this.recent.delete(id);
    return [...this.recent.keys()];
  }

  request(type: BunnyBubbleType, priority: BubblePriority, options: BubbleRequestOptions = {}) {
    const now = this.now();
    if (!options.forced && !options.supersede) {
      const last = this.categoryAt.get(type) ?? 0;
      if (now - last < this.categoryMs) return { shown: false as const, reason: "category-cooldown" };
    }
    if (this.current && priority < this.current.meta.priority) {
      this.enqueue({ line: pickBubble(type, { recent: this.recentIds(), emotion: options.emotion }), priority, announce: Boolean(options.announce), forced: Boolean(options.forced) });
      return { shown: false as const, reason: "queued" };
    }

    const line = pickBubble(type, { recent: this.recentIds(), emotion: options.emotion });
    this.present(line, priority, { announce: Boolean(options.announce), forced: Boolean(options.forced) });
    return { shown: true as const, line };
  }

  /** 直接给出一句已选好的文案（例如问候、唤醒），同样走冷却与去重 */
  present(line: BubbleLine, priority: BubblePriority, options: BubbleRequestOptions = {}) {
    const now = this.now();
    this.current = { meta: { priority, announce: Boolean(options.announce), at: now } };
    this.recent.set(line.id, now);
    this.categoryAt.set(line.type, now);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.current = null;
      this.onHide();
      this.flush();
    }, bubbleHoldMs(line.text));
    this.onShow(line, this.current.meta);
  }

  private enqueue(item: Pending) {
    if (this.queue.some((queued) => queued.line.id === item.line.id)) return;
    this.queue.push(item);
    if (this.queue.length > this.maxQueue) this.queue.shift();
  }

  private flush() {
    if (this.current) return;
    const next = this.queue.shift();
    if (!next) return;
    this.present(next.line, next.priority, { announce: next.announce, forced: next.forced });
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.queue = [];
    this.current = null;
    this.recent.clear();
    this.categoryAt.clear();
  }
}

export type BubbleFrequency = "normal" | "low";

/** 自主气泡间隔：60–180s 随机；低频 ×2、页面隐藏 ×3（降频系数收在一处，便于确定性测试） */
export function idleBubbleDelay(freq: BubbleFrequency, hidden: boolean, random: () => number = Math.random) {
  const base = 60_000 + random() * 120_000;
  const hiddenFactor = hidden ? 3 : 1;
  const freqFactor = freq === "low" ? 2 : 1;
  return base * hiddenFactor * freqFactor;
}

/** 自主动作间隔：15–40s 随机（文档 §9） */
export function nextIdleActionDelay(hidden: boolean, random: () => number = Math.random) {
  const base = 15_000 + random() * 25_000;
  return hidden ? base * 3 : base;
}

/** 页面可见性：对外暴露给组件，隐藏时暂停自主行为与气泡（文档 §9「页面隐藏时」） */
export function isPageHidden() {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}
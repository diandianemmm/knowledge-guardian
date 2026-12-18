/**
 * Bunny 2.0 · 文字泡文案库
 *
 * 来源：`docs/external-bunny/BUNNY-BUBBLE-LIBRARY.md`（11 类 112 条），
 * 按该文档 §1 的数据结构与 §3 的抽取规则实现；文案不改写，只做类型化与去重支撑。
 *
 * 红线（来自文档 §4，代码层只保证「不越权」的部分）：
 * - `error` 类只能由真实失败事件触发，本模块不提供任何随机抽到 error 的入口；
 * - 不承诺理解用户、不出现开发者术语、一条最多一个 emoji、称呼统一「主人」或省略主语。
 */

export type BunnyEmotion =
  | "calm"
  | "happy"
  | "excited"
  | "surprised"
  | "shy"
  | "sad"
  | "sleepy"
  | "thinking"
  | "playful";

export type BunnyBubbleType =
  | "daily"
  | "cheer"
  | "comfort"
  | "surprise"
  | "tease"
  | "shy"
  | "sleepy"
  | "thinking"
  | "error"
  | "knowledge"
  | "ai";

export type BubbleLine = {
  id: string;
  type: BunnyBubbleType;
  text: string;
  emotion: BunnyEmotion;
  weight: number;
  action?: "happy" | "shy" | "surprised" | "thinking" | "sad" | "excited" | "special" | "wave" | "sleep";
};

export const BUBBLES: BubbleLine[] = [
  // A. 日常卖萌
  { id: "daily-01", type: "daily", text: "主人～在这里！", emotion: "calm", weight: 10 },
  { id: "daily-02", type: "daily", text: "今天也要元气满满！", emotion: "happy", weight: 10 },
  { id: "daily-03", type: "daily", text: "偷偷看你一眼 👀", emotion: "playful", weight: 8 },
  { id: "daily-04", type: "daily", text: "摸摸头可以吗？", emotion: "shy", weight: 8 },
  { id: "daily-05", type: "daily", text: "嘿嘿，被发现啦！", emotion: "playful", weight: 8 },
  { id: "daily-06", type: "daily", text: "让我陪着你吧！", emotion: "calm", weight: 10 },
  { id: "daily-07", type: "daily", text: "今天的我也很可爱！", emotion: "happy", weight: 8 },
  { id: "daily-08", type: "daily", text: "啾咪～", emotion: "shy", weight: 6 },
  { id: "daily-09", type: "daily", text: "我在这儿呢，一直都在。", emotion: "calm", weight: 8 },
  { id: "daily-10", type: "daily", text: "窗外的光好像变柔和了。", emotion: "calm", weight: 6 },

  // B. 开心兴奋
  { id: "cheer-01", type: "cheer", text: "耶！成功啦！🎉", emotion: "excited", weight: 10, action: "happy" },
  { id: "cheer-02", type: "cheer", text: "太棒了！！", emotion: "excited", weight: 10, action: "happy" },
  { id: "cheer-03", type: "cheer", text: "今天效率爆表！", emotion: "excited", weight: 8, action: "happy" },
  { id: "cheer-04", type: "cheer", text: "这波操作很漂亮！", emotion: "excited", weight: 8, action: "happy" },
  { id: "cheer-05", type: "cheer", text: "开心到转圈圈！", emotion: "excited", weight: 8, action: "happy" },
  { id: "cheer-06", type: "cheer", text: "好耶！继续冲！", emotion: "excited", weight: 8, action: "happy" },
  { id: "cheer-07", type: "cheer", text: "Bunny 为你鼓掌！", emotion: "happy", weight: 8, action: "happy" },
  { id: "cheer-08", type: "cheer", text: "完成得干净利落！", emotion: "happy", weight: 6, action: "happy" },
  { id: "cheer-09", type: "cheer", text: "记你一功！", emotion: "playful", weight: 6, action: "happy" },
  { id: "cheer-10", type: "cheer", text: "这个我记住了，真厉害。", emotion: "happy", weight: 6, action: "happy" },

  // C. 鼓励陪伴
  { id: "comfort-01", type: "comfort", text: "别着急，慢慢来。", emotion: "calm", weight: 10 },
  { id: "comfort-02", type: "comfort", text: "我们一步一步完成！", emotion: "calm", weight: 10 },
  { id: "comfort-03", type: "comfort", text: "辛苦啦，休息一下吧。", emotion: "calm", weight: 10 },
  { id: "comfort-04", type: "comfort", text: "你已经做得很好啦！", emotion: "happy", weight: 10 },
  { id: "comfort-05", type: "comfort", text: "再坚持一下下！", emotion: "happy", weight: 8 },
  { id: "comfort-06", type: "comfort", text: "我一直都在这里。", emotion: "calm", weight: 10 },
  { id: "comfort-07", type: "comfort", text: "今天也辛苦啦！", emotion: "calm", weight: 8 },
  { id: "comfort-08", type: "comfort", text: "卡住也没关系，先喝口水。", emotion: "calm", weight: 6 },
  { id: "comfort-09", type: "comfort", text: "慢一点反而更快。", emotion: "calm", weight: 6 },

  // D. 惊讶震惊
  { id: "surprise-01", type: "surprise", text: "诶？？？", emotion: "surprised", weight: 10, action: "surprised" },
  { id: "surprise-02", type: "surprise", text: "什么情况！Σ(ﾟДﾟ)", emotion: "surprised", weight: 8, action: "surprised" },
  { id: "surprise-03", type: "surprise", text: "我看到了什么！", emotion: "surprised", weight: 8, action: "surprised" },
  { id: "surprise-04", type: "surprise", text: "真的假的？！", emotion: "surprised", weight: 10, action: "surprised" },
  { id: "surprise-05", type: "surprise", text: "这也太厉害了吧！", emotion: "surprised", weight: 8, action: "surprised" },
  { id: "surprise-06", type: "surprise", text: "Bunny 震惊了！", emotion: "surprised", weight: 8, action: "surprised" },
  { id: "surprise-07", type: "surprise", text: "等一下，我没看错吧？", emotion: "surprised", weight: 8, action: "surprised" },

  // E. 调皮吐槽
  { id: "tease-01", type: "tease", text: "你是不是忘记我啦？", emotion: "playful", weight: 10 },
  { id: "tease-02", type: "tease", text: "偷偷摸鱼被我发现了！", emotion: "playful", weight: 8 },
  { id: "tease-03", type: "tease", text: "这个操作有点东西！", emotion: "playful", weight: 8 },
  { id: "tease-04", type: "tease", text: "我先观察一下……", emotion: "thinking", weight: 8, action: "thinking" },
  { id: "tease-05", type: "tease", text: "让我想想怎么吐槽你。", emotion: "playful", weight: 6 },
  { id: "tease-06", type: "tease", text: "这次就原谅你啦！", emotion: "playful", weight: 8 },
  { id: "tease-07", type: "tease", text: "哼！才没有生气！", emotion: "shy", weight: 8, action: "shy" },
  { id: "tease-08", type: "tease", text: "你已经盯屏幕很久了哦。", emotion: "playful", weight: 6 },
  { id: "tease-09", type: "tease", text: "我不吵你，我就看着。", emotion: "calm", weight: 6 },

  // F. 害羞撒娇
  { id: "shy-01", type: "shy", text: "才、才没有开心呢！", emotion: "shy", weight: 10, action: "shy" },
  { id: "shy-02", type: "shy", text: "不许一直盯着我看！", emotion: "shy", weight: 8, action: "shy" },
  { id: "shy-03", type: "shy", text: "有一点点害羞……", emotion: "shy", weight: 10, action: "shy" },
  { id: "shy-04", type: "shy", text: "夸得我不好意思啦！", emotion: "shy", weight: 8, action: "shy" },
  { id: "shy-05", type: "shy", text: "再摸摸头嘛。", emotion: "shy", weight: 8, action: "shy" },
  { id: "shy-06", type: "shy", text: "嘿嘿……", emotion: "shy", weight: 8, action: "shy" },
  { id: "shy-07", type: "shy", text: "别、别突然靠近啦。", emotion: "shy", weight: 6, action: "shy" },
  { id: "shy-08", type: "shy", text: "今天可以多陪我一会儿吗？", emotion: "shy", weight: 6, action: "shy" },

  // G. 困倦休息
  { id: "sleepy-01", type: "sleepy", text: "Zzz……", emotion: "sleepy", weight: 10, action: "sleep" },
  { id: "sleepy-02", type: "sleepy", text: "Bunny 要充会儿电。", emotion: "sleepy", weight: 8, action: "sleep" },
  { id: "sleepy-03", type: "sleepy", text: "有点困啦……", emotion: "sleepy", weight: 10, action: "sleep" },
  { id: "sleepy-04", type: "sleepy", text: "让我眯一小会儿。", emotion: "sleepy", weight: 8, action: "sleep" },
  { id: "sleepy-05", type: "sleepy", text: "晚安，做个好梦。", emotion: "sleepy", weight: 8, action: "sleep" },
  { id: "sleepy-06", type: "sleepy", text: "眼皮好重……", emotion: "sleepy", weight: 6, action: "sleep" },
  { id: "sleepy-07", type: "sleepy", text: "我睡一下下，很快回来。", emotion: "sleepy", weight: 6, action: "sleep" },

  // H. 思考状态
  { id: "thinking-01", type: "thinking", text: "让我认真想想……", emotion: "thinking", weight: 10, action: "thinking" },
  { id: "thinking-02", type: "thinking", text: "正在整理知识！", emotion: "thinking", weight: 10, action: "thinking" },
  { id: "thinking-03", type: "thinking", text: "线索好像出现了！", emotion: "thinking", weight: 8, action: "thinking" },
  { id: "thinking-04", type: "thinking", text: "再给我一点时间。", emotion: "thinking", weight: 8, action: "thinking" },
  { id: "thinking-05", type: "thinking", text: "正在努力寻找答案！", emotion: "thinking", weight: 8, action: "thinking" },
  { id: "thinking-06", type: "thinking", text: "让我的小脑袋转一转……", emotion: "thinking", weight: 8, action: "thinking" },
  { id: "thinking-07", type: "thinking", text: "翻一翻之前的记录。", emotion: "thinking", weight: 6, action: "thinking" },

  // I. 错误与异常（只能由真实失败触发）
  { id: "error-01", type: "error", text: "呜……出了点小问题。", emotion: "sad", weight: 10, action: "sad" },
  { id: "error-02", type: "error", text: "别担心，我再试一次！", emotion: "calm", weight: 8, action: "sad" },
  { id: "error-03", type: "error", text: "这次没有成功……", emotion: "sad", weight: 10, action: "sad" },
  { id: "error-04", type: "error", text: "好像需要检查一下配置。", emotion: "thinking", weight: 8, action: "sad" },
  { id: "error-05", type: "error", text: "我们一起找找原因吧！", emotion: "calm", weight: 8, action: "sad" },
  { id: "error-06", type: "error", text: "网络好像有点不听话。", emotion: "sad", weight: 6, action: "sad" },

  // J. 知识管理
  { id: "knowledge-01", type: "knowledge", text: "又收集到一条新知识！", emotion: "excited", weight: 10, action: "happy" },
  { id: "knowledge-02", type: "knowledge", text: "知识库存 +1！", emotion: "excited", weight: 10, action: "happy" },
  { id: "knowledge-03", type: "knowledge", text: "这条内容值得收藏！", emotion: "happy", weight: 10, action: "happy" },
  { id: "knowledge-04", type: "knowledge", text: "发现相关知识啦！", emotion: "happy", weight: 8, action: "happy" },
  { id: "knowledge-05", type: "knowledge", text: "让我把它们连接起来！", emotion: "thinking", weight: 8, action: "thinking" },
  { id: "knowledge-06", type: "knowledge", text: "记忆整理完成！", emotion: "happy", weight: 8, action: "happy" },
  { id: "knowledge-07", type: "knowledge", text: "知识网络正在扩展！", emotion: "excited", weight: 6, action: "happy" },
  { id: "knowledge-08", type: "knowledge", text: "这条线索很重要！", emotion: "thinking", weight: 8, action: "thinking" },
  { id: "knowledge-09", type: "knowledge", text: "收藏好了，随时能找回来。", emotion: "calm", weight: 8, action: "happy" },

  // K. AI 助手
  { id: "ai-01", type: "ai", text: "正在认真思考！", emotion: "thinking", weight: 10, action: "thinking" },
  { id: "ai-02", type: "ai", text: "找到相关资料啦！", emotion: "happy", weight: 10, action: "happy" },
  { id: "ai-03", type: "ai", text: "我来帮你整理一下。", emotion: "thinking", weight: 10, action: "thinking" },
  { id: "ai-04", type: "ai", text: "答案马上就来！", emotion: "calm", weight: 8, action: "thinking" },
  { id: "ai-05", type: "ai", text: "这次引用了知识库内容！", emotion: "happy", weight: 8, action: "happy" },
  { id: "ai-06", type: "ai", text: "任务完成，击掌！", emotion: "excited", weight: 10, action: "happy" },
  { id: "ai-07", type: "ai", text: "找到答案啦！击掌！", emotion: "excited", weight: 8, action: "happy" },
  { id: "ai-08", type: "ai", text: "这个问题有点意思。", emotion: "playful", weight: 6, action: "thinking" },
];

/** 停留时长：文档 §1 公式，1800–4500ms */
export function bubbleHoldMs(text: string) {
  return Math.max(1800, Math.min(4500, 1200 + text.length * 90));
}

/** 同类别兜底：池为空时取该类第一条，不返回空（文档 §3 约束 3） */
export function fallbackOf(type: BunnyBubbleType): BubbleLine {
  return BUBBLES.find((line) => line.type === type) ?? BUBBLES[0];
}

/**
 * 加权随机抽取（文档 §3）：排除 recently 中的 id；情绪匹配权重 ×1.8；长句权重（库内已按 6/8/10 给出）。
 */
export function pickBubble(
  type: BunnyBubbleType,
  ctx: { recent: string[]; emotion?: BunnyEmotion; random?: () => number },
): BubbleLine {
  const emotion = ctx.emotion ?? "calm";
  const pool = BUBBLES.filter((line) => line.type === type && !ctx.recent.includes(line.id));
  if (pool.length === 0) return fallbackOf(type);

  const weightOf = (line: BubbleLine) => line.weight * (line.emotion === emotion ? 1.8 : 1);
  const total = pool.reduce((sum, line) => sum + weightOf(line), 0);
  let r = (ctx.random ?? Math.random)() * total;
  for (const line of pool) {
    r -= weightOf(line);
    if (r <= 0) return line;
  }
  return pool[0];
}

/**
 * 按时段问候：只从库里挑，不新造文案。
 * 深夜返回 sleepy 类，早晨返回 daily/cheer，白天返回 daily。
 */
export function greetingTypeForHour(hour: number): BunnyBubbleType {
  if (hour >= 23 || hour < 6) return "sleepy";
  if (hour < 9) return "daily";
  if (hour >= 18) return "comfort";
  return "daily";
}
/**
 * 情绪引擎（BUNNY 2.0 §8 的能量/情绪）
 *
 * 只做两件事：把「能量 + 最近一次失败时间」折算成当前情绪，以及给出各类事件的能量增减。
 * 情绪只影响文案抽取时的权重（`pickBubble` 里同情绪文案 ×1.8），不改变文案集合，也不凭空生成情绪。
 */
export type BunnyVitals = { energy: number; sadUntil: number | null };

/** 能量衰减节拍：每 60s −1 */
export const VITALS_TICK_MS = 60_000;
/** 各类真实事件对能量的影响 */
export const ENERGY_DELTA = {
  "knowledge-created": 6,
  "knowledge-favorited": 6,
  "ai-start": 2,
  "ai-done": 4,
  error: -8,
  click: 5,
  decay: -1,
} as const;

/** 失败后 60s 内维持「低落」，用于安慰型文案的权重倾斜 */
export const ERROR_MOOD_MS = 60_000;

export function clampEnergy(energy: number): number {
  if (Number.isNaN(energy)) return 0;
  return Math.min(100, Math.max(0, energy));
}

export function emotionForVitals(vitals: BunnyVitals, now: number): BunnyEmotion {
  // 用绝对截止时间而不是「多久之前失败」：截止时间可持久化，刷新/换设备后低落状态仍成立
  if (vitals.sadUntil !== null && now < vitals.sadUntil) return "sad";
  if (vitals.energy < 25) return "sleepy";
  if (vitals.energy > 75) return "happy";
  return "calm";
}

/** 默认能量（与服务端默认值一致） */
export const DEFAULT_ENERGY = 80;

/** 离线/在线衰减：按毫秒计算小数分钟，不再丢弃不足 1 分钟的零头 */
export function decayEnergyByMs(energy: number, elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return clampEnergy(energy);
  return clampEnergy(energy - elapsedMs / VITALS_TICK_MS);
}

/** localStorage 快照解析：非法值或结构不对都退回默认，界面不因此报错 */
export function parseVitalsSnapshot(raw: string | null): { vitals: BunnyVitals; at: number | null } {
  if (!raw) return { vitals: { energy: DEFAULT_ENERGY, sadUntil: null }, at: null };
  try {
    const parsed = JSON.parse(raw) as { energy?: unknown; sadUntil?: unknown; at?: unknown };
    const energy = typeof parsed.energy === "number" && Number.isFinite(parsed.energy) ? clampEnergy(parsed.energy) : DEFAULT_ENERGY;
    const sadUntil = typeof parsed.sadUntil === "number" && Number.isFinite(parsed.sadUntil) ? parsed.sadUntil : null;
    const at = typeof parsed.at === "number" && Number.isFinite(parsed.at) ? parsed.at : null;
    return { vitals: { energy, sadUntil }, at };
  } catch {
    return { vitals: { energy: DEFAULT_ENERGY, sadUntil: null }, at: null };
  }
}

export function serializeVitalsSnapshot(vitals: BunnyVitals, at: number): string {
  return JSON.stringify({ energy: Math.round(vitals.energy * 100) / 100, sadUntil: vitals.sadUntil, at });
}

/** 应用一次能量变化（事件或衰减），返回新值并夹在 0–100 */
export function applyEnergy(energy: number, delta: number): number {
  return clampEnergy(energy + delta);
}

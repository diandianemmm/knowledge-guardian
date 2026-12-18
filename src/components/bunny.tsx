"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, Rabbit, Sparkles, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { BubbleScheduler, idleBubbleDelay } from "@/components/bunny-scheduler";
import { FRAME_MS, frameAt, frameOffsetX } from "@/components/bunny-frame-player";
import {
  DEFAULT_ENERGY,
  ENERGY_DELTA,
  ERROR_MOOD_MS,
  VITALS_TICK_MS,
  applyEnergy,
  decayEnergyByMs,
  emotionForVitals,
  greetingTypeForHour,
  parseVitalsSnapshot,
  serializeVitalsSnapshot,
  type BunnyBubbleType,
  type BunnyEmotion,
  type BunnyVitals,
} from "@/components/bunny-copy";
import { apiFetch } from "@/lib/api-client";

const POSITION_KEY = "kg_bunny_position";
const HIDDEN_KEY = "kg_bunny_hidden";
const PAUSED_KEY = "kg_bunny_paused";
const STYLE_KEY = "kg_pet_style";
const SIZE_KEY = "kg_pet_size";
/* 3.2.1 §11 桌宠设置项（默认值 + localStorage 持久化） */
const BUBBLE_KEY = "kg_bunny_bubbles";
const QUIET_KEY = "kg_bunny_quiet";
const FREQ_KEY = "kg_bunny_freq";
const MOTION_KEY = "kg_bunny_motion";
/* 能量缓存（服务端为准，这里是离线兜底） */
const VITALS_KEY = "kg_bunny_vitals";

/**
 * 3.2.1 · 文字泡改由文案库 + 调度器驱动
 * 文案：`bunny-copy.ts`（11 类 112 条，来自 docs/external-bunny/BUNNY-BUBBLE-LIBRARY.md）
 * 调度：`bunny-scheduler.ts`（10 分钟去重、类别 60s 冷却、优先级替换、队列上限 2）
 * error 类只由真实失败事件触发，本组件不含任何随机 error 入口。
 */
const BUBBLE_PRIORITY = { autonomous: 10 as const, reaction: 60 as const, cheer: 65 as const, knowledge: 70 as const, ai: 70 as const, error: 85 as const };

/** 业务侧埋点入口：真实事件发生时派发，组件只认事件、不自己造事件 */
export function emitBunnyEvent(type: "knowledge-created" | "knowledge-favorited" | "ai-start" | "ai-done" | "error", detail: Record<string, unknown> = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("kg:bunny-event", { detail: { type, ...detail } }));
}

/** 可切换的助手形象：素材来自用户提供的三视图，已裁掉白底取正面 */
/**
 * ratio = 单帧宽 / 单帧高（由素材实测：每格宽 = 立绘宽，sheet 高 460，横向 8 格）
 * idle 帧图集为待机呼吸循环（8 帧），不是 8 个独立肢体动作。
 */
export const PET_STYLES = [
  { id: "whale", name: "鲸汐", desc: "蓝发鲸尾女仆", accent: "#6366F1", ratio: 338 / 460, frames: 8 },
  { id: "autumn", name: "秋橙", desc: "橙发花饰少女", accent: "#F59E0B", ratio: 378 / 460, frames: 8 },
  { id: "dragon", name: "白鳞", desc: "白龙角少女", accent: "#A78BFA", ratio: 370 / 460, frames: 8 },
  { id: "fan", name: "扇月", desc: "蓝发团扇少女", accent: "#3B82F6", ratio: 387 / 460, frames: 8 },
  { id: "moon", name: "银月", desc: "银发新月少女", accent: "#8B5CF6", ratio: 402 / 460, frames: 8 },
] as const;

const SIZES = [
  { id: "sm", label: "小", height: 168 },
  { id: "md", label: "中", height: 224 },
  { id: "lg", label: "大", height: 288 },
] as const;

type StyleId = (typeof PET_STYLES)[number]["id"];
type SizeId = (typeof SIZES)[number]["id"];

/**
 * 动作帧图集（2026-12-18 第二版交付：5 角色 × 15 动作共 75 张，新增 thinking / sad / excited，含 15 张 idle）。
 * 素材为 4 列网格、480×460 帧格、8px 透明间隙（列步进 488、行步进 468），
 * 全部按同一公式裁成横向条带，单帧宽 480，ratio = 480 / 460，不走原图集 background-position。
 * loop=持续循环（float / dance / sleep / idle / excited）；one-shot 播放一次回 idle；drag 在拖拽期间循环。
 */
const ACTIONS = {
  blink: { frames: 3, label: "眨眼", loop: false },
  float: { frames: 8, label: "悬浮", loop: true },
  happy: { frames: 8, label: "开心", loop: false },
  sleep: { frames: 8, label: "睡觉", loop: true },
  drag: { frames: 4, label: "拖拽", loop: true },
  wave: { frames: 8, label: "挥手", loop: false },
  dance: { frames: 16, label: "舞蹈", loop: true },
  shy: { frames: 6, label: "害羞", loop: false },
  surprise: { frames: 6, label: "惊讶", loop: false },
  special: { frames: 8, label: "特效", loop: false },
  interact: { frames: 16, label: "互动", loop: false },
  thinking: { frames: 8, label: "思考", loop: false },
  sad: { frames: 8, label: "难过", loop: false },
  excited: { frames: 8, label: "兴奋", loop: true },
} as const;

type ActionId = keyof typeof ACTIONS;
const ACTION_ORDER = Object.keys(ACTIONS) as ActionId[];
const ACTION_RATIO = 480 / 460;
const BLINK_RANGE_MS: [number, number] = [8000, 15000];
const SLEEP_AFTER_MS = 30000;

/**
 * AI 助手桌宠：可切换形象、拖拽、点击说话、右键菜单、尺寸调节。
 * 参考 dsh-pet 的桌面宠物交互（拖拽/甩抛、右键菜单、气泡、减少动态效果），
 * 但保持「陪伴角色」定位：不接收输入、不调用 AI，因此不是聊天机器人。
 */
export function Bunny({ enabled, paused: initialPaused }: { enabled: boolean; paused: boolean }) {
  const [hidden, setHidden] = useState(false);
  const [paused, setPaused] = useState(initialPaused);
  const [style, setStyle] = useState<StyleId>("whale");
  const [size, setSize] = useState<SizeId>("md");
  const [prefs, setPrefs] = useState<{ bubbles: boolean; quiet: boolean; freq: "normal" | "low"; motion: "full" | "calm" }>({
    bubbles: true,
    quiet: false,
    freq: "normal",
    motion: "full",
  });
  // 情绪引擎：能量随时间衰减、被真实事件增减，情绪由能量与「低落截止时刻」折算，不凭空生成。
  // 能量以服务端为准（跨设备一致），localStorage 只做缓存与离线兜底。
  const [vitals, setVitals] = useState<BunnyVitals>({ energy: DEFAULT_ENERGY, sadUntil: null });
  const vitalsRef = useRef(vitals);
  useEffect(() => {
    vitalsRef.current = vitals;
  }, [vitals]);
  const vitalsMarkRef = useRef(Date.now());
  const vitalsHydratedRef = useRef(false);
  const bumpEnergy = useCallback((delta: number, failure = false) => {
    setVitals((prev) => ({
      energy: applyEnergy(prev.energy, delta),
      // 低落用绝对截止时间，能随服务端持久化，刷新与换设备后仍成立
      sadUntil: failure ? Date.now() + ERROR_MOOD_MS : prev.sadUntil,
    }));
  }, []);

  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [bubble, setBubble] = useState("");
  const [bubbleLive, setBubbleLive] = useState(false);
  // 气泡所属文案类别（daily/ai/error/knowledge…），仅供取证与排查，不参与渲染逻辑
  const [bubbleCat, setBubbleCat] = useState("");
  const schedulerRef = useRef<BubbleScheduler | null>(null);
  if (!schedulerRef.current) {
    schedulerRef.current = new BubbleScheduler(
      (line, meta) => {
        setBubble(line.text);
        setBubbleLive(meta.announce);
        setBubbleCat(line.type);
      },
      () => setBubble(""),
    );
  }
  const hoverTimerRef = useRef<number | null>(null);
  const greetRef = useRef(false);
  const greetTimerRef = useRef<number | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [reduced, setReduced] = useState(false);
  const [action, setAction] = useState<ActionId | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    lastX: number;
    lastY: number;
    lastT: number;
    vx: number;
    vy: number;
  } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const throwRef = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const dragEndRef = useRef(0);
  const actionRef = useRef<ActionId | null>(null);

  useEffect(() => {
    try {
      const savedPosition = localStorage.getItem(POSITION_KEY);
      if (savedPosition) setPosition(JSON.parse(savedPosition));
      setHidden(localStorage.getItem(HIDDEN_KEY) === "1");
      setPrefs({
        bubbles: localStorage.getItem(BUBBLE_KEY) !== "0",
        quiet: localStorage.getItem(QUIET_KEY) === "1",
        freq: localStorage.getItem(FREQ_KEY) === "low" ? "low" : "normal",
        motion: localStorage.getItem(MOTION_KEY) === "calm" ? "calm" : "full",
      });
      setPaused(localStorage.getItem(PAUSED_KEY) === "1" || initialPaused);
      const savedStyle = localStorage.getItem(STYLE_KEY) as StyleId | null;
      if (savedStyle && PET_STYLES.some((item) => item.id === savedStyle)) setStyle(savedStyle);
      const savedSize = localStorage.getItem(SIZE_KEY) as SizeId | null;
      if (savedSize && SIZES.some((item) => item.id === savedSize)) setSize(savedSize);
      setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch {
      /* 本地存储不可用时使用默认值 */
    }
  }, [initialPaused]);

  const persist = useCallback((key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* 忽略 */
    }
  }, []);

  const persistPosition = useCallback((value: { x: number; y: number }) => {
    persist(POSITION_KEY, JSON.stringify(value));
  }, [persist]);

  useEffect(() => {
    if (!position || !wrapRef.current) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const rect = wrapRef.current.getBoundingClientRect();
    if (position.x > width - rect.width - 8 || position.y > height - rect.height - 8) {
      setPosition(null);
    }
  }, [position]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (event: MouseEvent) => {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) return;
      setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  useEffect(() => {
    setAction(null);
  }, [style]);

  useEffect(() => {
    if (paused || reduced) setAction(null);
  }, [paused, reduced]);

  /* 能量载入：先读本机缓存（离线可用），再以服务端为准（跨设备一致），两处都按毫秒补算离线衰减 */
  useEffect(() => {
    let cancelled = false;
    const now = Date.now();
    const cached = parseVitalsSnapshot(window.localStorage.getItem(VITALS_KEY));
    if (cached.at !== null) {
      setVitals({ energy: decayEnergyByMs(cached.vitals.energy, now - cached.at), sadUntil: cached.vitals.sadUntil });
      vitalsMarkRef.current = now;
    }
    vitalsHydratedRef.current = true;
    void (async () => {
      try {
        const response = await apiFetch("/api/pet/vitals", { cache: "no-store" });
        if (!response.ok) return;
        const payload = (await response.json()) as {
          ok?: boolean;
          data?: { energy?: number; energyAt?: string; sadUntil?: string | null };
        };
        if (cancelled || !payload.ok || typeof payload.data?.energy !== "number") return;
        const loadedAt = Date.now();
        const energyAt = payload.data.energyAt ? Date.parse(payload.data.energyAt) : loadedAt;
        setVitals({
          energy: decayEnergyByMs(payload.data.energy, loadedAt - energyAt),
          sadUntil: payload.data.sadUntil ? Date.parse(payload.data.sadUntil) : null,
        });
        vitalsMarkRef.current = loadedAt;
      } catch {
        // 未登录/离线：保留缓存值，不打扰界面
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* 能量衰减：按「距上次计量」的真实毫秒折算，零头不再丢弃；暂停时不衰减也不推进计量点 */
  useEffect(() => {
    if (!enabled || paused) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const elapsed = now - vitalsMarkRef.current;
      vitalsMarkRef.current = now;
      setVitals((prev) => ({ ...prev, energy: decayEnergyByMs(prev.energy, elapsed) }));
    }, VITALS_TICK_MS);
    return () => window.clearInterval(timer);
  }, [enabled, paused]);

  /* 能量写回：本机缓存立即写、服务端防抖 1.2s 写（hydrate 之前不写，避免用默认值覆盖服务端） */
  useEffect(() => {
    if (!vitalsHydratedRef.current) return;
    const now = Date.now();
    window.localStorage.setItem(VITALS_KEY, serializeVitalsSnapshot(vitals, now));
    const timer = window.setTimeout(() => {
      void apiFetch("/api/pet/vitals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ energy: vitals.energy, sadUntil: vitals.sadUntil }),
      }).catch(() => {
        // 写失败只影响跨设备同步，本机缓存仍有效；不弹错、不打断交互
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [vitals]);

  /* 眨眼：idle 且未拖拽时按 8–15s 随机间隔单次触发；不覆盖其它正在播放的动作 */
  useEffect(() => {
    // 「克制动画」下不自动眨眼：只保留用户主动触发的动作
    if (!enabled || hidden || paused || reduced || prefs.motion === "calm") return;
    let timer = 0;
    const schedule = () => {
      timer = window.setTimeout(() => {
        setAction((prev) => (prev === null && !dragRef.current ? "blink" : prev));
        schedule();
      }, BLINK_RANGE_MS[0] + Math.random() * (BLINK_RANGE_MS[1] - BLINK_RANGE_MS[0]));
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [enabled, hidden, paused, reduced, prefs.motion]);

  /* 打盹：30s 无指针/键盘操作进入 sleep 循环，任何操作立即醒回 idle */
  useEffect(() => {
    actionRef.current = action;
  }, [action]);

  useEffect(() => {
    // 「克制动画」下也不自动打盹：休息动作同样属于自主动画
    if (!enabled || hidden || paused || reduced || prefs.motion === "calm") return;
    let timer = 0;
    const fire = () => {
      if (actionRef.current === null) {
        setAction("sleep");
        speak("sleepy", 45);
      } else timer = window.setTimeout(fire, 2000);
    };
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(fire, SLEEP_AFTER_MS);
    };
    const wake = () => {
      if (actionRef.current === "sleep") speak("surprise", 85);
      setAction((prev) => (prev === "sleep" ? null : prev));
      arm();
    };
    arm();
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
    };
  }, [enabled, hidden, paused, reduced]);

  const openMenuAbovePet = useCallback(() => {
    // 菜单向上展开：高度取「桌宠上方可用空间」与「视口高度 - 96」的较小值，
    // 再用 max-height 允许内部滚动。否则在矮视口/靠底位置会把菜单推到视口外（已实测踩过）。
    const rect = wrapRef.current?.getBoundingClientRect();
    const spaceAbove = Math.max(200, (rect?.top ?? 480) - 24);
    const height = Math.max(200, Math.min(window.innerHeight - 96, spaceAbove));
    setMenu({ x: 0, y: -height });
  }, []);

  // 偏好用 ref 读取：问候定时器在首屏 900ms 后触发，若闭包捕获的是初始默认值，
// 用户刚关掉气泡/开启安静模式会被旧值绕过（已实测：静音后仍出现问候气泡）。
  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  const speak = useCallback(
    (
      type: BunnyBubbleType,
      priority: 10 | 45 | 50 | 60 | 65 | 68 | 70 | 85,
      options: { forced?: boolean; announce?: boolean; supersede?: boolean; emotion?: BunnyEmotion } = {},
    ) => {
      if (paused || reduced) return;
      const current = prefsRef.current;
      if (!current.bubbles) return;
      // 安静模式只保留用户主动触发的气泡（forced），自主问候/闲聊全部静音
      if (current.quiet && !options.forced) return;
      // 当前情绪交给调度器做文案权重（同情绪文案 ×1.8），文案集合不变
      const emotion = options.emotion ?? emotionForVitals(vitalsRef.current, Date.now());
      schedulerRef.current?.request(type, priority, { ...options, emotion });
    },
    [paused, reduced],
  );

  /* 问候：每个会话一次，只从文案库挑（深夜 sleepy / 傍晚 comfort / 其余 daily）
     用 ref 记录「已问候」与定时器句柄，避免 paused/reduced 变化导致 speak 标识变化时
     把已排好的问候定时器清掉（已实测踩过：清理函数在依赖变化时执行，问候永远不会出现）。 */
  useEffect(() => {
    if (!enabled || paused || reduced || greetRef.current || !prefs.bubbles || prefs.quiet) return;
    greetRef.current = true;
    greetTimerRef.current = window.setTimeout(
      () => speak(greetingTypeForHour(new Date().getHours()), BUBBLE_PRIORITY.reaction),
      900,
    );
  }, [enabled, paused, reduced, speak, prefs.bubbles, prefs.quiet]);

  useEffect(
    () => () => {
      if (greetTimerRef.current) window.clearTimeout(greetTimerRef.current);
    },
    [],
  );

  /* 自主气泡：60–180s 随机；低频 ×2、页面隐藏 ×3；安静模式或关闭气泡时不说话 */
  useEffect(() => {
    if (!enabled || hidden || paused || reduced || !prefs.bubbles || prefs.quiet) return;
    let timer = 0;
    const loop = () => {
      timer = window.setTimeout(() => {
        if (!dragRef.current && !document.hidden) {
          speak(Math.random() < 0.6 ? "daily" : "tease", BUBBLE_PRIORITY.autonomous);
        }
        loop();
      }, idleBubbleDelay(prefs.freq, document.hidden));
    };
    loop();
    return () => window.clearTimeout(timer);
  }, [enabled, hidden, paused, reduced, speak, prefs.bubbles, prefs.quiet, prefs.freq]);

  /* 业务事件 → 气泡（只认真实事件；error 必须带 reason 才显示） */
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = ((event as CustomEvent).detail ?? {}) as { type?: string; reason?: string };
      if (paused || reduced || !detail.type) return;
      if (detail.type === "knowledge-created" || detail.type === "knowledge-favorited") {
        bumpEnergy(ENERGY_DELTA["knowledge-created"]);
        speak("knowledge", BUBBLE_PRIORITY.knowledge, { announce: true });
      } else if (detail.type === "ai-start") {
        bumpEnergy(ENERGY_DELTA["ai-start"]);
        speak("ai", 50, { announce: false });
      } else if (detail.type === "ai-done") {
        // 完成是同一件事的后续状态：覆盖 ai-start 留下的同类冷却（否则被 60s 冷却吞掉）
        bumpEnergy(ENERGY_DELTA["ai-done"]);
        speak("ai", BUBBLE_PRIORITY.ai, { announce: true, supersede: true });
      } else if (detail.type === "error" && detail.reason) {
        bumpEnergy(ENERGY_DELTA.error, true);
        speak("error", BUBBLE_PRIORITY.error, { announce: true });
      }
    };
    window.addEventListener("kg:bunny-event", handler);
    return () => window.removeEventListener("kg:bunny-event", handler);
  }, [paused, reduced, speak]);

  useEffect(() => () => schedulerRef.current?.dispose(), []);

  const current = PET_STYLES.find((item) => item.id === style) ?? PET_STYLES[0];
  const height = SIZES.find((item) => item.id === size)?.height ?? 224;
  const active = action ? ACTIONS[action] : null;
  const frames = active ? active.frames : current.frames;
  const ratio = active ? ACTION_RATIO : current.ratio;

  /* 帧播放：单一 rAF 循环写 backgroundPosition（不再靠 CSS steps 动画，也不逐帧 setState）
     —— 帧序列由 frameAt 决定，单次播放播完回 idle；暂停/减少动效/克制动画时停在首帧 */
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const framesNow = active ? active.frames : current.frames;
    const frameWidth = Math.round(height * ratio);
    const sheet = action ? `/pets/${style}-${action}-sheet.png` : `/pets/${style}-idle-sheet.png`;
    el.style.backgroundImage = `url(${sheet})`;
    el.style.backgroundSize = `${frameWidth * framesNow}px ${height}px`;
    el.style.backgroundPosition = "0px 0px";
    el.dataset.petFrame = "0";
    if (paused || reduced || prefs.motion === "calm") return;
    const loop = active ? active.loop : true;
    const start = performance.now();
    let lastIndex = -1;
    let raf = 0;
    const tick = (now: number) => {
      const { index, done } = frameAt(now - start, { frames: framesNow, frameMs: FRAME_MS, loop });
      if (index !== lastIndex) {
        el.style.backgroundPosition = `${frameOffsetX(index, frameWidth)}px 0px`;
        el.dataset.petFrame = String(index);
        lastIndex = index;
      }
      if (done) {
        if (active && !active.loop) setAction(null);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [action, active, current.frames, frameRef, height, paused, prefs.motion, ratio, reduced, setAction, style]);

  function onPointerDown(event: React.PointerEvent) {
    if ((event.target as HTMLElement).closest("[data-bunny-control]")) return;
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
      lastX: event.clientX,
      lastY: event.clientY,
      lastT: event.timeStamp,
      vx: 0,
      vy: 0,
    };
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent) {
    if (!dragRef.current) return;
    const dx = event.clientX - dragRef.current.startX;
    const dy = event.clientY - dragRef.current.startY;
    if (!dragRef.current.moved && Math.abs(dx) + Math.abs(dy) > 3) {
      dragRef.current.moved = true;
      if (!paused && !reduced) setAction("drag");
    }
    // 记录瞬时速度（px/ms），供松手后的甩抛惯性使用
    const dt = Math.max(1, event.timeStamp - dragRef.current.lastT);
    dragRef.current.vx = (event.clientX - dragRef.current.lastX) / dt;
    dragRef.current.vy = (event.clientY - dragRef.current.lastY) / dt;
    dragRef.current.lastX = event.clientX;
    dragRef.current.lastY = event.clientY;
    dragRef.current.lastT = event.timeStamp;
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const maxX = window.innerWidth - rect.width - 8;
    const maxY = window.innerHeight - rect.height - 8;
    setPosition({
      x: Math.max(8, Math.min(maxX, dragRef.current.originX + dx)),
      y: Math.max(64, Math.min(maxY, dragRef.current.originY + dy)),
    });
  }

  function onPointerUp() {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.moved) dragEndRef.current = Date.now();
    setAction((prev) => (prev === "drag" ? null : prev));
    if (!drag) return;
    const speed = Math.hypot(drag.vx, drag.vy);
    // 甩抛惯性：松手速度足够且未开启减少动态效果时，沿速度方向衰减滑行
    if (drag.moved && !reduced && speed > 0.35 && position) {
      let x = position.x;
      let y = position.y;
      let vx = drag.vx * 16;
      let vy = drag.vy * 16;
      if (throwRef.current) cancelAnimationFrame(throwRef.current);
      const step = () => {
        vx *= 0.92;
        vy *= 0.92;
        x += vx;
        y += vy;
        const rect = wrapRef.current?.getBoundingClientRect();
        const maxX = window.innerWidth - (rect?.width ?? 0) - 8;
        const maxY = window.innerHeight - (rect?.height ?? 0) - 8;
        if (x < 8 || x > maxX) vx *= -0.4;
        if (y < 64 || y > maxY) vy *= -0.4;
        x = Math.max(8, Math.min(maxX, x));
        y = Math.max(64, Math.min(maxY, y));
        setPosition({ x, y });
        if (Math.hypot(vx, vy) > 0.4) {
          throwRef.current = requestAnimationFrame(step);
        } else {
          throwRef.current = null;
          setPosition((value) => {
            if (value) persistPosition(value);
            return value;
          });
        }
      };
      throwRef.current = requestAnimationFrame(step);
      return;
    }
    if (position) persistPosition(position);
  }

  if (!enabled || hidden) return null;

  return (
    <div
      ref={wrapRef}
      style={
        position ? { left: `${position.x}px`, top: `${position.y}px`, right: "auto", bottom: "auto" } : undefined
      }
      className={cn("fixed right-4 z-40 select-none max-md:bottom-[76px] md:bottom-6 md:right-6", position ? "fixed" : "")}
    >
      {bubble ? (
        <div
          role="status"
          aria-live={bubbleLive ? "polite" : "off"}
          data-pet-bubble={bubbleLive ? "announce" : "quiet"}
          data-pet-bubble-cat={bubbleCat || undefined}
          className="absolute bottom-[calc(100%+4px)] right-0 w-[228px] animate-fadeUp rounded-xl border border-[rgba(148,163,184,0.18)] bg-[var(--surface-3)] px-3 py-2 text-[11.5px] leading-relaxed text-[#D5E4F5] shadow-lg"
        >
          {bubble}
          <button
            type="button"
            onClick={() => setBubble("")}
            aria-label="关闭气泡"
            className="absolute -right-2 -top-2 rounded-full border border-[var(--border-strong)] bg-[#111927] p-1 text-[var(--text-2)]"
          >
            <X size={10} />
          </button>
        </div>
      ) : null}

      {menu ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label="桌宠设置"
          data-pet-menu="1"
          className="absolute z-50 max-h-[calc(100vh-96px)] w-[226px] overflow-y-auto overflow-x-hidden rounded-xl border border-[rgba(148,163,184,0.18)] bg-[var(--surface-3)] p-1.5 shadow-[0_18px_40px_rgba(4,6,12,0.6)]"
          style={{
            left: Math.max(0, Math.min(menu.x, window.innerWidth - 250)),
            top: menu.y,
            maxHeight: Math.min(window.innerHeight - 96, Math.abs(menu.y) || 360),
          }}
        >
          <p className="px-2 pb-1 pt-1 text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-3)]">形象</p>
          {PET_STYLES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitemradio"
              aria-checked={item.id === style}
              data-pet-style={item.id}
              onClick={() => {
                setStyle(item.id);
                persist(STYLE_KEY, item.id);
                setMenu(null);
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition",
                item.id === style ? "bg-[rgba(99,102,241,0.16)]" : "hover:bg-[rgba(148,163,184,0.08)]",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/pets/${item.id}-thumb.png`}
                alt=""
                width={30}
                height={30}
                className="h-[30px] w-[30px] shrink-0 rounded-md bg-[rgba(255,255,255,0.06)] object-cover"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] text-[var(--text)]">{item.name}</span>
                <span className="block truncate text-[10px] text-[var(--text-3)]">{item.desc}</span>
              </span>
              {item.id === style ? <span className="text-[10px] text-[#A5B4FC]">当前</span> : null}
            </button>
          ))}

          <div className="my-1 h-px bg-[rgba(148,163,184,0.12)]" />
          <p className="px-2 pb-1 pt-0.5 text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-3)]">大小</p>
          <div className="flex gap-1 px-1 pb-1">
            {SIZES.map((item) => (
              <button
                key={item.id}
                type="button"
                data-pet-size={item.id}
                onClick={() => {
                  setSize(item.id);
                  persist(SIZE_KEY, item.id);
                }}
                className={cn(
                  "flex-1 rounded-md py-1 text-[11px] transition",
                  item.id === size
                    ? "bg-[rgba(99,102,241,0.18)] text-[#C7D2FE]"
                    : "text-[var(--text-2)] hover:bg-[rgba(148,163,184,0.08)]",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="my-1 h-px bg-[rgba(148,163,184,0.12)]" />
          <p className="px-2 pb-1 pt-0.5 text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-3)]">设置</p>
          <div className="grid grid-cols-2 gap-1 px-1">
            {(
              [
                { key: "bubbles", label: "气泡", on: prefs.bubbles, value: prefs.bubbles ? "off" : "on" },
                { key: "quiet", label: "安静模式", on: prefs.quiet, value: prefs.quiet ? "off" : "on" },
                { key: "freq", label: prefs.freq === "low" ? "低频" : "标准频率", on: prefs.freq === "low", value: prefs.freq === "low" ? "normal" : "low" },
                { key: "motion", label: prefs.motion === "calm" ? "克制动画" : "完整动画", on: prefs.motion === "calm", value: prefs.motion === "calm" ? "full" : "calm" },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                data-pet-pref={item.key}
                data-pet-pref-value={String(item.on)}
                aria-pressed={item.on}
                onClick={() => {
                  const next = { ...prefs };
                  if (item.key === "bubbles") {
                    next.bubbles = item.value === "on";
                    localStorage.setItem(BUBBLE_KEY, next.bubbles ? "1" : "0");
                  } else if (item.key === "quiet") {
                    next.quiet = item.value === "on";
                    localStorage.setItem(QUIET_KEY, next.quiet ? "1" : "0");
                  } else if (item.key === "freq") {
                    next.freq = item.value === "low" ? "low" : "normal";
                    localStorage.setItem(FREQ_KEY, next.freq);
                  } else {
                    next.motion = item.value === "calm" ? "calm" : "full";
                    localStorage.setItem(MOTION_KEY, next.motion);
                  }
                  if (item.key === "bubbles" && item.value !== "on") setBubble("");
                  setPrefs(next);
                }}
                className={cn(
                  "rounded-md py-1 text-[11px] transition",
                  item.on ? "bg-[rgba(99,102,241,0.18)] text-[#C7D2FE]" : "text-[var(--text-2)] hover:bg-[rgba(148,163,184,0.08)]",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="my-1 h-px bg-[rgba(148,163,184,0.12)]" />
          <p className="px-2 pb-1 pt-0.5 text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-3)]">动作</p>
          <div className="grid grid-cols-3 gap-1 px-1">
            {ACTION_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                data-pet-anim={id}
                aria-pressed={action === id}
                onClick={() => {
                  if (!paused && !reduced) setAction(id);
                  setMenu(null);
                }}
                className={cn(
                  "rounded-md py-1 text-[11px] transition",
                  action === id
                    ? "bg-[rgba(99,102,241,0.18)] text-[#C7D2FE]"
                    : "text-[var(--text-2)] hover:bg-[rgba(148,163,184,0.08)]",
                )}
              >
                {ACTIONS[id].label}
              </button>
            ))}
            <button
              type="button"
              data-pet-anim="idle"
              onClick={() => {
                setAction(null);
                setMenu(null);
              }}
              className="rounded-md py-1 text-[11px] text-[var(--text-2)] transition hover:bg-[rgba(148,163,184,0.08)]"
            >
              待机
            </button>
          </div>

          <div className="my-1 h-px bg-[rgba(148,163,184,0.12)]" />
          <button
            type="button"
            data-pet-action="toggle-pause"
            onClick={() => {
              const next = !paused;
              setPaused(next);
              persist(PAUSED_KEY, next ? "1" : "0");
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-[#CBD5E1] hover:bg-[rgba(148,163,184,0.08)]"
          >
            {paused ? <Play size={12} /> : <Pause size={12} />}
            {paused ? "继续动画" : "暂停动画"}
          </button>
          <button
            type="button"
            data-pet-action="reset-position"
            onClick={() => {
              setPosition(null);
              try {
                localStorage.removeItem(POSITION_KEY);
              } catch {
                /* 忽略 */
              }
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-[#CBD5E1] hover:bg-[rgba(148,163,184,0.08)]"
          >
            <Rabbit size={12} />
            回到右下角
          </button>
          <button
            type="button"
            data-pet-action="hide"
            onClick={() => {
              setHidden(true);
              persist(HIDDEN_KEY, "1");
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-[var(--text-2)] hover:bg-[rgba(148,163,184,0.08)]"
          >
            <X size={12} />
            隐藏桌宠
          </button>
        </div>
      ) : null}

      {/* 帧动画：idle 横向 8 格呼吸循环；动作图集按 steps(N) 播放，one-shot 结束回 idle，loop 持续到被替换 */}
      <div
        role="img"
        aria-label={`AI 助手「${current.name}」${paused ? "（已暂停）" : ""}`}
        title={`${current.name} · ${current.desc}（拖动移动，右键切换形象）`}
        data-paused={paused ? "true" : "false"}
        data-pet-frames={frames}
        data-pet-state={action ?? "idle"}
        data-pet-loop={active ? String(active.loop) : "false"}
        data-pet-energy={vitals.energy.toFixed(1)}
        data-pet-emotion={emotionForVitals(vitals, Date.now())}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerEnter={() => {
          if (paused || reduced || dragRef.current) return;
          if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = window.setTimeout(() => {
            // 悬浮 800ms → 30% 概率害羞（文档 §8），其余情况不打扰
            if (Math.random() < 0.3) {
              setAction((prev) => prev ?? "shy");
              speak("shy", 68);
            }
          }, 800);
        }}
        onPointerLeave={() => {
          if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = null;
        }}
        onClick={() => {
          if (dragRef.current?.moved || Date.now() - dragEndRef.current < 400) return;
          bumpEnergy(ENERGY_DELTA.click);
          speak("daily", BUBBLE_PRIORITY.reaction, { forced: true, announce: true });
          if (!paused && !reduced) setAction((prev) => (prev === "interact" ? prev : "interact"));
        }}
        onDoubleClick={() => {
          if (dragRef.current?.moved || Date.now() - dragEndRef.current < 400 || paused || reduced) return;
          setAction("wave");
          speak("cheer", BUBBLE_PRIORITY.cheer, { forced: true, announce: true });
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          openMenuAbovePet();
        }}
        className={cn(
          "relative block cursor-grab touch-none overflow-hidden drop-shadow-[0_10px_24px_rgba(4,6,12,0.45)] active:cursor-grabbing",
          // 「克制动画」关闭悬浮位移与自动眨眼，只播用户触发的动作
          paused || reduced || prefs.motion === "calm" ? "" : "animate-[floaty_6s_ease-in-out_infinite]",
        )}
        style={{ height, width: Math.round(height * ratio) }}
      >
        {/* 帧图集：单帧大小的元素 + backgroundPosition 位移，由上面的 rAF 循环推进 */}
        <div
          ref={frameRef}
          aria-hidden="true"
          data-pet-sheet={action ? `/pets/${style}-${action}-sheet.png` : `/pets/${style}-idle-sheet.png`}
          data-pet-frame="0"
          data-pet-frame-ms={String(FRAME_MS)}
          data-pet-play={
            paused || reduced || prefs.motion === "calm" ? "static" : active && !active.loop ? "once" : "loop"
          }
          className="pointer-events-none absolute left-0 top-0 select-none"
          style={{ height, width: Math.round(height * ratio) }}
        />
      </div>

      <div
        data-bunny-control
        className="mt-1 flex items-center justify-center gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 hover:opacity-100"
      >
        <button
          type="button"
          data-pet-action="open-menu"
          onClick={() => openMenuAbovePet()}
          aria-label="切换助手形象"
          title="切换助手形象 / 大小"
          className="rounded-full border border-[var(--border-strong)] bg-[var(--surface-3)] p-1.5 text-[var(--text-2)] transition hover:text-white"
        >
          <Sparkles size={12} />
        </button>
        <button
          type="button"
          onClick={() => {
            const next = !paused;
            setPaused(next);
            persist(PAUSED_KEY, next ? "1" : "0");
          }}
          aria-label={paused ? "播放桌宠动画" : "暂停桌宠动画"}
          title={paused ? "播放动画" : "暂停动画"}
          className="rounded-full border border-[var(--border-strong)] bg-[var(--surface-3)] p-1.5 text-[var(--text-2)] transition hover:text-white"
        >
          {paused ? <Play size={12} /> : <Pause size={12} />}
        </button>
        <button
          type="button"
          onClick={() => {
            setHidden(true);
            persist(HIDDEN_KEY, "1");
          }}
          aria-label="隐藏桌宠"
          title="隐藏桌宠（在设置中可恢复）"
          className="rounded-full border border-[var(--border-strong)] bg-[var(--surface-3)] p-1.5 text-[var(--text-2)] transition hover:text-white"
        >
          <Rabbit size={12} />
        </button>
      </div>
    </div>
  );
}
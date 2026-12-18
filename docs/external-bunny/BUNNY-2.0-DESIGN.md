# BUNNY-2.0-DESIGN — 动画状态机 / 情绪引擎 / 行为调度

> 状态：设计定稿，可直接照此实现。不含源码改动（当前环境无 Knowledge Guardian 仓库）。
> 配套：`BUNNY-ANIMATION-ASSET-REPORT.md`（资源与参数）、`BUNNY-BUBBLE-LIBRARY.md`（文案）、`BUNNY-AUDIT-3.2.1.md`（先查后改）。

---

## 1. 四层结构（这是整套设计的地基）

不要把"动作"当成一个字符串到处传。拆成四层，每层独立调度，互不抢权：

```
┌──────────────────────────────────────────┐
│ L4 菜单 / 设置层      （点击后出现，独立 DOM）  │
├──────────────────────────────────────────┤
│ L3 气泡层 Bubble       （说话，可叠在动作上）    │
├──────────────────────────────────────────┤
│ L2 面部叠加层 Face     （眨眼，叠在动作上）      │
├──────────────────────────────────────────┤
│ L1 主体动作层 Body     （同一时刻只允许一个）    │
└──────────────────────────────────────────┘
```

**核心规则：同一时刻 L1 只能有一个动作，L2 和 L3 可以和 L1 并行。** 文档里"跳舞时眨眼不能重启整个角色动画"就靠这个分层解决——眨眼根本不在 L1。

---

## 2. 状态表

`priority` 越大越优先；`cooldown` 是同一动作两次触发的最小间隔。

| 状态 | 图集 | 帧数 | 循环 | 优先级 | 冷却 | 可被中断 | 结束后回到 |
|---|---|---:|---|---:|---:|---|---|
| `drag` | drag | 4 | 是 | 95 | — | 否（拖拽结束才退） | float |
| `interact` | interact | 16 | 否 | 90 | 6s | 否 | float |
| `surprise` | surprise | 6 | 否 | 85 | 8s | 是（被更高优先级） | float |
| `happy` | happy | 8 | 否 | 70 | 4s | 是 | float |
| `shy` | shy | 6 | 否 | 68 | 6s | 是 | float |
| `special` | special | 8 | 否 | 65 | 20s | 是 | float |
| `wave` | wave | 8 | 否 | 60 | 10s | 是 | float |
| `dance` | dance | 16 | 是 | 55 | 30s | 是 | float |
| `thinking` | thinking | 8 | 是 | 50 | — | 是（AI 返回即退） | float |
| `sad` | sad | 8 | 否 | 45 | 10s | 是 | float |
| `sleep` | sleep | 8 | 是 | 30 | — | 是（任意用户操作唤醒） | float |
| `float` | float | 8 | 是 | 10 | — | —（这是默认态） | — |
| `blink`（L2） | blink | 3 | 否 | — | 2.5–6s 随机 | — | — |

`thinking` 与 `sleep` 是"占位态"：它们会一直循环，直到被显式退出，不要给它们算"播完回 float"。

---

## 3. 调度器：一个 rAF，别开第二个定时器

```ts
// engine/animation-machine.ts 伪码
class AnimationMachine {
  private raf = 0;
  private last = 0;
  private elapsed = 0;
  private frame = 0;
  private current: BunnyAction = "float";

  start() {
    this.last = performance.now();
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      const dt = now - this.last;
      if (dt < FRAME_MS[this.current]) return;      // 关键：不够一帧就直接返回
      this.last = now;
      this.advance();
    };
    this.raf = requestAnimationFrame(tick);
  }

  advance() {
    const total = FRAMES[this.current];
    const loop = LOOPS.has(this.current);
    this.frame += 1;
    if (this.frame >= total) {
      if (loop) this.frame = 0;
      else { this.emit("end", this.current); this.transition(resolveNext(this.current)); return; }
    }
    this.paint(this.frame);                        // 直接改 style，不进 React state
  }

  transition(to: BunnyAction, force = false) {
    if (!force && PRIORITY[to] < PRIORITY[this.current] && this.isPlaying(this.current)) return false;
    if (!force && onCooldown(to)) return false;
    this.current = to; this.frame = 0; this.last = performance.now();
    this.paint(0);
    return true;
  }
}
```

要点：
- **不要**用 `setInterval`。rAF + 时间累加天然不会因掉帧而越跑越快。
- `paint()` 只改 `element.style.backgroundPosition`，**不要** `setState`。React 每帧重渲染 65 张 1944px 的图，必卡。
- 卸载时 `cancelAnimationFrame(this.raf)`。

---

## 4. 优先级与中断

```
drag(95) > interact(90) > surprise(85) > happy(70) > shy(68) > special(65)
        > wave(60) > dance(55) > thinking(50) > sad(45) > sleep(30) > float(10)
```

- 高优先级可打断低优先级；低优先级**不得**打断仍在播放的高优先级（`interact` 播到第 8 帧时来一个随机 `wave`，直接丢弃）。
- `drag` 一旦开始，屏蔽自主行为、屏蔽 hover 动作，气泡照常可以说。
- `thinking` 由 AI 请求开始触发，AI 返回/失败/超时必须退出——**不要用定时器兜底伪造完成**。

---

## 5. 过渡规则

| From → To | 规则 |
|---|---|
| 任意 → `float` | 直接切，`float` 首帧与多数的末帧姿势接近，肉眼无跳 |
| `float` → X | 允许，X 播完自动回 `float` |
| `drag` 结束 | 强制 `float`，不吃冷却 |
| `sleep` 中任意用户操作 | 立即唤醒到 `surprise`，气泡「啊…我没睡！」 |
| `thinking` 中断 | 回 `float`，不播 `sad`（思考被打断不算失败） |

**禁止**：动作未播完就重播同动作（会导致"卡在第一帧"）；动作结束停在中途帧（`advance()` 到末尾必须触发 `transition`）。

---

## 6. 面部叠加层（眨眼）

- 眨眼是**独立图集 + 独立计数器**，位于角色上方同一位置，`mix-blend-mode: normal`，透明度 100%。
- 触发：随机间隔 2.5–6s，其中 15% 概率连眨两次（间隔 220ms）。
- 在 `drag` / `surprise` / `interact` 播放期间降低概率 50%（避免抢戏）。
- 眨眼不得改变 L1 的 `frame` 指针——这是最容易写错的地方。

---

## 7. 情绪引擎

情绪不是独立动画，是"当前心情"这个标量状态，用来影响**动作选择权重**和**气泡分类**。

```ts
type BunnyEmotion = "calm" | "happy" | "excited" | "surprised" | "shy"
                  | "sad" | "sleepy" | "thinking" | "playful";

interface EmotionState {
  current: BunnyEmotion;
  energy: number;      // 0-100，长时间不互动缓慢下降，互动回升
  since: number;       // 进入该情绪的时长，用于衰减
}
```

规则：
- `energy < 20` 且 3 分钟无互动 → 自主进入 `sleepy`（不再随机卖萌）。
- 连续 3 次正向事件（收藏/完成/被摸）→ `excited`，持续 20s 后衰减回 `happy` → `calm`。
- 一次失败事件 → `sad`，持续 8s 后回 `calm`，**不叠加**（连续失败也只 sad 一次，避免连续负反馈轰炸用户）。
- 情绪只影响**权重与文案**，不改变用户的显式操作结果（用户点"讲句话"，`sad` 状态下也要说话，只是语气偏低）。

---

## 8. 事件 → 动作 + 气泡 映射

必须接真实业务事件，禁止用定时器伪造。

| 事件来源 | 触发时机 | 动作 | 气泡类别 | 优先级 |
|---|---|---|---|---|
| 用户点击角色 | onClick | wave → happy | reaction | 60 |
| 用户双击 | onDoubleClick | special | reaction | 65 |
| 用户拖拽开始 | pointerdown+move | drag | reaction | 95 |
| 用户拖拽结束 | pointerup | happy | reaction | 70 |
| 用户悬停 | hover 800ms | shy（30% 概率） | daily | 68 |
| 用户收藏知识 | 收藏成功回调 | happy | knowledge | 70 |
| 新增知识条目 | 创建成功回调 | happy | knowledge | 70 |
| AI 请求开始 | 请求发出 | thinking | ai | 50 |
| AI 检索命中 | 返回结果含引用 | happy | ai | 70 |
| AI 回答完成 | 流式结束 | happy（跳一下） | ai | 70 |
| 索引失败 | catch 分支 | sad | error | 45 |
| 请求超时/断网 | timeout 分支 | surprise → sad | error | 85 |
| 数据备份完成 | 备份回调 | special | system | 65 |
| 用户点"睡一会儿" | 菜单 | sleep | reaction | 30 |
| 用户长时间无操作 | 5 分钟无事件 | float + 偶尔眨眼 | daily（低频） | 10 |

**只有 `error` 类气泡允许出现在失败时；反之失败时必须有 `error` 气泡。** 不允许"随机出现错误提示"。

---

## 9. 冷却与频率（防止变成骚扰）

| 项目 | 值 |
|---|---|
| 自主动作间隔 | 15–40s 随机（页面可见时） |
| 自主气泡间隔 | 60–180s 随机 |
| 页面隐藏时 | 全部 ×3 降频，或直接暂停 L1 与自主行为 |
| 同一气泡文案 | 10 分钟内不重复 |
| 同类别气泡 | 60 秒内最多 1 条 |
| 用户主动触发 | 不受冷却限制（但要 300ms 防抖，防连点） |
| 高优先级气泡 | 可直接替换当前气泡；低优先级入队，队列上限 2 条，超出丢弃最旧 |

---

## 10. 目录结构（按现有仓库适配，不要机械搬迁）

```text
src/features/bunny/
├── components/
│   ├── BunnyStage.tsx        // 定位容器 + 拖拽
│   ├── BunnySprite.tsx       // 主体动作层（L1）
│   ├── BunnyFace.tsx         // 眨眼叠加层（L2）
│   ├── BunnyBubble.tsx       // 气泡（L3）
│   └── BunnyMenu.tsx         // 菜单（L4）
├── engine/
│   ├── animation-machine.ts
│   ├── emotion-engine.ts
│   ├── behavior-scheduler.ts
│   └── reaction-manager.ts
├── data/
│   ├── animation-config.ts   // 由 manifest.json 生成，勿手写
│   ├── emotion-config.ts
│   └── bubble-messages.ts
├── hooks/
│   ├── useBunnyAnimation.ts
│   ├── useBunnyEmotion.ts
│   └── useBunnyReactions.ts
├── types/bunny.ts
└── styles/bunny.css
```

若现有项目已有 `src/components/bunny.tsx` 且被多处引用：**保留该文件作为转发壳**（`export { Bunny } from "@/features/bunny/components/BunnyStage"`），避免一次性改爆所有 import。

---

## 11. 设置项（都要有默认值，且持久化）

| 项 | 默认 | 说明 |
|---|---|---|
| 显示气泡 | 开 | 关掉后只剩动作 |
| 随机气泡 | 开 | 关掉只保留事件触发 |
| 自主动作 | 开 | 关掉后只响应操作 |
| 互动频率 | 中 | 低 / 中 / 高 → 影响 §9 的间隔倍率 ×1.6 / ×1 / ×0.6 |
| 动画强度 | 标准 | 柔和（所有 duration ×1.25）/ 标准 / 活泼（×0.85） |
| 安静模式 | 关 | 等于同时关气泡 + 关自主动作 + 关音效 |
| 减少动态效果 | 跟随系统 | 强制 `prefers-reduced-motion` 生效：关闭浮动、关闭弹性、气泡仅淡入淡出 |

---

## 12. 性能与无障碍硬约束

1. 待机 10 秒内 React 重渲染 ≤ 3 次/秒（帧推进走 style，不走 state）。
2. 65 张图集用 `<link rel="preload">` 或首屏后 idle 预取；`float` 与 `blink` 必须首帧可用。
3. 每个 `<img>`/`div` 精灵图设 `draggable="false"`，防止拖拽时出现原生幽灵图。
4. 气泡容器：`role="status"` + `aria-live="polite"`；但**随机气泡不播报**（用 `aria-live="off"` 的普通节点），只有用户主动触发和错误才播报。
5. 键盘：`Tab` 可聚焦角色，`Enter` 触发点击态，`Esc` 关菜单。
6. `prefers-reduced-motion` 下：不播放 float 位移、气泡无位移只淡入、动作时长 ×1.25。

---

## 13. 实施顺序（建议分三批，别一把梭）

**P0（半天）**：单一 rAF 调度器 + 状态机 + 优先级 + 冷却 + 切片参数修正。目标：不再闪、不再冲突。
**P1（1–2 天）**：气泡组件 + 文案库 + 事件映射 + 菜单 + 设置持久化。
**P2（半天）**：无障碍、reduced-motion、压力测试、CHANGELOG 与版本号。

先做 P0 验收"动作是否自然"，再做 P1。反过来做会出现"气泡很有趣但角色还在抽搐"的返工。

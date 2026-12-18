# BUNNY-BUBBLES-3.2.1 · 文字泡文案库与行为调度

> 依据：`docs/external-bunny/BUNNY-BUBBLE-LIBRARY.md`（11 类 112 条 + 抽取规则）与 `BUNNY-2.0-DESIGN.md` §8/§9/§12。
> 范围：**只做文案库 + 气泡调度 + 已实现交互的接线**；动画状态机（rAF 单循环）与情绪引擎仍沿用现有实现，未在本轮重写。

## 1. 新增文件

| 文件 | 内容 |
| --- | --- |
| `src/components/bunny-copy.ts` | 112 条文案（A–K 全量转写，含 id / type / text / emotion / weight），`pickBubble` 加权抽取（情绪匹配 ×1.8、10 分钟去重、同类兜底）、`bubbleHoldMs` 停留公式、`greetingTypeForHour` 时段问候 |
| `src/components/bunny-scheduler.ts` | `BubbleScheduler`：同文案 10 分钟去重、同类别 60 秒上限、优先级替换（85/70/68/65/60/45/10）、低优先级入队（上限 2，溢出丢最旧）、隐藏时 ×3 降频、`dispose` 清理定时器 |
| `scripts/verify-bunny-bubbles.mjs` | 6 项真实浏览器断言 |

## 2. 接线（全部来自真实交互）

| 触发 | 气泡类别 | 优先级 | 播报 |
| --- | --- | --- | --- |
| 进入会话 900ms | 按时段：深夜 sleepy / 早 daily / 傍晚 comfort | 60 | 否（`aria-live=off`） |
| 点击角色 | daily | 60（跳过类别冷却） | 是（`role=status` + `aria-live=polite`） |
| 双击 | cheer | 65 | 是 |
| 悬浮 800ms（30% 概率） | shy（并播 shy 动作） | 68 | 否 |
| 30s 打盹进入 sleep | sleepy | 45 | 否 |
| 打盹被唤醒 | surprise | 85 | 否 |
| 自主气泡 60–180s（隐藏 ×3） | daily / tease | 10 | 否 |
| `kg:bunny-event`（knowledge-created / favorited / ai-start / ai-done / error） | 对应类别 | 70 / 50 / 70 / 85 | 是（error 必须带 reason） |

`error` 类没有随机入口，只在事件带 `reason` 时出现；组件内不存在任何伪造失败的分支。

## 3. 实测（`verify-bunny-bubbles.mjs`，6/6）

- 问候气泡：记录到的首条为 `{"text":"我们一步一步完成！","mode":"quiet","live":"off"}` → 通过
- 点击：`{"mode":"announce","live":"polite"}`，文案来自库
- 连续两次点击文案不同（10 分钟去重生效）
- 暂停后点击不产生气泡
- `prefers-reduced-motion: reduce` 下无自主问候
- 回归：`verify-bunny-frames` **46/46** 不变（14 动作 + 75 张图集 + 触发链路）

期间修掉一个真实缺陷：问候 effect 的清理函数会在 `speak` 标识变化时执行，把已排好的 900ms 定时器清掉，导致问候永远不出现；改为 `greetRef` + 独立定时器 ref，只在卸载时清理。

## 4. 未完成（如实）

1. **业务侧埋点未接**：`emitBunnyEvent()` 已导出，但知识新增/收藏、AI 开始/结束、失败分支尚未调用它；因此 knowledge / ai / error 三类目前不会产生真实气泡，只有库与监听器就绪。
2. **情绪引擎（§7 energy/emotion 衰减）未实现**：本轮不做「情绪影响动作权重」，也没有 energy 计数，避免把「计数」包装成「理解情绪」。
3. **动画状态机仍是 React state 驱动**（未改 rAF + `backgroundPosition`），设计文档 §3 的性能目标（待机重渲染 ≤3 次/秒）未重新测量。
4. **设置项（§11）未新增**：气泡开关、互动频率、安静模式、动画强度还没有 UI 与持久化键。
5. 文案库里 `Bunny 为你鼓掌！` 等以角色名开头的句子保留原文，未按「称呼统一」改写（文档红线针对「你/您」混用）。
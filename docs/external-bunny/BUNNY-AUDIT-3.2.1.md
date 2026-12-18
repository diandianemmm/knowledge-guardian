# BUNNY-AUDIT-3.2.1 — 动作过快与交互冲突审计

> 状态：**未执行（等待源码）**。本文件是可执行的审计规程 + 判定标准，不是审计结论。
> 待 Knowledge Guardian 仓库接入后，按 §2 的 12 项逐条验证，把"待验证"改成"确认/排除"，并补上文件与行号。

---

## 1. 为什么这份审计必须是"规程"而不是"结论"

Bunny 动作过快的成因有 6 类互斥可能，靠看效果猜必然猜错：

| # | 可能成因 | 典型现象 | 错误的猜测 |
|---|---|---|---|
| 1 | 精灵图帧数 × 播放间隔计算错误 | 帧多的动作（dance 16 帧）明显比帧少的（blink 3 帧）快 | 以为是"全局动画太快" |
| 2 | 多个 `setInterval` 同时推进帧指针 | 速度随机变化、偶发跳帧 | 以为 CSS 写错 |
| 3 | CSS `animation` 与 JS 逐帧同时驱动同一元素 | 画面抖动、边缘撕裂 | 以为图片有问题 |
| 4 | 状态被重复触发（每次 re-render 重启动画） | 鼠标移动/父组件更新时动作重置 | 以为"鼠标事件冲突" |
| 5 | React `key` 或 `background-position` 抖动 | 角色左右跳动 | 以为锚点没对齐 |
| 6 | 定时器未清理，组件卸载后仍跑 | 页面切换回来后动作加速 | 以为"浏览器卡了" |

判定顺序必须是：**先量测（帧间隔实测）→ 再看代码 → 再改**。别先调 `animation-duration`。

---

## 2. 十二项必查清单

对每一项记录：`结论（确认/排除/存疑）`、`证据（文件:行号 / 实测数值）`。

### 2.1 帧推进机制
- 找：`setInterval`、`setTimeout` 递归、`requestAnimationFrame`、`background-position` 步进、`animation-timing-function: steps(n)`。
- 判定：全项目应当**只有一处**推进帧指针。
- 反例：`useEffect` 里起 interval，但依赖数组含每次渲染都变的变量 → 每次渲染都新建定时器。

### 2.2 播放周期与帧数的关系
- 量测：录制 5 秒，用 `performance.now()` 打点记录每帧切换时刻，算实际 `帧数 ÷ 总时长`。
- 判定：与 `docs/BUNNY-ANIMATION-ASSET-REPORT.md` §3 的目标 fps 偏差 > 15% 即视为异常。
- 常见错法：`duration` 写死 1s，但不同动作帧数 3~16 → 16 帧的动作 62ms/帧，肉眼就是闪。

### 2.3 状态重置
- 找：`useEffect(() => {...}, [动作, 帧])` 里的 `setFrame(0)`。
- 判定：任何在"非动作切换"时把 `frame` 归零的代码都是 bug。

### 2.4 CSS 与 JS 双重驱动
- 找：同一元素同时有 `animation:` 和 JS 改 `background-position` / `style.transform`。
- 判定：二选一。推荐 JS 单驱动（因为要做状态机和优先级）。

### 2.5 定时器泄漏
- 做法：挂载→卸载→再挂载 3 次，在控制台数活跃 interval（可在 `setInterval` 处包一层计数）。
- 判定：卸载后计数必须归零。

### 2.6 事件冲突
- 找：`onMouseEnter` / `onClick` / `onDoubleClick` / drag 的 `onPointerDown` 是否各自触发动作。
- 判定：拖拽期间不得触发 hover 动作（用一个 `isDragging` 闸门）。

### 2.7 动作未结束被覆盖
- 判定：`play(action)` 是否有"当前动作剩余时间"判断；是否有优先级比较。

### 2.8 循环动画反复重启
- 判定：`float` / `sleep` / `dance` 这类 loop 动作，在循环边界是否被 re-render 重置回第 0 帧。

### 2.9 资源帧数与代码常量是否一致
- 对照 `pets/manifest.json` 的 `frames` 字段与代码里的帧数常量。
- 判定：错误会导致**越界取到空白帧**（表现为"闪一下白"）或**少播尾巴**。

### 2.10 精灵图切片参数
- 校验：`background-size: 1944px 928px`（4 列 2 行）、`background-position: -(col*488)px -(row*468)px`、帧画布 480×460、间隙 8px。
- 判定：写成 480/460 的整数倍（没算 8px 间隙）会导致每列逐步累积 8px 漂移 → 表现为"角色左右跳"。

### 2.11 页面生命周期
- 找：`visibilitychange`、`window.blur`。
- 判定：页面不可见时应暂停或降频，否则后台跑满定时器，回到前台瞬间"补帧"看起来像加速。

### 2.12 组件重渲染频率
- 用 React DevTools Profiler 录 10 秒待机。
- 判定：待机状态渲染次数应 ≤ 3 次/秒（帧切换本身不该走 React state，建议用 ref + 直接改 style）。

---

## 3. 修复方向（确认根因后按此顺序）

1. **单一帧调度器**：一个 `requestAnimationFrame` 循环，内部按"当前动作的 frameInterval"累加时间，不新增定时器。
2. **状态机接管**：所有动作切换走 `AnimationMachine.transition(to)`，禁止组件直接改帧。
3. **帧数据外部化**：帧数/时长/是否循环全部来自 `animation-config.ts`（由 manifest 生成），不写在组件里。
4. **拖拽闸门**：`isDragging` 为真时，屏蔽自主行为与 hover 动作。
5. **清理**：`useEffect` 返回函数里停 rAF、清冷却计时。

## 4. 审计产出格式

每条结论写成：

```
[确认] 根因 2：多定时器并存
文件：src/components/Bunny.tsx:118-136
证据：play() 内 setInterval，且 useEffect 依赖 [frame]，实测待机 10s 内新增 47 个 interval
影响：dance(16帧) 实际 42fps，blink(3帧) 实际 8fps，快慢不一致
修复：改为单一 rAF 调度器（见 DESIGN §3）
```

**禁止**在没有实测数据的情况下写"应该是……导致"。

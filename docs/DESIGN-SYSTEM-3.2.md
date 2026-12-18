# DESIGN-SYSTEM-3.2 · 设计系统（3.1 基线 + 3.2 增量）

> 3.1 奠定 token/组件/动效基线（`docs/DESIGN-SYSTEM-3.1.md`）；本文件只记录 3.2 的增量与终态约束，避免两套规范并存。

## 1. Token（唯一真源：`src/app/globals.css`）

| 组 | Token | 深色 | 浅色 |
| --- | --- | --- | --- |
| 背景 | `--bg` | `#080d18` | `#f6f8fb` |
| 层次 | `--surface-1/2/3` | 逐层提亮 | 逐层提亮（白卡） |
| 文本 | `--text` / `--text-2` / `--text-3` | 主/次/辅 | `#0f172a` / 次 / `#5d6b80`（≥4.5:1） |
| 主色 | `--accent` / `--accent-hover` | `#5b5ee0` | 同 |
| 语义 | `--ok` / `--warn` / `--err` | 固定 | 固定 |
| **新增** | `--danger-text` | `#f87171` | `#b91c1c` |
| 阴影 | `--e1/e2/e3` | 三级 | 三级 |
| 圆角 | 20 / 16 / 12 / 9 / 6 | — | — |
| 动效 | `--dur-1..4`、`--ease` | 120–260ms、`cubic-bezier(.2,.8,.2,1)` | 同 |

约束：组件不得写裸色（3.2 期间新增代码 0 裸 hex；全仓在阈值 ≤210 内）；浅色只通过 token 覆盖，不写页面级补丁。

## 2. 组件规范（3.2 涉及）

| 组件 | 规范 |
| --- | --- |
| Button 八态 | default/hover/active/focus-visible/disabled/loading/danger/ghost；danger 用 `--danger-text`，浅色自动加深 |
| Dialog | 20px 圆角 + `--e3`；Drawer 同；均 `aria-label` 取标题 |
| Toast | `aria-live`，错误 6s；成功 3s |
| Notification bell/panel | 铃铛 `notify-badge`（未读徽标）；面板 `notify-panel` 分类 chip 带计数、单条已读、全部已读、空态；宽度与右键菜单同一档 |
| Context panel | ≥1280 显示，展开 268px / 收起 56px，localStorage 记忆 |
| Action menu（Bunny） | 3 列小按钮网格（11 动作 + 待机），`aria-pressed` 标记当前动作，点击即演示并收起 |
| Bunny sprite | 容器按单帧比例裁切，内层 `translateX` + `steps(N)`；动作关键帧独立命名；详见 `docs/BUNNY-FRAME-SPEC.md` |

## 3. 动效与降级

- 语义：进入 `kgEnter` 180ms、淡入 `kgFadeIn`、弹窗 `kgDialogIn` 200ms、抽屉 `kgSlideIn` 220ms、侧栏折叠 220ms。
- `prefers-reduced-motion: reduce`：全局压到 `1e-05s`（Chrome 归一），Bunny 暂停/动作禁触发，帧动画 `animation: none`。
- 一次性动画（Bunny 动作）使用独立关键帧名并在结束时回落，禁止「同名改参数」复用常驻动画。

## 4. 可访问性证据（3.2.0）

- `verify-a11y` **66/66**，最低对比度 **17.97:1**（/dashboard）；登录页同口径。
- `verify-axe` **21/21**：critical=0、serious=0、moderate=11（均为 `region` 结构提示，不影响可用性）、minor=0；浅色 10 页 serious=0（P10.0）。
- 语义：命令面板 `role=dialog aria-modal aria-label=全局搜索`；预览 Drawer 带 `aria-label`；Bunny 容器 `role=img` + 名称含形象与暂停态。

## 5. 字体与排版

- 字体两族以内（系统 UI + 等宽）；标题 28/20，正文 15/14，辅助 12，行高 1.5–1.75；中文标点不替换。
- 阅读器正文 720px、15px/1.75（内联样式，避开 `.md-body` 覆盖）——P5 已固化。
- 表格列宽用 colgroup 固定，数字列 `tabular-nums`，避免加载抖动。

## 6. 3.2 结论

设计系统在 3.2 只做「加法」：新增 `--danger-text`、通知面板与动作菜单两个组件规范、Bunny 帧动画渲染契约；未破坏 3.1 token 与八态语义。所有页面在 70 张矩阵（14 页 × 5 档）下无横向溢出。
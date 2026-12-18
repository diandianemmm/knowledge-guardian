# Knowledge Guardian 3.1 · P1 Design System 落地报告

> 阶段：P1（Token 与基础件）　完成日期：2026-12-17　基线：P0 截图矩阵（`test-results/p0-baseline/`）
> 范围：**只改设计系统与 6 个基础组件**，业务页面结构、接口、数据未改动。

---

## 一、本轮改了什么（可核对文件）

| 文件 | 改动 |
| --- | --- |
| `src/app/globals.css` | 新增 3.1 token（`surface-1/2/3`、`accent-hover`、`violet`、`focus-ring`、`e1/e2/e3`、`dur-1..4`、`ease`）及亮色等价物；`.panel` 改用 `surface-1` + `e1` + 160ms 过渡；`.panel-hover` 改用 `e2`；新增 `kgEnter/kgFadeIn/kgDialogIn/kgSlideIn` 关键帧、`.kg-enter`、`.tnum`、全局 `:focus-visible` 轮廓、`prefers-reduced-motion` 降级 |
| `src/components/ui/button.tsx` | 变体全部走 token；`active:translate-y-[1px]`；聚焦用 `--focus-ring`；主按钮阴影改为 accent 内高光 |
| `src/components/ui/card.tsx` | 新增 `interactive` 属性（启用 `panel-hover`）；标题/描述走 `--text/--text-2` 与新字距 |
| `src/components/ui/toast.tsx` | 统一 `surface-3 + e2` 底；语义色只作用于图标；新增 `aria-live="polite"`；停留 4s（错误 6s）；入场 `kgEnter` |
| `src/components/ui/dialog.tsx` | 20px 圆角、`surface-3` 底、`e3` 阴影、`kgDialogIn 200ms`；遮罩去毛玻璃；打开时聚焦首个控件 |
| `src/components/ui/drawer.tsx` | `surface-1` 底、`e3` 阴影、`kgSlideIn 200ms`；`aria-label` 取标题（原为固定「对话框」） |
| `src/components/ui/feedback.tsx` | Empty/Error/Loading/Badge 全部 token 化；Badge 6 种 tone 统一 6px 圆角与 16px 行高 |

---

## 二、Token 清单（3.1 增量）

### 2.1 颜色 / 层次

| Token | 暗色 | 亮色 | 用途 |
| --- | --- | --- | --- |
| `--surface-1` | `#101620` | `#ffffff` | 面板/卡片底 |
| `--surface-2` | `#141c27` | `#f3f5f8` | 悬浮/次级底 |
| `--surface-3` | `#19222f` | `#edf0f4` | 弹窗/抽屉/Toast |
| `--accent-hover` | `#6a6df0` | `#4346b8` | 主按钮悬停 |
| `--violet` | `#a78bfa` | `#7c3aed` | 标签/图谱类别 |
| `--focus-ring` | `0 0 0 1px border-strong, 0 0 0 4px rgba(91,94,224,.22)` | 同结构、浅色配比 | 聚焦环 |

### 2.2 阴影

| Token | 值（暗色） | 亮色 |
| --- | --- | --- |
| `--e1` | `0 1px 2px rgba(0,0,0,.24), inset 0 1px 0 rgba(255,255,255,.04)` | `0 1px 2px rgba(15,23,42,.06)` |
| `--e2` | `0 8px 24px -12px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.05)` | `0 8px 24px -14px rgba(15,23,42,.22)` |
| `--e3` | `0 24px 64px -24px rgba(0,0,0,.7), inset 0 1px 0 rgba(255,255,255,.06)` | `0 24px 56px -28px rgba(15,23,42,.3)` |

### 2.3 动效

`--dur-1 120ms / --dur-2 160ms / --dur-3 200ms / --dur-4 220ms`，曲线统一 `--ease: cubic-bezier(.2,.8,.2,1)`；
`prefers-reduced-motion: reduce` 下全部动画/过渡降为 0.01ms。

---

## 三、组件八态对照（本轮落地情况）

| 组件 | 默认 | hover | active | focus-visible | disabled | loading | 错误/危险 | 空/骨架 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Button | ✅ token 底 | ✅ 提亮/边框 | ✅ 1px 位移 | ✅ `--focus-ring` | ✅ 45% 透明 | ✅ spinner+禁用 | ✅ danger 红色系 | — |
| Card | ✅ `e1` | ✅ `e2`（interactive） | — | 继承全局 | — | — | — | 骨架由 `.skeleton` 统一 |
| Toast | ✅ `surface-3` | — | — | — | — | — | ✅ error 图标红、6s | — |
| Dialog | ✅ `e3` | ✅ 关闭钮底 | — | ✅ | — | — | — | — |
| Drawer | ✅ `e3` | ✅ 关闭钮底 | — | ✅ | — | — | — | — |
| Badge | ✅ 6 tone | — | — | — | — | — | ✅ danger/warning | — |

> 未覆盖：卡片「拖拽悬停」虚线与「选中左侧 accent 条」留给使用方按需组合（P5 知识库阶段落地）。

---

## 四、视觉证据（同一矩阵重拍）

| 项 | P0（改造前） | P1（改造后） |
| --- | --- | --- |
| 页面 × 宽度 | 14 × 5 | 14 × 5 |
| 截图 | 70 张（`test-results/p0-baseline/shots/`） | **70 张**（`test-results/p1-after/shots/`） |
| 横向溢出 | 0 | **0** |
| 加载失败 | 0 | **0** |

抽样目检（1440 / 390）：

- Dashboard：卡片由「平铺深色块」变为带 1px 边框 + 内高光的分层表面，统计卡与图表卡层次拉开；侧栏选中项有 accent 指示。
- Settings：锚点导航呈胶囊态，表单卡边框变柔和、输入区底色下沉，视觉密度更接近 Linear/Notion 的克制风。
- Login@390：登录卡 20px 圆角 + 主按钮统一 accent，页面留白与字号层级正常，无溢出。

> 本轮**未**改页面布局与配色主题，所有页面变化均来自共享基础件的样式统一，因此风险面小、可逐页回退。

---

## 五、工程校验

- `npx tsc --noEmit`：0 错误
- `npx eslint . --ext .ts,.tsx --quiet`：0 error
- `npm run build`：成功
- 基线矩阵重拍：70/70 成功、溢出 0（见第四节）
- 过程中修掉的真实缺陷：`toast.tsx` 关闭按钮误用未定义 `id`（应为 `item.id`），TS 构建失败，已修复

---

## 六、已知限制（如实）

1. 业务页面仍存在大量裸 hex（`text-[#...]`），本轮只统一了基础件；按计划在 **P8 全局收敛**阶段清理到 ≤20 处且有语义理由。
2. 页面切换过渡（180ms fade+4px）尚未接入全局布局，留到 **P8**。
3. 图表/图谱视觉、Dashboard 信息架构属 **P3/P6**，本轮未动。
4. 浅色主题只验证了 token 等价与登录/设置抽样截图，逐页浅色回归留到 **P8**。
5. 眼睛舒适度：`--text-3` 已为无障碍达标值（#8B9BB0），比 3.0.2 早期版本更亮，属有意为之。

---

## 七、下一步（P2 Shell）

- 侧边栏：248↔72 折叠动画 220ms、分组标题 11px/字距、选中项 2px accent 条与 `accent-soft` 底、折叠 tooltip。
- 顶栏：64px、面包屑、⌘K 胶囊、AI 状态点（真实模型可用性）。
- 命令面板：620px、40px 输入、分组结果、键盘导航高亮。
- 上下文面板：≥1280 显示 268px、收起 56px、1024 以下隐藏并给详情页入口。
- 登录/注册：左右分栏、品牌陈述区、浅色完整适配。
- 退出条件：折叠动画达标、⌘K 全流程通过、390 无溢出、`verify-screen-reader` 23/23、`verify-axe` serious=0，重拍矩阵 0 溢出。
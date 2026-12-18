# Knowledge Guardian 3.1 · 设计系统（DESIGN-SYSTEM-3.1）

本文件是 3.1 Visual MAX 的组件与 token 口径说明。所有页面实现以本文件的 token 为唯一真源；新增界面不得再引入与 token 等值的裸 hex。

## 1 Token（`src/app/globals.css`）

### 1.1 表面与边框

| Token | 深色 | 浅色 | 用途 |
| --- | --- | --- | --- |
| `--bg` | `#080b12` | `#f6f8fb` | 页面底色 |
| `--sidebar` | `#0c111b` | `#ffffff` | 侧栏/顶栏 |
| `--main` | `#0a0f19` | `#f8fafc` | 主区底色 |
| `--card` | `#111927` | `#ffffff` | 卡片 |
| `--card-hover` | `#172235` | `#f1f5f9` | 卡片悬停 |
| `--raised` | `#0e1521` | `#ffffff` | 浮层 |
| `--surface-1/2/3` | `#101620` / `#141c27` / `#19222f` | `#ffffff` / `#f3f5f8` / `#edf0f4` | 面板、次级面、浮层面 |
| `--border` | `rgba(148,163,184,.12)` | `rgba(15,23,42,.1)` | 常规描边 |
| `--border-strong` | `rgba(148,163,184,.2)` | `rgba(15,23,42,.18)` | 强调描边、焦点 |

### 1.2 文字与强调色

| Token | 深色 | 浅色 | 用途 |
| --- | --- | --- | --- |
| `--text` | `#f1f5f9` | `#0f172a` | 标题/正文主色 |
| `--text-2` | `#94a3b8` | `#475569` | 次级文字 |
| `--text-3` | `#8b9bb0` | `#64748b` | 辅助/占位 |
| `--accent` | `#5b5ee0` | `#4f46e5` | 主操作 |
| `--accent-hover` | `#6a6df0` | `#4346b8` | 主操作悬停 |
| `--accent-soft` | `rgba(99,102,241,.12)` | `rgba(79,70,229,.1)` | 选中底 |
| `--violet` | `#a78bfa` | `#7c3aed` | 科技紫标签 |
| `--ok` / `--warn` / `--err` | `#22c55e` / `#f59e0b` / `#ef4444` | `#15803d` / `#b45309` / `#dc2626` | 语义色 |

### 1.3 圆角 / 阴影 / 动效

| Token | 值 | 用途 |
| --- | --- | --- |
| `--radius-panel` | 16px | 面板 |
| `--radius-card` | 12px | 卡片 |
| `--radius-field` / `--radius-btn` | 9px | 表单/按钮 |
| `--radius-tag` | 6px | 标签/Badge |
| Dialog | 20px | 弹窗 |
| `--e1 / --e2 / --e3` | 1px 内描边 / 8–24px 浮起 / 24–64px 大浮层 | 层级阴影 |
| `--focus-ring` | 1px border-strong + 4px accent 22% | 键盘焦点 |
| `--dur-1..4` | 120 / 160 / 200 / 220ms | 动效时长 |
| `--ease` | `cubic-bezier(.2,.8,.2,1)` | 标准缓动 |

## 2 排版

- 字族：`Inter` + 中文系统字体（`Microsoft YaHei` / `PingFang SC`），最多两族；等宽 `JetBrains Mono` → `Consolas` 回退。
- 字阶：页面标题 21px / 区块标题 14–15px / 正文 13px / 辅助 12.5px / 标签 11.5px / 角标 10.5px。
- 阅读器正文：15px、行高 1.75、行宽 720px（内联覆盖全局 `.md-body`）。
- 数字（统计、延迟、审计时间）用 `tabular-nums`，审计时间列用等宽字体。

## 3 间距与布局

- 4px 基准；面板内边距 16px（`p-4`），区块间距 12–16px；页面主容器最大 1520px，断点 `sm=640 / md=768 / lg=1024 / xl=1280`。
- 页面切换过渡：`main` 以 `key={pathname}` 重新挂载，`fadeUp 180ms`（位移 6px）。
- 侧栏折叠：`transition-[width] 220ms`；内容区 `padding` 同步 220ms。

## 4 组件规范（八态）

| 组件 | 规范 |
| --- | --- |
| Button | `primary / secondary / ghost / danger`；`hover` 120ms、`focus-visible` 用 `--focus-ring`、`loading` 显示 spinner 且禁用、`disabled` 降透明并保留说明 |
| Card / Panel | `--card` 底 + `--border` 1px + `--radius-card/panel`；悬停仅提升描边与底色，不做位移 |
| Dialog | 20px 圆角、标题 15px/600、正文 13px、底部按钮右对齐；打开聚焦首个可操作项、Esc 关闭、遮罩点击关闭（未保存表单二次确认） |
| Drawer | 右侧 420px、移动端全宽；关闭后焦点回到触发器 |
| Toast | `role="status"`、`aria-live="polite"`、200ms 入场；成功/失败/信息三态用语义色图标 |
| Table | `table-fixed` + `colgroup` 固定列宽；表头 11px 大写；行内操作右对齐；移动端降级为卡片/简化列 |
| Badge | 6px 圆角、10.5px；`neutral / ice / aurora / violet / warning / danger` 六态 |
| Empty / Error / Loading | 统一 `EmptyState` / `ErrorState` / `LoadingState`；应用级 `(app)/loading.tsx` 提供四段骨架（标题/指标卡/列表/图表），`(app)/error.tsx` 提供 `role="alert"` + 重试 + 返回 |
| Skeleton | `.skeleton` 底色 + 脉冲；`aria-busy` 标注加载区域 |

## 5 动效表

| 场景 | 时长 | 缓动 | 备注 |
| --- | --- | --- | --- |
| 页面进入 | 180ms | ease-out | `fadeUp`（opacity 0→1、translateY 6→0） |
| 侧栏折叠 | 220ms | `--ease` | width + 内容 padding |
| Dialog 打开/关闭 | 200 / 160ms | `--ease` | 遮罩淡入 |
| Drawer | 200 / 160ms | `--ease` | 右侧滑入 |
| Toast | 200ms | `--ease` | 单次入场，不循环 |
| 列表/行 hover | 120–160ms | linear/ease | 仅颜色与描边 |
| 最短路流光 | 1 次 | linear | `strokeDasharray 6 4` |
| reduced-motion | 近 0（实测 1e-05s） | — | 全局 `prefers-reduced-motion: reduce` 压制动画与过渡 |

## 6 无障碍与主题

- 对比度：深色正文对卡片 ≥17:1；浅色标题 17.85、次级文字 7.58（`verify-theme` 逐页断言 ≥7 / ≥4.5）。
- 焦点：所有可交互元素 `focus-visible` 显示 `--focus-ring`；键盘可达性由 `verify-screen-reader`（23/23）与 `verify-a11y`（66/66）覆盖。
- 主题：`<html data-theme="light">` 切换；token 在主题块内重定义，组件不再依赖 `[class*="text-[#…]"]` 补丁（P8 起仅保留语义色例外）。
- 图标：统一 `src/components/icons.tsx`（线性图标、尺寸 12–20），禁止 emoji 当图标。

## 7 使用约定

1. 新颜色先判断能否用现有 token；确需新增时先在 `globals.css` 定义变量并同步浅色值。
2. 禁止新增与 token 等值的裸 hex（P8 已把 `#F1F5F9`、`#E2E8F0`、`rgba(148,163,184,.12/.2)` 收敛为变量，裸 hex 254 → 204）。
3. 每个异步操作必须有加载、成功、失败三态；失败展示真实原因，不用占位文案冒充结果。
4. 表格类界面统一 `table-fixed` + 固定列宽，移动端降级列而不是横向滚动。
5. 动效时长只用 `--dur-*`；新增动画必须在 reduced-motion 下可被压制。
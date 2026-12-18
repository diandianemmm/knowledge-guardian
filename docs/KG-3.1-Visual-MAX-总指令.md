# Knowledge Guardian 3.1 · Visual MAX 升级总指令

> 版本：v1.0（2026-12-17）　基线：Knowledge Guardian **3.0.2**（`knowledge-guardian-3.0.2.zip`）
> 用途：把 3.0.2 源码与「Visual Design MAX」规范合成一份可直接交给执行方（人或 AI）的总指令。
> 本文所有「现状」均为 3.0.2 源码可核对事实；「目标」为 3.1 验收口径。二者不一致处已显式标注。

---

## 0. 事实校正（执行前必读）

原始需求中写有「完整分析现有 **Vue** 技术架构」。经核对 3.0.2 源码，**项目不是 Vue**，实际技术栈为：

| 项目 | 事实（3.0.2） |
| --- | --- |
| 框架 | **Next.js 15.5.29（App Router）+ React 19.2** |
| 语言 | TypeScript 5.9（`tsc --noEmit` 0 错误） |
| 样式 | Tailwind CSS 3.4 + `globals.css` 设计变量（无 CSS-in-JS） |
| 数据 | Prisma 6.19 + SQLite（`prisma/dev.db`），迁移 11 个 |
| 组件 | 27 个（`src/components/**`），页面 14 个（`src/app/**/page.tsx`） |
| 版本号 | `package.json` 与 `nav-config.APP_VERSION` 双写 = 3.0.2 |

因此「Vue 分析」一律替换为「Next App Router（RSC + 客户端组件）分析」，其余要求不变。

---

## 1. 现状基线（可核对）

### 1.1 页面清单（14）

`/dashboard`、`/knowledge`、`/knowledge/[id]`、`/ai`、`/ai/models`、`/graph`、`/memories`、`/links`、`/taxonomy`、`/audit`、`/settings`、`/login`、`/register`、`/`（重定向入口）

### 1.2 组件清单（27）

- 外壳：`shell/app-shell`、`shell/command-palette`、`shell/context-panel`、`shell/mobile-tabbar`、`shell/theme-bridge`
- 业务：`ai/ai-workspace`、`ai/model-manager`、`knowledge/knowledge-workspace`、`knowledge/knowledge-editor`、`knowledge/relation-manager`、`graph/graph-canvas`、`memories/memory-workspace`、`links/links-workspace`、`taxonomy/taxonomy-workspace`、`settings/settings-workspace`、`settings/backup-panel`、`auth/auth-form`
- 基础件：`ui/button`、`ui/card`、`ui/dialog`、`ui/drawer`、`ui/feedback`、`ui/input-context-menu`、`ui/toast`、`brand`、`bunny`（桌宠）、`icons`

### 1.3 现有设计变量（`globals.css` `:root`）

```css
--bg:#080b12; --sidebar:#0c111b; --main:#0a0f19; --card:#111927; --card-hover:#172235; --raised:#0e1521;
--border:rgba(148,163,184,.12); --border-strong:rgba(148,163,184,.2);
--accent:#5b5ee0; --accent-2:#8b5cf6; --accent-soft:rgba(99,102,241,.12);
--ok:#22c55e; --warn:#f59e0b; --err:#ef4444;
--text:#f1f5f9; --text-2:#94a3b8; --text-3:#8b9bb0;
--radius-panel:16px; --radius-card:12px; --radius-field:9px; --radius-btn:9px; --radius-tag:6px;
```

> 注：`--text-3` 与 `--accent` 已在 3.0.2 无障碍修复中调整（对比度达标）；3.1 不得回退到不达标的旧值。

### 1.4 测试与验收基线（不得回退）

| 脚本 | 基线 |
| --- | --- |
| `smoke-test.mjs` | 59/59 |
| `verify-axe.mjs` | 21/21（critical=0 serious=0，moderate=12） |
| `verify-screen-reader.mjs` | 23/23 |
| `verify-zoom-200.mjs` | 13/13 |
| `verify-ui-p7.mjs` | 13/13 |
| `verify-graph.mjs` | 33/33 |
| `verify-search.mjs` | 24/0（SKIP 2） |
| `verify-mobile-tabbar.mjs` | 18/18 |
| `verify-backups / backup-ui / memory-lifecycle / embedding-version / index-queue / pptx` | 21/0、6/0、18/0、11/0、10/0、7/0 |
| lint | `npm run lint` 0 error（warning 可存在但不得新增阻塞） |

### 1.5 运行与硬约束

- 启动：`npm run build` → `npm run start -- -p 3100`；构建前必须先结束占用 3100 的进程（`prisma generate` 会 EPERM）。
- 迁移：**只允许 `npm run db:migrate`（migrate deploy）**；`prisma migrate dev` 会因 FTS5 影子表判 drift。
- 数据库变更仅限 additive（加表/加列），变更前先备份 `prisma/dev.db`。
- 现有 API 路由、字段、业务行为不得删除或改名；UI 重构不得改变接口契约。
- 禁止假 UI、假数据、假 AI 状态；未实现的功能必须显式标注，不得伪装。

---

## 2. 设计定位与原则

**定位**：Premium AI Knowledge Workspace —— 高端、克制、专业、沉浸。

**风格公式**：Modern SaaS 骨架 + Editorial 排版气质 + Linear/Raycast 的交互精度 + Notion 的信息秩序 + Apple 的留白与层次。只借鉴理念，不复制任何产品界面。

**五条不可违背的视觉原则**

1. **秩序优先于装饰**：任何渐变/阴影/动效都必须服务于层级与反馈，宁缺毋滥。
2. **一屏一个视觉焦点**：每页有明确主任务，主次通过字号、留白、对比度区分，而非堆卡片。
3. **密度可控**：数据区紧凑（12–13px 辅助字号），阅读区宽松（正文 15px / 行高 1.75）。
4. **状态完整**：normal / hover / active / focus-visible / disabled / loading / empty / error 八态齐全。
5. **可放大检查**：任意组件在 2 倍放大下不得出现 1px 错位、边框重叠、文字截断。

---

## 3. Design System 3.1（Token 为唯一真源）

所有颜色/字号/间距/圆角/阴影/动效必须走 Token；**禁止在组件中新增裸 hex**（现有裸 hex 在迁移中逐步替换，验收以 `grep` 计数为证）。

### 3.1 色板

| Token | 暗色 | 亮色 | 用途 |
| --- | --- | --- | --- |
| `--bg` | `#070A10` | `#F7F8FA` | 应用底色 |
| `--sidebar` | `#0B0F17` | `#FFFFFF` | 侧栏 |
| `--main` | `#090D14` | `#FBFCFD` | 主区 |
| `--surface-1` | `#101620` | `#FFFFFF` | 卡片/面板 |
| `--surface-2` | `#141C27` | `#F3F5F8` | 悬浮层/输入底 |
| `--surface-3` | `#19222F` | `#EDF0F4` | 弹窗/抽屉 |
| `--border` | `rgba(255,255,255,.07)` | `rgba(15,23,42,.08)` | 常规分割 |
| `--border-strong` | `rgba(255,255,255,.14)` | `rgba(15,23,42,.16)` | 强调边框/聚焦 |
| `--accent` | `#5B5EE0` | `#4F52CC` | 主操作（白字对比 ≥4.5） |
| `--accent-hover` | `#6A6DF0` | `#4346B8` | 悬停 |
| `--accent-soft` | `rgba(91,94,224,.14)` | `rgba(79,82,204,.10)` | 选中底/标签底 |
| `--violet` | `#A78BFA` | `#7C3AED` | 标签/图谱类别 |
| `--ok` / `--warn` / `--err` | `#22C55E` / `#F59E0B` / `#EF4444` | `#15803D` / `#B45309` / `#B91C1C` | 语义色（文字须用深色变体保证对比） |
| `--text` | `#F1F5F9` | `#0F172A` | 主文字 |
| `--text-2` | `#94A3B8` | `#475569` | 次要文字 |
| `--text-3` | `#8B9BB0` | `#64748B` | 辅助/元信息（对比 ≥4.5） |

数据可视化序列色：`#5B5EE0`、`#22D3EE`、`#A78BFA`、`#22C55E`、`#F59E0B`、`#F472B6`（暗色）；亮色使用各自加深 12% 版本。**禁止彩虹渐变**。

### 3.2 字体与排版

- 中文栈：`"Inter", -apple-system, "SF Pro Text", "PingFang SC", "Microsoft YaHei", sans-serif`
- 数字/代码：`"JetBrains Mono", "SFMono-Regular", Consolas, monospace`（表格数字启用 `font-variant-numeric: tabular-nums`）
- 字号阶梯（px / 行高）：显示 32/40、标题 26/34、页面标题 20/28、区块标题 15/22、正文 14/22、紧凑 13/20、辅助 12/18、微标 11/16
- 字重：400 正文、500 控件、600 标题、650 数据强调（中文避免 700 以上，防止糊字）
- 字距：标题 `-0.01em`，正文 0，微标 `0.02em`；中英混排不得手动插空格（由字体回退处理）

### 3.3 间距 / 圆角 / 阴影

- 间距：4pt 网格 `4/8/12/16/20/24/32/40/56`；页面横向安全边距：桌面 32、平板 24、手机 16
- 圆角：标签 6、控件 8、卡片 12、面板 16、弹窗 20、头像全圆
- 阴影（暗色以「内高光 + 低透明外阴影」模拟层次）：
  - `--e1`: `0 1px 2px rgba(0,0,0,.24), inset 0 1px 0 rgba(255,255,255,.04)`
  - `--e2`: `0 8px 24px -12px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.05)`
  - `--e3`: `0 24px 64px -24px rgba(0,0,0,.7), inset 0 1px 0 rgba(255,255,255,.06)`
- 边框：常规 1px `--border`；聚焦环 `0 0 0 2px var(--accent-soft), 0 0 0 1px var(--border-strong)`

### 3.4 图标

- 统一来自 `src/components/icons.tsx`：24 网格、**1.5px 描边**、圆端点/圆角连接；尺寸 16/18/20（禁止 14 以下、24 以上）
- 禁止 Emoji 充当图标；业务图标缺失时新增同规格线性图标，不复用第三方风格混搭
- 图标与文字间距：8px；纯图标按钮必须有 `aria-label` 与 32×32 以上点击热区

### 3.5 动效

| 场景 | 时长 / 曲线 |
| --- | --- |
| 悬停/按压反馈 | 120ms `cubic-bezier(.2,.8,.2,1)` |
| 弹窗/抽屉进出 | 200ms 进（fade+scale .98→1 / 位移 8px），160ms 出 |
| 侧栏折叠 | 220ms 宽度与透明度同步 |
| 页面切换 | 180ms fade + 4px 上移 |
| 骨架屏 | 1.4s 循环，低对比 8%→14% |
| 流式输出 | 逐 token 追加，光标 1s 呼吸；不做整段打字机回放 |

- 一律支持 `prefers-reduced-motion: reduce`（位移/缩放降为 0，仅保留透明度）
- 动画只使用 `transform`/`opacity`；列表超过 50 项禁止逐项入场动画

### 3.6 组件状态规范（八态）

按钮：默认 / hover（提亮 6%）/ active（压暗 4% + 1px 位移）/ focus-visible（聚焦环）/ disabled（40% 透明 + 禁指针）/ loading（内联 spinner + 文案保留）/ 危险（红色描边，hover 填充）/ 图标按钮（方形热区 32）。

输入：默认 / hover（边框提亮）/ focus（聚焦环 + 底色 `--surface-2`）/ 错误（红边 + 12px 错误文案）/ 禁用 / 只读 / 前后缀图标对齐 / 字符计数。

卡片：默认 / hover（`--e2` + 边框提亮 + 标题色不变）/ 选中（左侧 2px accent 条）/ 拖拽悬停（虚线边框）/ 骨架。

---

## 4. 全局框架（Shell）

| 区域 | 3.1 目标 |
| --- | --- |
| 侧边栏 | 248px ↔ 72px；分组标题 11px 大写字距；选中项左侧 2px accent + 底 `--accent-soft`；折叠后图标 tooltip；分组间 20px 间隔；底部用户区固定 |
| 顶栏 | 64px；左：面包屑（页面/详情）；中：搜索触发（⌘K，显示快捷键胶囊）；右：AI 状态点（真实模型可用性，不可伪造）、通知、头像菜单 |
| 命令面板 | 620px 宽；输入 40px；分组「最近/知识/链接/记忆/标签/分类」；↑↓ 选择、Enter 打开、Esc 关闭；结果高亮 `<mark>` 用 accent-soft 底 |
| 上下文面板 | ≥1280px 显示 268px，可收起 56px；内容：本页统计/AI 建议/相关记忆；1024 以下隐藏并在详情页提供入口 |
| 移动底栏 | <768px；5 入口 + 更多；56px + safe-area；当前项顶部 2px 指示条 |
| 登录/注册 | 左右分栏：左品牌陈述（h1 34px、3 条价值点、单色线稿插画），右表单卡 420px；浅色主题完整适配；错误内联不弹窗 |
| 全局反馈 | Toast 右下 12px 堆叠、4s 自动消失（错误 6s）、可手动关闭；页面级错误用 inline banner，不用 toast 代替 |

---

## 5. 分模块重构规范（逐页验收）

### 5.1 Dashboard

- 结构：① 页面标题 + 时间范围（7/30/90 天）② 4 张指标卡（知识/链接/记忆/向量，含环比与 sparkline）③ 知识增长面积图（单色渐变 ≤12% 透明度，栅格虚线）④ AI 工作状态（模型名、可用性、最近调用、索引 stale 提示）⑤ 最近访问 ⑥ 智能推荐（真实检索结果，带来源）。
- 禁止：无数据时编造趋势；图表必须来自真实统计接口。
- 验收：1440 首屏可见指标 + 图表；数据空态显示引导而非 0 值图表。

### 5.2 AI 对话中心

- 三段式：会话列表（可折叠）+ 消息流 + 右侧来源面板（≥1280px）。
- 消息气泡：用户浅底右对齐，助手无气泡左对齐（编辑式排版）；Markdown 支持标题/列表/表格/代码块/引用；代码块带语言标签与复制按钮。
- 流式：真实 SSE/stream 增量；无流式能力时显示「非流式回答」，不得伪装。
- 引用：正文角标 `[1]` 与来源卡联动高亮；来源卡显示标题、片段、类型、跳转。
- 输入区：多行自适应（最高 200px）、附件、发送/停止、⌘Enter 发送、错误重试；空态给出 3 条真实示例问题。

### 5.3 知识库

- 卡片/列表双视图，切换记忆到 localStorage；卡片：类型徽标、标题 2 行、摘要 2 行、标签、更新时间；列表：表格化列宽对齐、行 hover 高亮、批量选择。
- 筛选：类型/分类/标签/收藏/归档；筛选 chips 可单删；空结果给出「清除筛选」。
- 详情页：阅读器（正文 15px/1.75，最大行宽 720px）、目录侧栏（≥1024px）、元信息、关联知识、附件区、编辑/删除/归档操作。

### 5.4 RAG 检索界面

- 结果卡：标题 + 命中高亮 + 片段 + 来源类型 + 相关度条（真实分值）；
- 顶部显示真实模式（hybrid/vector/keyword/like-fallback）与两路计数；降级时给出说明，不隐藏。
- 无结果：给出改写建议（真实词条），不得展示假结果。

### 5.5 知识图谱

- 画布：点阵背景 4% 透明度；节点 8–28px 随度数缩放；关系标签 hover 显示；实线=已确认、虚线=AI 候选。
- 交互：滚轮缩放、拖拽平移、节点拖拽、点击选中侧栏详情、最短路高亮（accent 流光 1 次，不做循环闪烁）、全屏。
- 筛选：类型/状态/仅孤立节点；性能：≥300 节点保持 45fps，超出提示降级。

### 5.6 记忆中心

- 视图：卡片网格 + 时间线切换；卡片显示重要度（5 点而非 emoji）、置信度条、来源、最近使用次数。
- 操作：确认/拒绝、编辑、合并（冲突检测对话框列出候选与相似原因）、归档/恢复、清理过期。
- 来源：AI 候选必须显示 pending 与模型自评，不得与用户确认记忆混排无标识。

### 5.7 Embedding / 索引管理

- 状态卡：提供方（hash/remote）、模型、维度、向量数、覆盖文档数、stale 计数；
- stale 时顶部横幅 + 重建按钮（真实任务入队，显示 taskId 与进度）；
- 禁止把 hash 向量描述为「语义模型」。

### 5.8 AI 模型管理

- 表格：名称/提供方/模型 ID/用途/状态/延迟/操作；行内测试显示真实延迟或错误；
- 新增/编辑弹窗：分组字段（连接/鉴权/用途），密钥字段掩码且不回显；
- 删除确认列出影响（引用该模型的会话/嵌入）。

### 5.9 数据分析 / 审计中心

- 四指标卡 + 分组时间轴 + 高频操作聚合；表格列宽固定、时间列 mono 字体、结果列用语义色点；
- 导出按钮真实可用（CSV），无数据时禁用并说明。

### 5.10 设置 / 个人中心

- 分区锚点（账户/安全/外观/桌宠/备份/数据）左侧锚点导航，滚动联动；
- 外观：深色/浅色/跟随系统，切换即时生效且持久化；对比度校验不得回退；
- 备份：列表（时间/大小/短哈希/状态）、创建/校验/删除/复制恢复命令；恢复只给命令，不做在线覆盖。

### 5.11 弹窗 / 抽屉 / 下拉 / 提示

- Dialog：20px 圆角、标题 15px/600、正文 13px、底部按钮右对齐；打开时焦点进入、Esc 关闭、遮罩点击关闭（表单未保存需二次确认）；
- Drawer：右侧滑入 420px，移动端全宽；关闭后焦点回到触发器；
- Dropdown：8px 圆角 + `--e2`、项高 32、危险项红色、分组分隔线；
- Toast / 骨架 / 空态 / 错误态：统一用 `--surface-2` 底 + 1px 边框，禁止大块插画占位。

---

## 6. 技术实施要求

1. **Token 先行**：先扩展 `globals.css` 的 `:root` 与 `[data-theme="light"]`，再改组件；组件内裸 hex 数量作为验收指标（3.1 目标：`grep -c "text-\[#"` ≤ 20 且均有语义理由）。
2. **基础件统一**：`ui/button`、`ui/card`、`ui/dialog`、`ui/drawer`、`ui/feedback`、`ui/toast` 收敛变体（primary/secondary/ghost/danger/size sm-md-lg）；业务页只组合，不复制样式。
3. **复用优先**：保留现有页面结构、路由、API 客户端（`apiFetch`/`apiJson`）、CSRF 逻辑、SSR 数据流；视觉改动不得改变请求契约。
4. **主题**：`ThemeBridge` + 防闪脚本保持；新增 token 必须同时提供暗/亮值；浅色模式下对比度同样 ≥4.5。
5. **性能预算**：首屏 JS 不高于 3.0.2 基线 +10%；LCP（本地生产模式，1440）≤2.5s；图谱 ≥300 节点 45fps；动画仅 `transform/opacity`。
6. **可访问性不回退**：`verify-axe` serious 必须为 0；`verify-screen-reader` 23/23；新增组件必须带 role/aria-label 与 focus-visible。
7. **测试钩子**：新增交互控件沿用 `data-testid` 约定（`area-action` 命名），测试脚本不得依赖中文文案。

---

## 7. 分阶段执行计划（每阶段必须有可验收产物）

| 阶段 | 内容 | 退出条件 |
| --- | --- | --- |
| P0 基线固化 | 全页 5 档截图（1920/1440/1024/768/390）+ 现有 14 页 DOM 结构快照 | 截图归档；溢出 0；基线脚本全绿 |
| P1 Token 与基础件 | 3.1 色板/字阶/间距/圆角/阴影/动效 token；button/card/dialog/drawer/toast 重构 | lint 0 error；tsc 0；基础件 8 态可见；对比度达标 |
| P2 Shell | 侧栏/顶栏/命令面板/上下文面板/移动底栏/登录注册 | 折叠动画 220ms；⌘K 全流程；390 无溢出；屏读 23/23 |
| P3 Dashboard | 指标卡 + 增长图 + AI 状态 + 最近/推荐 | 图表真实数据；空态/错误态；1440 首屏信息完整 |
| P4 AI 对话 | 消息排版/Markdown/流式/引用面板/输入区 | 流式真实（或显式非流式标注）；代码复制；引用联动 |
| P5 知识库与阅读器 | 双视图/筛选/阅读器/目录/关联 | 切换持久化；行宽 720；无横向溢出 |
| P6 图谱与记忆 | 画布视觉/交互/筛选；记忆时间线与合并 | ≥300 节点 45fps；合并对话框真实可用 |
| P7 次级页 | 模型/Embedding/审计/链接/分类/设置 | 表格对齐；状态完整；操作均有反馈 |
| P8 全局收敛 | 空态/骨架/错误态统一；浅色逐页；动效 reduced-motion | 五档截图 0 溢出；浅色对比度达标 |
| P9 终验与交付 | 全量回归 + axe + 屏读 + 截图 + 文档 + 打包 | 见第 9 节验收清单 |

> 任何阶段未达成退出条件不得进入下一阶段；未实现项必须在报告中标「未完成」，不得用「已优化」概括。

---

## 8. 禁止事项（违反即验收不通过）

1. 只改 CSS 就宣称完成；必须逐页可交互验证。
2. 删除或隐藏现有功能、页面、接口；改接口契约。
3. 用静态图片、假图表、假 AI 状态冒充真实交互。
4. 大面积渐变、玻璃拟态、装饰光斑、无意义插画堆砌。
5. 重复卡片刷屏、emoji 当图标、字体混搭超过 2 族。
6. 破坏暗/亮主题、键盘可达性与对比度（回退 3.0.2 的无障碍成果）。
7. 用 `prisma migrate dev`、删除数据、改迁移历史。
8. 把未实现功能标记为完成，或伪造测试数字。

---

## 9. 验收清单（3.1 交付必须逐项取证）

### 9.1 视觉与布局
- [ ] 14 页 × 5 档宽度截图（70 张）归档，`scrollWidth ≤ innerWidth+1`
- [ ] 每页视觉焦点唯一，层级通过字号/留白实现；无 1px 错位、无文字截断
- [ ] 暗/浅两套主题逐页通过；`verify-theme` 与 `verify-zoom-200` 全绿
- [ ] 图表均来自真实接口；空/错/加载态齐全

### 9.2 交互
- [ ] 页面切换 180ms；侧栏折叠 220ms；弹窗/抽屉 200/160ms；`reduced-motion` 生效
- [ ] 流式输出真实增量；停止按钮可中断；失败可重试
- [ ] 拖拽上传有悬停/进度/失败反馈；骨架屏覆盖列表与图表
- [ ] 所有按钮有结果反馈（成功 toast / 失败原因 / 禁用说明）

### 9.3 工程与安全
- [ ] `tsc --noEmit` 0；`npm run lint` 0 error；`next build` 成功
- [ ] `smoke-test` 59/59；`verify-axe` serious=0；`verify-screen-reader` 23/23
- [ ] `verify-graph/search/ui-p7/mobile-tabbar/backups/memory-lifecycle/embedding-version/index-queue/pptx` 不低于基线
- [ ] 无新增裸 hex、无新增 emoji 图标、无删除功能
- [ ] 数据库仅 additive 变更并有备份

### 9.4 交付物
1. 完整源码（`knowledge-guardian-3.1.0.zip`）
2. 可运行说明（沿用 README，更新版本与截图）
3. `docs/DESIGN-SYSTEM-3.1.md`（token 表、组件规范、动效表）
4. `docs/VISUAL-UPGRADE-3.1.md`（逐页 before/after、决策理由）
5. `docs/FILE-CHANGES-3.1.md`（修改文件清单 + 原因）
6. `docs/TEST-REPORT-3.1.md`（脚本结果、截图索引、未完成项）
7. `docs/screenshots-3.1/`（70 张）
8. `knowledge-guardian-3.1.0.zip`

---

## 10. 附录：可直接粘贴的执行提示词（自包含）

```text
你是世界级 SaaS 设计总监 + 资深 UI/UX + 前端架构师。任务：在现有 Knowledge Guardian 3.0.2 源码上完成 3.1 Visual MAX 升级，目标「国际一线 Premium AI Knowledge Workspace」。

【基线事实】Next.js 15 App Router + React 19 + TypeScript + Tailwind 3.4 + Prisma/SQLite；14 页（dashboard/knowledge/knowledge[id]/ai/ai/models/graph/memories/links/taxonomy/audit/settings/login/register）；27 组件；设计变量在 src/app/globals.css；版本号在 package.json 与 nav-config.APP_VERSION 双写。项目不是 Vue，不要按 Vue 改造。

【不可违背】保留全部页面/路由/API/业务行为；DB 仅 additive 且先备份；迁移只用 npm run db:migrate；禁止假 UI/假数据/假 AI 状态；禁止 emoji 图标、堆渐变、玻璃拟态、复制其他产品界面。

【设计系统】先建 token 再改组件：深空黑 #070A10 底、#101620 卡片、1px rgba(255,255,255,.07) 边框、accent #5B5EE0（白字对比≥4.5）、violet #A78BFA、text #F1F5F9/#94A3B8/#8B9BB0；间距 4pt 网格；圆角 6/8/12/16/20；三级阴影（内高光+低透明外阴影）；字体 Inter+PingFang SC，字阶 11/12/13/14/15/20/26/32；图标统一 24 网格 1.5px 描边。动效 120/180/200/220/320ms，匀缓 cubic-bezier(.2,.8,.2,1)，仅 transform/opacity，支持 reduced-motion。

【逐页要求】Dashboard：真实指标+sparkline+增长面积图+AI 状态+最近/推荐；AI：ChatGPT 级消息排版、Markdown/代码/表格、真实流式（无流式须标注）、引用联动；知识库：卡片/列表双视图+阅读器(720px 行宽)+目录；图谱：节点缩放/拖拽/最短路/全屏/≥300 节点 45fps；记忆：时间线+置信度+合并冲突对话框；模型/Embedding：真实状态、stale 横幅与重建、hash 不得称语义；审计/设置：表格对齐、锚点、备份列表；登录注册：左右分栏、浅色完整；所有弹窗/抽屉/下拉/Toast 统一 8 态。

【技术约束】组件内禁止新增裸 hex（目标 grep 计数 ≤20 且有理由）；复用 apiFetch/apiJson、CSRF、SSR 数据流；首屏 JS ≤ 基线+10%，LCP ≤2.5s；新增控件加 data-testid 与 aria-label，测试不依赖中文文案。

【验收（必须取证，不得谎报）】14 页 × 5 档（1920/1440/1024/768/390）截图 70 张、横向溢出 0；tsc 0、lint 0 error、build 成功；smoke 59/59；verify-axe serious=0；verify-screen-reader 23/23；verify-graph 33/33；verify-search ≥24/0；verify-mobile-tabbar 18/18；备份/记忆/索引队列/PPTX 脚本不低于基线；暗/浅双主题逐页通过。未完成项单独列出，禁止把未做写成已做。

【交付】knowledge-guardian-3.1.0.zip（源码+可运行说明）、DESIGN-SYSTEM-3.1.md、VISUAL-UPGRADE-3.1.md、FILE-CHANGES-3.1.md、TEST-REPORT-3.1.md、screenshots-3.1/（70 张）。

分阶段执行（P0 基线截图 → P1 token/基础件 → P2 shell → P3 Dashboard → P4 AI → P5 知识/阅读器 → P6 图谱/记忆 → P7 次级页 → P8 收敛 → P9 终验），每阶段未达标不进入下一阶段。
```

---

## 11. 与 3.0.2 的差异摘要（本规范相对现状新增了什么）

1. **设计语言从「功能型暗色 SaaS」升级为「编辑式 + 精密交互」**：字阶、行宽、留白、内高光阴影成为硬指标，而非风格形容词。
2. **Token 全面重命名与扩充**（`surface-1/2/3`、`e1/e2/e3`、动效时长变量），并提供亮色等价物。
3. **八态组件规范与动效时长表**：把「流畅微交互」变成可验收的数值。
4. **逐页验收 + 截图矩阵 + 回归基线**：任何「已优化」必须有页面与脚本证据。
5. **明确禁止「假 UI / 假数据 / 未实现标完成」**：延续 3.0.2 的诚实约束。
6. **校正技术栈事实**：Next.js/React 而非 Vue；迁移与数据库约束沿用现有工程规则。
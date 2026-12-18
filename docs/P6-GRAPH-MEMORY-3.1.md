# P6 图谱与记忆（3.1）

阶段目标：按 `docs/KG-3.1-Visual-MAX-总指令.md` §5.4 / §5.5 收口知识图谱画布与记忆中心，保持 P1–P5 的设计基线，并让两项能力都可被实测脚本判定。

## 1 落地内容

### 1.1 知识图谱画布（§5.4）

- 点阵背景：`<defs><pattern id="kg-dots">` 22×22 点阵、4% 透明度，`data-testid="graph-dots"`；替换原先的纯色底。
- 节点半径随连接度变化：`Math.min(28, 8 + 度数 * 1.6)`，度数由标签 / 分类 / 记忆 / 知识关联共同计算；实测 26 节点时 11 个不同半径值，最大 20.40px。
- 关系标签：连线 hover 时在该线段中点显示关系类型标签（`data-testid="graph-edge-label"`，文案取 `RELATION_TYPES[relationType]`），替代原先只能在侧栏看到的类型信息。
- 节点拖拽：`onPointerMove` 分支把位移写入 `nodeOffsets`，单节点独立位移不污染画布平移（画布拖动仍由 `dragRef` 处理）。
- 仅看孤立节点：工具栏 `data-testid="graph-orphans-only"`，`aria-pressed` 反映状态，实测把 26 节点收窄到 8 个。
- 大规模降级：`nodes.length ≥ 300` 时显示 `data-testid="graph-degrade"` 横幅并隐藏节点文字标签，避免大图渲染卡顿。
- 最短路强调：路径探索命中的边叠加 `.kg-path-flow`（`strokeDasharray: 6 4` + `@keyframes kgPathFlow`，在 `globals.css` 定义），一次性流光，不循环。
- 滚轮缩放：改为 `shellRef` 上的原生 `addEventListener("wheel", …, { passive: false })`，绕开 React 19 把 wheel 绑定为被动监听、`preventDefault()` 失效的问题；缩放范围 0.45–2.6，工具栏显示 `data-testid="graph-zoom-level"`。
- 新增画布钩子 `data-testid="graph-canvas"`，测试与后续截图可直接定位到画布 SVG（此前只能靠 `svg` 首元素）。

### 1.2 记忆中心（§5.5）

- 视图切换：卡片 / 时间线两态（`memory-view-cards` / `memory-view-timeline`，`aria-pressed`），选择写 `localStorage["kg.memory.view"]`，刷新保持。
- 时间线：按创建时间倒序，日期分组标记 `memory-timeline-date`；实测一次渲染 5 个日期分组。
- 置信度可视化：每条记忆显示 `memory-confidence-bar`，宽度取 `confidence%`，同时保留数值文本，避免只靠颜色传达强弱。
- AI 候选标识：`origin === "ai_assisted"` 的记忆加「AI 候选 · 待确认」徽标，与真实用户创建的记忆区分；候选仍默认 pending，不自动进入长期记忆。
- 冲突与生命周期：冲突对话框列出候选、相似度与判定原因（标题/正文阈值），确认 / 拒绝 / 归档 / 恢复 / 编辑 / 清理过期沿用 3.0.2 P1-3 能力。

## 2 过程中修正的真实缺陷

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 滚轮缩放完全无效（100% → 100%） | `shellRef` 只在 `nodes.length > 0` 分支里渲染，而监听 `useEffect` 依赖为 `[]`：首帧数据未到时 `shellRef.current` 为 null 直接 return，数据到达后 DOM 挂上但 effect 不再重跑，监听从未绑定 | effect 依赖改为 `[nodes.length]`，数据就绪后重新绑定；实测 100% → 110% |
| 关系标签 hover 与半径统计取到错误元素 | 脚本用 `document.querySelector("svg")` / `locator("svg").first()` 命中顶栏 24×24 品牌 logo，滚轮事件打在 logo 上、半径统计混入 logo 的 `circle`（distinct 由 11 变 17） | 画布 SVG 加 `data-testid="graph-canvas"`，脚本全部选择器限定到画布内；半径统计恢复为 11 个真实值 |
| 一次验证出现 14 项假失败 | 连续多轮脚本登录同一账户触发登录限流（429），脚本未校验登录结果就继续跑 | 追加 `loginRes.ok()` 早退并在 stderr 说明「请用 ALLOW_RATE_LIMIT_BYPASS=true」，避免把限流误报为产品缺陷 |
| 矩阵脚本每次覆盖 P0 基线文档 | `scripts/p0-baseline.mjs` 定义了 `P0_DOC` / `P0_OUT` 却在写文档时硬编码 `docs/P0-BASELINE-3.1.md` | 改用 `DOC` / `OUT` 变量，本阶段矩阵写到 `test-results/p6-after/` 与 `docs/P6-AFTER-BASELINE-3.1.md`，P0 原件不再被覆盖 |

## 3 验收

新增 `scripts/verify-graph-memory.mjs`（Playwright + 本机 Chrome，demo 账户），**17/17 通过、0 跳过**：

- 图谱 6 项：点阵背景存在、节点半径 8–28px 且随度数变化（distinct=11 / max=20.40）、关系标签 hover 显示（临时建立关系后实测，随后删除，清理 200）、仅孤立节点 26 → 8、滚轮缩放 100% → 110%（真实 `mouse.wheel`）、节点可拖拽（`transform` 位移）。
- 记忆 11 项：卡片默认态、切时间线并写 localStorage（`dates=5`）、刷新恢复时间线、置信度条 5 条（首条 80%）、AI 候选徽标、冲突对话框含相似度与原因、归档/恢复 200/200、临时记忆 3/3 清理。

回归（默认环境，改动后重跑）：

| 脚本 | 结果 |
| --- | --- |
| `smoke-test` | 59/59 |
| `verify-graph` | 32 通过 / 0 失败 / 1 跳过（AI 候选网络超时，接口如实 502） |
| `verify-memory-lifecycle` | 18/18 |
| `verify-a11y` | 66/66（最低对比度 17.97:1） |
| `verify-axe` | 21/21（critical=0 / serious=0 / moderate=11） |
| `verify-mobile-tabbar` | 18/18 |
| `verify-ui-p7` | 13/13 |
| `verify-zoom-200` | 13/13 |
| `p0-baseline` 70 张矩阵 | 溢出 0 / 失败 0（`docs/P6-AFTER-BASELINE-3.1.md`） |

取证环境说明：`verify-graph-memory` 的 17/17 在 `ALLOW_RATE_LIMIT_BYPASS=true` 的服务实例上取得，原因是同一账户被前序回归脚本连续登录触发登录限流；其余回归均在默认限流环境取得。该开关只影响限流判定，不影响图谱与记忆的渲染与接口行为。

## 4 未完成与遗留

- **≥300 节点降级横幅未实测**：图谱页 knowledge 上限 `take: 90`，demo 账户 14 篇知识 + 标签/分类/记忆合计 26 节点，`graph-degrade` 分支代码存在但阈值实际不可达；需调大 `take` 或专门造数才能取证。
- **交互帧率未测**：<300 节点时的拖拽/缩放流畅度未做 45fps 采样。
- **流光动画未单独取证**：最短路功能由 `verify-graph` 覆盖（路径高亮、提示文案），但 `.kg-path-flow` 的一次性动画未逐帧断言，仅代码与样式落地。
- 记忆冲突仍是标题/正文文本规则（bigram Jaccard），不是语义判断；过期需手动或外部定时触发（沿用 3.0.2 P1-3 记录）。
- 浅色主题下图谱与记忆页未逐页复核对齐，留待 P8 全局收敛。
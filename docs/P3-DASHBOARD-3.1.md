# 3.1 P3 · Dashboard 改造（真实统计驾驶舱）

> 对应规范：`docs/KG-3.1-Visual-MAX-总指令.md` §5.1 Dashboard、§7 P3 退出条件。
> 退出条件：图表真实数据；空态/错误态；1440 首屏信息完整。

## 1. 结构与规范对应

| 规范要求 | 落地 |
| --- | --- |
| ① 页面标题 + 时间范围（7/30/90 天） | 标题区改为「工作空间总览 + 欢迎回来」+ 范围切换组（7/30/90 天，`data-testid="dash-range-*"`），副标题显示当前窗口、数据生成时间与数据来源声明 |
| ② 4 张指标卡（知识/链接/记忆/向量，含环比与 sparkline） | 4 张卡：知识总量 / 收藏链接 / 长期记忆 / 检索向量；每卡含「较上期 ±x% · 本期/上期」或「上期 0 → 本期 n」、近窗每日新增 sparkline（inline SVG，带 `aria-label`） |
| ③ 知识增长面积图（单色渐变 ≤12%、栅格虚线） | 单色 `var(--accent)` 渐变 `stop-opacity 0…0.12`；栅格 `stroke-dasharray="3 5"`；累计总量曲线（窗口前历史为起点 + 逐日累加） |
| ④ AI 工作状态（模型名、可用性、最近调用、索引 stale） | 模型行（名称/模型 ID/状态徽标）、`n/m 可用`、最近一次真实调用（操作·模型·延迟·成功/失败·相对时间）、索引分块/向量与 stale 提示（含重建入口） |
| ⑤ 最近访问 | 知识 / 记忆 / 链接合并流，按最近更新时间排序，含类型图标、来源与相对时间；副标题如实写明排序依据 |
| ⑥ 智能推荐（真实检索结果，带来源） | 取最近更新知识的主题词做真实检索（排除自身），展示类型、片段、相关度分值、来源标注（关键词/向量）与检索模式 |
| 禁止：无数据时编造趋势 / 图表必须来自真实统计接口 | 新增 `GET /api/dashboard?range=`，页面与接口共用 `lib/dashboard.ts`；知识总量为 0 时显示引导空态，不渲染 0 值图表 |
| 禁止：大面积渐变 / 玻璃拟态 / 装饰光斑 | 移除旧 Hero 的 120° 渐变面板与 `blur-[90px]` 光斑，改为编辑式标题行 |

被移除的旧驾驶舱内容（系统运行状态 5 行、最近审计、快捷入口）未删除功能：运行状态收进「AI 工作状态」面板底部，最近审计与快捷入口保留在右侧上下文面板。

## 2. 数据层与口径

新增 `src/lib/dashboard.ts`（服务端统计层）与 `src/app/api/dashboard/route.ts`（真实统计接口）。

- 窗口：`range ∈ {7,30,90}`，`start = now - range 天`，上一窗口 `prevStart = now - 2*range 天`；环比 = 当前窗口新增 vs 上一窗口新增，上期为 0 时返回 `percent=null`，页面显示「上期 0 → 本期 n」，不显示伪百分比。
- 知识：`deletedAt=null`；累计序列 = `createdAt < start` 的历史总量 + 窗口内逐日累加。
- 链接：`isArchived=false`；记忆：`status=active`（KPI 口径），`pending` 单独在提示与上下文面板展示；向量：`ChunkEmbedding` 数量，sparkline 依据 `updatedAt`，提示文案写明「写入/更新」。
- AI 状态：`AIModel`（默认模型优先）、`AIUsage` 最近一条（操作/模型/延迟/成败）、`indexStatus()` 的分块/向量/提供方/stale。
- 最近访问：知识 5 + 记忆 5（active/pending）+ 链接 5，按 `updatedAt` 合并取 8。
- 智能推荐：按 `updatedAt` 取最近 4 条知识，逐条用「标题中最长的有效片段（剔除纯数字与标点）」调用 `searchKnowledge`（关键词 + 向量混合，实际模式如实返回）；命中非自身结果即采用，全部为空时保留首个真实空结果并在页面写明命中计数，不编造推荐。

接口返回：`range / generatedAt / kpis[4](value, unit, href, hint, delta, series) / growth(series, added, base, total, max) / ai(models, connected, total, lastCall, index, pendingMemories) / status[4] / recent[8] / recentAudits[6] / recommendations(seed, query, mode, terms, counts, providerLabel, items)`。

## 3. 交互与真实缺陷修复

**同一路由仅换查询参数时，客户端路由偶发不提交。** 实测（Playwright 真实鼠标事件）点击「7 天」时 Next 发出了 `/dashboard?range=7&_rsc=…` 且返回 200，但 URL 与内容都未更新（同一次会话中另一次点击可正常切换，DOM `a.click()` 亦正常），属不可稳定复现的软导航竞态。为避免用户点了没反应，范围切换改为**原生链接**（服务端渲染 + 原生导航），每次切换都真正重新取数；切换后 `aria-current` 与副标题随窗口更新。该缺陷已记录，未通过测试绕过。

顶栏补 P2 遗留的 AI 状态点（`data-testid="topbar-ai-status"`）：圆点 + `AI n/m` / `AI 待验证` / `AI 未配置`，全部来自 `aiStatus` 真实模型计数；可访问名包含可见文本（修复 axe `label-content-name-mismatch`）。

## 4. 三态

- 空态（新建账户，知识=0）：增长区显示「还没有知识，趋势图暂时为空」+ 新建入口，不渲染 0 值图表；最近访问与推荐各自显示引导空态；KPI 如实为 0。
- 错误态：`dashboard/error.tsx`（`data-testid="dash-error"`，含错误编号与「重新加载」）。**未做真实故障注入**，仅验证组件存在与构建通过。
- 加载态：`dashboard/loading.tsx` 骨架（标题、4 卡、图表块、侧栏块）。

## 5. 改动文件

| 文件 | 说明 |
| --- | --- |
| `src/lib/dashboard.ts` | 新增：统计层（KPI/环比/sparkline/累计序列/AI/最近访问/推荐） |
| `src/app/api/dashboard/route.ts` | 新增：`GET /api/dashboard?range=7\|30\|90` |
| `src/app/(app)/dashboard/page.tsx` | 重写：标题+范围、4 指标卡、面积图、AI 状态、最近访问、推荐；移除 Hero 渐变/光斑 |
| `src/app/(app)/dashboard/loading.tsx` | 新增：骨架 |
| `src/app/(app)/dashboard/error.tsx` | 新增：错误边界 |
| `src/components/shell/app-shell.tsx` | 顶栏 AI 状态点（真实可用性） |
| `scripts/verify-dashboard.mjs` | 新增：59 项真实浏览器 + 接口一致性验证 |

未改任何 API 契约、数据库结构、既有页面与业务逻辑；未新增依赖。

## 6. 验证结果（本机生产构建，2026-12-17）

| 项目 | 结果 |
| --- | --- |
| `tsc --noEmit` | 0 错 |
| `npm run lint` | 0 error / 12 warning（历史 warning，未新增） |
| `npm run build` | 成功；`/dashboard` 1.45 kB / 114 kB 首屏，`/api/dashboard` 243 B |
| `verify-dashboard` | **59/59**：KPI/图形数字 = 接口 = Prisma 直查（14 条）；渐变 0.12、3 条虚线栅格、2 条路径；AI 1/2 可用 + 模型名 + 最近调用 1766ms；最近访问 8 条与接口一致；推荐 4 条带来源与计数；7/30/90 切换后数字随窗口变化（14/14/14、窗口起点 0/0/0）；空账户 4 项空态 + 无 0 值图表；1440 首屏增长图 bottom=693、溢出 0 |
| 70 张矩阵（`test-results/p3-after/`） | 14 页 × 1920/1440/1024/768/390 = 70 张截图 + 70 份 DOM 快照，**横向溢出 0、加载失败 0**（`docs/P3-AFTER-BASELINE-3.1.md`） |
| `verify-screen-reader` | 23/23（`/dashboard` 51 个控件全部有可读名、标题层级 9） |
| `verify-axe` | 21/21（critical=0 / serious=0 / moderate=12 / minor=0） |
| `verify-mobile-tabbar` / `verify-zoom-200` | 18/18、13/13 |
| `smoke-test` | 59/59（含「驾驶舱页面渲染真实统计」） |

截图：`test-results/p3-dashboard-1440.png`（演示账户，90 天窗口）、`test-results/p3-dashboard-empty-1440.png`（空账户空态）。

## 7. 未完成 / 限制（不得视为通过）

1. 错误态只验证组件存在，未做数据库故障注入的端到端验证。
2. 「最近访问」定义为按 `updatedAt` 排序的内容流（当前没有页面浏览埋点，未伪造浏览量）。
3. 向量 KPI 的 sparkline 依据 `updatedAt`（写入/更新），与「新增」语义略有差异，已在卡片提示中写明。
4. 演示账户只配置了 hash 向量提供方，推荐实际模式为 `keyword`；混合模式的展示沿用既有 `verify-retrieval` 证据。
5. 浅色主题下的逐页复核留 P8；移动端只做了 70 张矩阵与底栏/缩放回归，未逐页目检。
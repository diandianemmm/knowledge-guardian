# Knowledge Guardian 3.1 · 文件变更清单（FILE-CHANGES-3.1）

基线：`knowledge-guardian-3.0.2.zip`。本清单按阶段列出新增与实质修改的文件；纯格式化、生成物与临时脚本不计入。所有变更均为 additive 或原地修改，未删除页面、接口与功能。

## 1 P1 设计系统（token 与基础件）

| 文件 | 变更 | 原因 |
| --- | --- | --- |
| `src/app/globals.css` | 新增 `--surface-1/2/3`、`--accent-hover/soft`、`--violet`、`--focus-ring`、`--e1/e2/e3`、`--dur-1..4`、`--ease`；浅色主题块扩充 | token 唯一真源 |
| `src/components/ui/button.tsx` | 四种变体 + loading/disabled/focus-visible 统一 | 八态规范 |
| `src/components/ui/dialog.tsx` | 20px 圆角、标题 15/600、Esc/遮罩关闭、焦点进入 | 弹窗规范 |
| `src/components/ui/feedback.tsx` | `EmptyState`/`ErrorState`/`LoadingState`/`Badge` 统一 | 空/错/加载态 |
| `docs/P1-DESIGN-SYSTEM-3.1.md` | 新增 | 阶段交付 |

## 2 P2 Shell

| 文件 | 变更 | 原因 |
| --- | --- | --- |
| `src/components/shell/app-shell.tsx` | 侧栏折叠 220ms、`main` 以 `key={pathname}` + `page-enter` 过渡 | 布局与过渡 |
| `src/components/shell/nav-config.ts` | `APP_VERSION` 3.1.0；导航分组与描述补齐 | 版本与信息架构 |
| `src/components/shell/command-palette.tsx` | ⌘K 全局搜索面板、模式说明、类型筛选 | 全局入口 |
| `src/components/shell/context-panel.tsx` | 右侧上下文面板（≥1280） | 信息密度 |
| `src/components/shell/theme-bridge.tsx` | 主题预挂载与切换 | 深浅主题 |
| `docs/P2-SHELL-3.1.md` | 新增 | 阶段交付 |

## 3 P3 Dashboard

| 文件 | 变更 | 原因 |
| --- | --- | --- |
| `src/app/(app)/dashboard/page.tsx` + 组件 | 指标卡分层、增长图与最近/推荐来自真实查询 | 数据真实性 |
| `src/app/(app)/dashboard/loading.tsx` / `error.tsx` | 新增细骨架与错误态 | 加载/错误 |
| `docs/P3-DASHBOARD-3.1.md` | 新增 | 阶段交付 |

## 4 P4 AI 对话

| 文件 | 变更 | 原因 |
| --- | --- | --- |
| `src/app/api/ai/chat/stream/route.ts` | SSE 流式（meta/delta/done），非流式显式标注 | 真实增量 |
| `src/lib/ai.ts` | `chatCompleteStream` + 出口安全 | 流式后端 |
| `src/components/ai/chat-center.tsx` | 三段式布局、Markdown、引用角标联动、输入区 | 对话体验 |
| `src/components/ai/markdown-view.tsx` | 标题/列表/表格/代码复制 | 排版 |
| `docs/P4-AI-CHAT-3.1.md` | 新增 | 阶段交付 |

## 5 P5 知识库与阅读器

| 文件 | 变更 | 原因 |
| --- | --- | --- |
| `src/components/knowledge/knowledge-workspace.tsx` | 双视图记忆（cookie+localStorage）、固定表头列宽、筛选 chip 单删、清除筛选空态 | 列表一致性 |
| `src/components/knowledge/knowledge-reader.tsx` | 新增：720px / 15px / 1.75、目录锚点、附件、关联、编辑态 | 阅读体验 |
| `src/app/(app)/knowledge/page.tsx` | 服务端按 cookie 决定默认视图 | 首屏不闪回 |
| `src/app/(app)/knowledge/[id]/page.tsx` | 渲染 `KnowledgeReader` | 阅读器接线 |
| `scripts/verify-knowledge-reader.ts` | 新增 30 项验证 | 验收 |
| `docs/P5-KNOWLEDGE-3.1.md` | 新增 | 阶段交付 |

## 6 P6 图谱与记忆

| 文件 | 变更 | 原因 |
| --- | --- | --- |
| `src/components/graph/graph-canvas.tsx` | 点阵背景、半径随度数、关系 hover 标签、节点拖拽、孤立筛选、降级横幅、最短路流光、原生滚轮缩放、`graph-canvas`/`graph-zoom-level` 钩子 | 图谱可用性 |
| `src/components/memories/memory-workspace.tsx` | 卡片/时间线切换与记忆、日期分组、置信度条、AI 候选徽标 | 记忆可视化 |
| `src/app/globals.css` | `.kg-path-flow` + `@keyframes kgPathFlow` | 最短路强调 |
| `scripts/verify-graph-memory.mjs` | 新增 17 项（含临时关系 hover 实测与清理） | 验收 |
| `docs/P6-GRAPH-MEMORY-3.1.md` / `docs/P6-AFTER-BASELINE-3.1.md` | 新增 | 阶段交付 |

## 7 P7 次级页

| 文件 | 变更 | 原因 |
| --- | --- | --- |
| `src/components/ai/model-manager.tsx` | 桌面 7 列表格、行内测试延迟/错误、删除影响清单 | 表格与反馈 |
| `src/components/ai/embedding-panel.tsx` | 新增：六项状态卡、hash 口径、stale 横幅、重建任务轮询 | 索引可见 |
| `src/app/api/models/[id]/impact/route.ts` | 新增：会话/调用/默认引用统计 | 删除影响 |
| `src/app/api/audit/export/route.ts` | 新增：CSV 导出（BOM/5000 行/同筛选） | 导出真实可用 |
| `src/lib/audit.ts` | 新增 `AUDIT_GROUPS` 共用分组 | 避免口径漂移 |
| `src/lib/indexer.ts` | `indexStatus` 增加 `dim` | Embedding 状态 |
| `src/app/(app)/audit/page.tsx` | `table-fixed` + colgroup、等宽时间列、导出按钮、空态 | 表格对齐 |
| `src/components/links/links-workspace.tsx` | 固定表头与列宽、抓取失败并入副行 | 表格对齐 |
| `src/components/taxonomy/taxonomy-workspace.tsx` | 表头 + 固定计数列、子分类行内缩进 | 表格对齐 |
| `src/components/settings/settings-workspace.tsx` | 分区锚点滚动联动 + hash + `aria-current` | 设置导航 |
| `scripts/verify-secondary-pages.mjs` | 新增 28 项 | 验收 |
| `docs/P7-SECONDARY-3.1.md` / `docs/P7-AFTER-BASELINE-3.1.md` | 新增 | 阶段交付 |

## 8 P8 全局收敛

| 文件 | 变更 | 原因 |
| --- | --- | --- |
| `src/app/(app)/loading.tsx` | 新增应用级四段骨架 | 加载态统一 |
| `src/app/(app)/error.tsx` | 新增应用级错误边界 | 错误态统一 |
| `src/app/globals.css` | 页面过渡 200 → 180ms；删除 4 条失效浅色补丁 | 动效与 token 单一来源 |
| 13 个 tsx 文件 | `text-[#F1F5F9]`/`text-[#E2E8F0]`/`border rgba` → `var(--text)`/`var(--border)`/`var(--border-strong)` | 裸 hex 254 → 204 |
| `src/app/(app)/audit/page.tsx` | 空态统一为 `EmptyState` | 空态一致 |
| `scripts/verify-p8-polish.mjs` | 新增 13 项 | 验收 |
| `docs/P8-POLISH-3.1.md` / `docs/P8-AFTER-BASELINE-3.1.md` | 新增 | 阶段交付 |

## 9 P9 终验与交付

| 文件 | 变更 | 原因 |
| --- | --- | --- |
| `package.json` | version 3.0.2 → 3.1.0；注册 `verify-secondary-pages`、`verify-p8-polish` | 版本与脚本 |
| `README.md` | 3.1 版本要点、交付文档索引、回归结论 | 可运行说明 |
| `docs/DESIGN-SYSTEM-3.1.md` | 新增 | 交付物 3 |
| `docs/VISUAL-UPGRADE-3.1.md` | 新增 | 交付物 4 |
| `docs/FILE-CHANGES-3.1.md` | 新增（本文件） | 交付物 5 |
| `docs/TEST-REPORT-3.1.md` | 新增 | 交付物 6 |
| `docs/screenshots-3.1/` | 新增 70 张截图 | 交付物 7 |
| `scripts/verify-theme.mjs` | 扩展到 11 个需登录页 + 对比度断言 | 浅色逐页 |
| `scripts/verify-search.mjs` / `verify-ui-p7.mjs` / `verify-embedding-version.mjs` | 选择器/作用域修正（面板选择器、链接行容器、demo 用户限定） | 测试与结构同步 |

## 10 未改动声明

- 未删除任何页面、接口、数据库字段；未改接口契约；未使用 `prisma migrate dev`；未改动迁移历史。
- 数据库仅 P4/P6 期的 additive 变更（已有备份），本轮 P9 无 schema 变更。
- 未新增 emoji 图标；未引入新的字体族。
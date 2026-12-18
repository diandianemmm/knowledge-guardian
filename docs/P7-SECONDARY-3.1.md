# P7 次级页（3.1）

阶段目标：按 `docs/KG-3.1-Visual-MAX-总指令.md` §5.7–§5.10 收口模型管理、Embedding 索引、审计、链接、分类标签、设置六类次级页；退出条件为「表格对齐；状态完整；操作均有反馈」。

## 1 落地内容

### 1.1 模型管理（§5.8）

- 桌面端由卡片网格改为表格：名称 / 提供方 / 模型 ID / 用途 / 状态 / 延迟 / 操作，`colgroup` 固定列宽（19/12/18/9/10/10/22%），`data-testid="ai-model-table"`；`md` 以下保留原卡片，操作不缩水。
- 行内「测试连接」：点击立即显示「测试中…」，结束后在该行显示真实延迟（`NNNms`）或服务端返回的错误文本；成功/失败同时给 toast。
- 删除确认先请求新增接口 `GET /api/models/[id]/impact`，列出引用会话数、调用记录数、是否仍为默认模型（`data-testid="model-delete-impact"`）；查询中显示「正在统计影响范围…」，失败显示明确提示而不是假数字。
- 底部说明纠正为「删除模型不会删除历史会话与问答记录，只是不再绑定该模型」。

### 1.2 Embedding / 索引（§5.7）

- 新增 `src/components/ai/embedding-panel.tsx`，挂载在 `/ai/models` 顶部（`data-testid="embedding-panel"`）：提供方、模型、维度、向量数、覆盖文档、待重建六项状态卡。
- 口径：`hash` 显示「本地哈希（非语义）」并在说明中写明「只做确定性近似召回，不是语义模型」；`remote` 显示「远程模型（N 维）」；`none` 显示「尚未配置」——不把哈希向量描述成语义模型。
- stale 时显示横幅（`embedding-stale`）与「重建索引（版本不一致）」按钮；`indexStatus` 新增 `dim` 字段（hash 取提供方维度，远程取已有向量的 dim）。
- 重建走 `POST /api/ai/index { action: "queue" }`，拿到真实 `taskId` 后 toast 提示并每 2 秒轮询 `GET /api/ai/index`，直到任务进入 `done` / `failed` 终态，显示真实篇数与向量数（`embedding-task`）；处理中只说明「后台单并发处理中」，不画假进度条。

### 1.3 审计中心（§5.9）

- 表格 `table-fixed` + `colgroup` 六列固定宽（时间 148 / 操作 120 / 对象 96 / 摘要自适应 / 结果 76 / IP 132），时间列用等宽字体 + `tabular-nums`，结果列沿用成功/失败语义色 Badge。
- 新增 `GET /api/audit/export`：与页面同一分组/结果筛选口径，最多 5000 行，UTF-8 BOM + CRLF，带 `Content-Disposition` 下载；页面有数据时显示「导出 CSV」，无数据时替换为 `aria-disabled` 的「导出 CSV（无数据）」并说明原因。
- 分组定义抽到 `lib/audit.ts` 的 `AUDIT_GROUPS`，页面与导出共用，避免两处 prefix 漂移。

### 1.4 链接收藏（§5.9 表格对齐）

- 列表视图新增固定表头「标题 / 分类 / 更新时间 / 操作」（`links-list-header`），列宽 96 / 104 / 112 与行内元素一致；标题与收藏星合并到同一行，抓取失败改为标题副行的「抓取失败 ·」前缀，避免徽标条件出现导致列错位。

### 1.5 分类与标签（§5.9 表格对齐）

- 分类区新增表头「分类 / 知识 / 链接 / 记忆 / 操作」，三个计数列固定 62px、操作列 56px；计数徽标改为始终渲染（0 也显示），消除列宽抖动；子分类由外边距缩进改为行内 `pl-4`，保持列对齐。
- 移动端只显示知识数徽标，编辑/删除按钮常显（不再依赖 hover），保证触屏可用。

### 1.6 设置（§5.10）

- 六个分区（个人资料 / 账户安全 / 外观与偏好 / Bunny / 数据管理 / 备份与恢复）与顶部锚点联动：滚动时按「已滚过顶栏约 96px 的最后一个分区」高亮，滚到底部强制最后一块高亮；点击锚点平滑滚动、写入 hash（`history.replaceState`）、`aria-current` 标记当前项（`settings-anchor-*`）。

## 2 过程中修正的真实缺陷

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 点击分区锚点后 URL 丢失 hash | 为避免默认跳转而 `preventDefault()`，但未补写 hash，分享/回退能力回退 | 点击后 `history.replaceState` 写回 `#id`，保留无 JS 的 `href` 后备 |
| 滚动到底部时「备份与恢复」永不进入高亮 | `IntersectionObserver` 的 `rootMargin: -55%` 把视口下半屏排除，作为页面最后一块的备份区始终不算可见 | 改为 scroll 方案：按顶部 96px 判据取最后一个已滚过分区，并在触底时强制最后一块 |
| 分类计数列随数据抖动 | 「链接 / 记忆」徽标仅在计数 > 0 时渲染，列宽时有时无 | 改为固定宽度列始终渲染，0 也显示 |
| 行内延迟始终显示错误而非延迟 | 本环境 `api.openai.com` 连接 20s 超时（演示账户未配可用密钥） | 保留真实错误展示，不用假延迟；文档标注为环境限制 |

测试脚本随结构更新（如实记录）：审计时间列此前取到日期分组行、分类行此前取到移动端隐藏元素（宽度 0）、链接行选择器与旧容器结构不匹配、`verify-ui-p7` 的链接行选择器仍指向旧 `div.panel.divide-y`——均已按可见列与新结构修正，不是产品缺陷。

## 3 验收

新增 `scripts/verify-secondary-pages.mjs`（已注册 `npm run verify-secondary-pages`），**28/28 通过**：

- 模型与 Embedding 12 项：面板存在、六项状态卡、提供方口径、重建按钮、表格 7 列、临时模型入表、行内「测试中…」、行内真实错误/延迟、删除影响清单（引用会话 0 / 调用记录 1 / 非默认）、删除成功反馈、重建返回真实 taskId、任务终态（完成 14/14 篇）。
- 审计 6 项：6 列 `colgroup`、时间列等宽字体、四指标卡、高频聚合、导出链接、CSV 200 + `text/csv` + BOM + 表头 + 真实行（约 1460 行）。
- 链接 2 项：固定表头存在、表头与行同列宽（24/730/96/104/112 对齐）。
- 分类 2 项：表头存在、计数列 62/62/62/56 对齐。
- 设置 4 项：默认高亮首个分区、点击联动、真实滚动、触底高亮备份区。
- 清理 1 项：临时模型删除（404 视为已清理）。

回归（默认实例，`ALLOW_RATE_LIMIT_BYPASS=true` 实例用于需要多次登录的脚本，见下）：

| 脚本 | 结果 |
| --- | --- |
| `smoke-test` | 59/59 |
| `verify-graph` | 32 通过 / 0 失败 / 1 跳过（AI 候选网络超时） |
| `verify-memory-lifecycle` | 18/18 |
| `verify-a11y` | 66/66（最低对比度 17.97:1） |
| `verify-axe` | 21/21（critical=0 / serious=0 / moderate=11） |
| `verify-mobile-tabbar` | 18/18 |
| `verify-ui-p7` | 13/13（修正链接行选择器后） |
| `verify-zoom-200` | 13/13 |
| `verify-knowledge-reader` | 30/30 |
| `verify-graph-memory` | 17/17 |
| `verify-ai-chat`（3101 双实例） | 41/41 |
| `p0-baseline` 70 张矩阵 | 溢出 0 / 失败 0（`docs/P7-AFTER-BASELINE-3.1.md`） |

取证环境：`verify-secondary-pages`、`verify-ui-p7`、`verify-zoom-200`、`verify-knowledge-reader`、`verify-graph-memory` 在 `ALLOW_RATE_LIMIT_BYPASS=true` 实例上取得——同一账户被多轮脚本连续登录触发登录限流（429），默认环境下的两次 429 已复现为假失败并已核实与产品无关；`smoke-test`、`verify-graph`、`verify-memory-lifecycle`、`verify-a11y`、`verify-axe`、`verify-mobile-tabbar` 在默认限流环境取得；`verify-ai-chat` 需 3101（`ALLOW_PRIVATE_MODEL_URL=true`）实例，按既有双实例约定运行。

## 4 未完成与遗留

- **行内延迟无成功样本**：演示账户的模型地址在本环境 20 秒超时，只能验证「真实错误展示」分支；成功分支（`NNNms`）依赖可用外网模型，未在本轮取证。
- **远程 Embedding 未实测**：当前账户未配置远程提供方，`remote` 分支（模型名 + 维度、远程重建）只有代码路径，未实跑。
- **CSV 边界未测**：5000 行上限与导出为「全量（按筛选）」而非「当前页」的口径未在按钮上显式说明，属已知设计选择。
- 审计时间列字体依赖 JetBrains Mono 未安装时回退 Consolas，视觉差异可接受。
- 浅色主题下六页未逐页复核对齐，留待 P8 全局收敛。
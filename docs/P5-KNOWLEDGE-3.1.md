# P5 知识库与阅读器（3.1）

阶段目标：按 `docs/KG-3.1-Visual-MAX-总指令.md` §5.3 收口知识库工作区与知识详情阅读器，并与 P1–P4 的 token 体系、Shell 布局保持一致。

## 1 落地内容

### 1.1 双视图与记忆

- 卡片视图：标题 `line-clamp-2`、摘要 `line-clamp-2`、底部元信息「字数 · 更新时间」。
- 列表视图：新增固定表头「标题 / 分类 / 字数 / 更新时间 / 操作」，列宽统一为分类 84px、字数 64px、时间 86px（lg 起显示）、操作 96px 右对齐，行间 `divide-y`，行 hover 与批量勾选保留。
- 视图记忆：切换时写 `localStorage["kg.knowledge.view"]` 与同名 cookie `kg_view`（1 年、samesite=lax）；服务端按 `?layout=` 优先、否则按 cookie 渲染，客户端 effect 作兜底同步。刷新 `/knowledge` 保持上次视图，且首次绘制不闪回卡片。

### 1.2 筛选与空结果

- 筛选 chip 支持单删（点 × 只移除该条件，URL 同步）。
- 存在任一筛选条件且结果为空时，空状态主操作变为「清除筛选」（`data-testid="knowledge-clear-filters"`），一次清空 q/type/categoryId/tagId/favorite/archived/view；无筛选时仍为「新建知识」。

### 1.3 阅读器（知识详情）

- 新增 `src/components/knowledge/knowledge-reader.tsx`，默认只读：返回知识库、类型 Badge、已归档 Badge，操作区收藏 / 编辑 / 归档 / 删除（删除二次确认）。
- 正文排版：`max-w-[720px]`，字号 15px、行高 1.75（内联样式覆盖全局 `.md-body` 13px，避免被无层级 CSS 抢占）。
- 元信息：字数（`countWords` 实时计算）、更新时间、来源外链、标签 chip（可跳筛选）。
- 目录：`useEffect` 对渲染结果依次注入 `id="kg-h-N"`，`≥1024px` 显示右侧 sticky 目录（`reader-toc`）；点击平滑滚动并 `history.replaceState` 更新锚点；无标题时给出说明文案而非空白。
- 附件区 `reader-attachments`（指向 `/api/files/:id`，显示 KB 大小）、关联知识 `reader-related`（跳转对端）。
- 编辑态 `reader-editing`：挂载原 `KnowledgeEditor`（版本 / 附件 / 标签全部保留），退出后 `router.refresh()` 回到阅读态；`RelationManager` 与 `ContextPanel` 未改动。

## 2 过程中修正的真实缺陷

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 正文实测 13px，未达 15px | `.md-body` 定义在 CSS 层之外，优先级高于 Tailwind 工具类 | 阅读器容器改用内联 `fontSize/lineHeight`，全局 `.md-body` 不动（AI 消息排版不受影响） |
| 刷新后视图未恢复为列表 | 仅靠客户端 `router.replace` 补参数，首屏仍是卡片且 URL 未变 | 改为 cookie 服务端决定默认视图，localStorage 与 cookie 同步写入，effect 仅兜底 |
| `knowledge.wordCount` 类型不存在 | `Knowledge` 模型无该字段 | 改用 `countWords(content)` |

## 3 验收

新增 `scripts/verify-knowledge-reader.ts`（Playwright + Chrome，demo 账户，临时知识上传后清理），**30/30 通过**：

- 卡片：默认卡片视图、标题/摘要两行截断、显示更新时间（3 项以上）
- 列表：切换成功、写入 localStorage、表头列名齐全、刷新后按记忆恢复
- 筛选：批量工具栏出现、chip 展示、chip 单删、空结果「清除筛选」、清除后恢复列表
- 阅读器：渲染、标题、行宽 ≤720px、字号 15px、行高 1.75、元信息含字数与时间、1440 目录可见且来自真实标题（3 项）、点击目录更新锚点、900px 隐藏目录、进入/退出编辑、归档显示「已归档」并可取消、删除后回列表且数据进入回收站

回归（本轮改动影响知识库列表与详情页）：

| 脚本 | 结果 |
| --- | --- |
| smoke-test | 59/59 |
| verify-a11y | 66/66，最低对比度 17.97:1 |
| verify-axe | 21/21（critical 0 / serious 0 / moderate 11） |
| verify-screen-reader | 23/23 |
| verify-mobile-tabbar | 18/18 |
| verify-zoom-200 | 13/13 |
| verify-ui-p7 | 13/13 |
| p0-baseline 矩阵 | 14 页 × 5 档 = 70 张，溢出 0、加载失败 0 |

`npx tsc --noEmit` 无错误，`npm run build` 成功。

## 4 未覆盖 / 已知限制

- 附件区仅做了结构实现，本轮临时知识未上传附件，`reader-attachments` 的链接指向未在 UI 中实测（抽取与下载链路由既有 `verify-extract` 覆盖）。
- 目录只处理 h1–h4；代码块内的标题不参与目录。
- 视图记忆依赖 cookie，`http` 下可用，若将来部署多子域需明确 `domain`。
- 阅读器仍复用原编辑器，未做「只读正文 + 独立编辑页」的进一步拆分。
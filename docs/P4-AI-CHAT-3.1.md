# 3.1 P4 · AI 对话中心改造

> 对应规范：`docs/KG-3.1-Visual-MAX-总指令.md` §5.2 AI 对话中心。
> 退出条件：三段式、Markdown、真实流式/非流式如实标注、引用联动、输入区完整。

## 1. 结构与规范对应

| 规范要求 | 落地 |
| --- | --- |
| 三段式：会话列表（可折叠）+ 消息流 + 右侧来源面板（≥1280） | `ai-three-pane` 栅格：236px 会话栏 ↔ 56px 折叠态（`ai-session-collapse`）；消息流自适应；右侧 296px 来源面板在 `xl`（≥1280）显示，1100/移动端改为「来源 n」入口打开 Dialog；会话栏在 `lg` 以下隐藏并提供「会话」入口 |
| 用户浅底右对齐 / 助手无气泡编辑式 | 用户消息 `ai-message-user` 右侧浅底圆角气泡；助手为头像 + 全宽编辑式正文，无气泡底 |
| Markdown：标题/列表/表格/代码块/引用 | `lib/markdown.ts` 新增表格解析与 `[n]` 角标；`markdown-view.tsx` 渲染并补代码块语言标签 + 复制按钮（`data-md-copy`） |
| 流式：真实 SSE 增量；无流式能力如实标注 | 新增 `POST /api/ai/chat/stream`（`text/event-stream`）：`meta`（会话/引用/检索方式/模型）→ `delta`（真实增量）→ `done`；模型未按流式返回或流式失败回退时发 `notice {streaming:false}`，消息显示「非流式回答」徽标，不伪装打字机 |
| 引用：正文角标与来源卡联动高亮 | 角标 `.md-cite[data-cite=n]` 点击 → 来源卡 `border-[var(--accent)]` 高亮 + 滚动；点来源卡 → 角标 `is-active`；面板显示标题、片段、类型、相关度与「打开来源」 |
| 输入区：多行自适应 ≤200px、附件、发送/停止、⌘Enter、错误重试、3 条真实示例问题 | textarea 自适应 44–200px；`⌘/Ctrl+Enter` 发送、Enter 换行；发送中显示「停止」（abort 真实中断并标记「已停止」）；附件走既有上传 + 文本抽取生成参考知识，作为附加引用随提问发送；失败显示原因 + 「重试」；空态示例问题由当前账户真实知识与标签生成 |

## 2. 新增/改动文件

| 文件 | 说明 |
| --- | --- |
| `src/lib/outbound.ts` | 新增 `openModelStream()`：与 `requestPinned` 同一安全策略（每次解析校验、连接固定到已校验 IP、拒绝重定向），响应体不缓冲 |
| `src/lib/ai.ts` | 新增 `chatCompleteStream()`：OpenAI 兼容 `stream:true` SSE 解析；服务商忽略流式返回 JSON 时 `streamed:false` 交上层标注 |
| `src/app/api/ai/chat/stream/route.ts` | 新增：SSE 问答（限流 + 并发闸门 + 检索 + 引用 + 使用记录 + 审计 + 中断持久化） |
| `src/app/api/ai/conversations/route.ts`、`.../[id]/route.ts` | 新增：会话列表（40 条，含消息数/模型名）与会话详情（消息 + 引用） |
| `src/app/(app)/ai/page.tsx` | 会话列表 + 活跃会话消息 + 3 条真实示例问题 |
| `src/components/ai/chat-center.tsx` | 新增：三段式对话中心（会话/消息/来源）、SSE 客户端解析、停止/重试、附件、引用联动 |
| `src/components/ai/markdown-view.tsx` | 新增：安全 Markdown 渲染 + 代码复制 + 角标回调 |
| `src/components/ai/ai-workspace.tsx` | 重写：保留模型配置与索引提示，对话部分交给 `ChatCenter` |
| `src/lib/markdown.ts` | 表格解析 + `citations` 选项（`[n]` → 角标按钮） |
| `src/components/icons.tsx`、`src/app/globals.css` | `Square`/`Paperclip` 图标；`.md-body` 全套排版与 `.md-cite` 高亮 |
| `scripts/verify-ai-chat.ts` | 新增：阶段 A（3100 默认策略）+ 阶段 B（3101 允许内网模型 + 本地模拟 SSE 服务）验证 |

未改数据库结构、未新增依赖；既有 `/api/ai/chat`（非流式）保持兼容。

## 3. 流式协议（SSE）

```
event: meta    { conversationId, citations[], retrieval{mode,providerLabel}, model{name,modelId}|null, degraded }
event: delta   { text }                    # 真实增量，逐块转发模型 SSE
event: notice  { streaming:false, reason } # 服务端改用完整响应 / 未接入模型，页面显示「非流式回答」
event: done    { conversationId, messageId, streaming, aborted, degraded, latencyMs, citations[] }
event: error   { message, conversationId }
```

- 安全：沿用模型出口安全层（SSRF/DNS 重绑定防护），不因流式放开校验。
- 中断：客户端 abort → `request.signal` → 关闭上游连接；已生成内容落库，审计记录「已手动停止」，不回填不伪造。
- 限流/并发：`enforce(ai-chat)` + `withAiConcurrency` 与既有非流式接口一致。
- 附件：上传 + 抽取生成「附件文本」知识，随 `attachmentIds` 以附加引用（`sourceType=knowledge`）进入上下文与引用面板。

## 4. 验证结果（本机生产构建，2026-12-17）

| 项目 | 结果 |
| --- | --- |
| `tsc --noEmit` / `npm run lint` / `npm run build` | 0 错 / 0 error（12 历史 warning）/ 成功（`/ai` 10.4 kB / 131 kB） |
| 后端流式实测（3101 + 本地模拟 OpenAI 兼容服务，`ALLOW_PRIVATE_MODEL_URL=true`） | `meta → delta(你好) → delta(，世界) → done`，**75ms** 完成，mock 确实按 SSE 分块下发 |
| `verify-ai-chat.ts` 阶段 A（3100 默认安全策略） | **14/14**：三栏可见（1440）、会话栏折叠到 56px、3 条真实示例问题、输入最高 200px、问答响应 `content-type: text/event-stream`、用户气泡/助手消息渲染、1100 隐藏来源面板并给出入口、390 无横向溢出 |
| `verify-ai-chat.ts` 阶段 B（UI 流式端到端，3101 + 本地模拟 SSE / JSON 服务） | **41/41**：增量到达、mock 分块 7 块、Markdown 标题/列表/表格/代码块+复制按钮、非流式徽标、停止后不再增长、正文 `[n]` ↔ 来源卡双向高亮、会话切换、测试清理 |
| 70 张矩阵（`test-results/p4-after/`，`docs/P4-AFTER-BASELINE-3.1.md`） | 14 页 × 5 档 = 70 张截图 + 70 DOM 快照，横向溢出 0、加载失败 0 |
| `smoke-test` | **59/59** |
| `verify-axe` | **21/21**（critical=0 / serious=0 / moderate=11） |
| `verify-screen-reader` | **23/23**（复跑全绿） |

## 4.1 本轮复验修掉的真实缺陷

1. **`/ai` 整页崩溃（Application error）**：`MarkdownView` 里先把 `<pre>` 移进新容器、再把容器插到 `<pre>` 之前，浏览器抛 `HierarchyRequestError: The new child element contains the parent`。已改为先插入容器再移动 `<pre>`；修复后 `ai-three-pane` 正常渲染，阶段 B 才真正开始跑。
2. **`Badge` 丢弃 `data-testid`**：`Badge` 只解构 `children/tone/className`，导致「非流式回答」徽标在 DOM 中没有测试钩子；已显式转发。
3. **引用高亮在消息 id 变化后丢失**：流式草稿 id 在 `done` 时替换为服务端 messageId，已选中的角标随之失配；已在 `done` 时迁移选中态、并让高亮判定跟随「当前激活消息」，同时在 `selectCitation` 里同步 DOM 类。

测试脚本侧另修一处：模拟服务把 `req.on("close")` 当作断开信号清掉 SSE 定时器（Node 中请求体读完即触发），导致 0 个分块下发。
4. **点击来源卡后角标高亮丢失**：原先在点击后用命令式 DOM 改类，同时 `MarkdownView` 的高亮 effect 依赖「选中角标值 + html」——同值重选不重跑、重绘又会把外部改的类清掉，双向联动只剩单向可用。改为在渲染时把 `is-active` 直接写进 HTML（`useMemo` 依赖 `content/citations/activeCitation`），高亮随渲染结果确定，不再依赖点击后的 DOM 时序；命令式改类与其清理逻辑一并删除。

## 5. 未完成 / 限制（不得视为通过）

1. 附件只支持可抽取文本的类型（PDF/DOCX/XLSX/PPTX/TXT/MD），且会在知识库生成「附件文本」条目。
2. 会话列表最多 40 条、单会话加载 200 条消息，未做分页与重命名/删除。
3. 流式解析忽略单条坏事件；部分服务商不返回 usage 时 token 计为 0。
4. 浅色主题与 reduced-motion 下的对话页未逐项复核（留 P8）。
5. 来源卡反向高亮已按「同一会话多消息」场景验证；跨会话历史消息未单独覆盖。

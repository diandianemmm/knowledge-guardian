# Knowledge Guardian 2.0 UI 升级 · 改动文件清单

升级基线：`knowledge-guardian-1.0.0.zip`（2026-12-14）。本次以 1.0.0 的源码目录为基线逐文件比对 MD5 得出，不含 `.env`、`dev.db`、`node_modules`、`.next`、`storage`。

- 修改文件：**32 个源码/配置文件**
- 新增文件：**3 个源码文件** + 4 张新截图
- 删除文件：**0 个**
- 数据库结构：**未改动**（迁移目录未动，`prisma/schema.prisma` 未修改）
- API 路由：**未新增、未删除、未改路径**（仅随全局换色改动了两处响应外的样式无关代码，接口契约不变）

## 一、设计系统（3 个文件）

| 文件 | 改动 |
| --- | --- |
| `tailwind.config.ts` | 新增 2.0 色板 token（`app.bg/sidebar/main/card/hover`、`accent`、`accent.violet`、`ink.1-3`、`state.ok/warn/err`）、`borderRadius` 五级（16/12/9/9/6）、6 组 keyframes（fadeUp/fadeIn/slideIn/shimmer/spinSlow/breathe/floaty） |
| `src/app/globals.css` | 全篇重写：`:root` 变量、`.panel/.panel-lg/.panel-hover/.glass`、字号阶梯（`.page-title` 28 / `.section-title` 20 / `.card-title` 15 / `.body-text` 14 / `.helper` 12）、`.field`（9px 圆角、focus ring）、自绘 `select` 箭头、`.nav-item` 3px 指示条、`.chip/.kbd/.table/.skeleton/.page-enter`、markdown 正文样式、`prefers-reduced-motion` |
| `src/app/layout.tsx` | 引入 2.0 全局变量与字体栈，主题色 `#080B12` |

## 二、全局框架（3 个文件）

| 文件 | 改动 |
| --- | --- |
| `src/components/shell/nav-config.ts` | 版本号 `2.0.0`；四组导航（工作空间 5 项 / 知识组织 1 项 / AI 智能中心 2 项 / 系统管理 2 项）；`findNav` 改为「精确匹配优先 + href 长度倒序前缀匹配」，保证 `/ai/models` 命中模型管理 |
| `src/components/shell/app-shell.tsx` | 248px / 72px 可折叠侧栏（`localStorage: kg_sidebar_collapsed`）；64px 顶栏（面包屑、⌘K 搜索、快速新建、审计铃铛、用户菜单）；侧栏底部真实系统状态（已连接模型数）；移动端 268px 抽屉；主内容 `max-w-[1520px]` + `page-enter` 过渡；保留 `CommandPalette` 与 `Bunny` |
| `src/components/shell/command-palette.tsx` | 跟随新 token 换色与圆角，交互逻辑未改 |

## 三、页面级改造

| 文件 | 改动 |
| --- | --- |
| `src/app/(app)/dashboard/page.tsx` | 重写为「AI 驾驶舱」：5 个真实 KPI、14 天新增知识 SVG 面积图（无数据时真实空态）、系统状态 5 行（数据库延迟/模型连接/文件存储/活跃会话/分类标签）、四列最近列表；全部数据来自 Prisma 实时查询，无假数据 |
| `src/app/(app)/knowledge/page.tsx` | 新增 `layout=cards\|list` 参数解析并下传；`page-title` 标题；其余查询逻辑不变 |
| `src/components/knowledge/knowledge-workspace.tsx` | 新增视图切换（卡片/列表，`aria-pressed`）、列表行布局（复选、类型图标、分类、字数、时间、收藏/编辑/删除）、标题改用 28px 阶梯；原有筛选、批量、分页、回收站逻辑保留 |
| `src/app/(app)/memories/page.tsx` | 新增状态筛选参数与聚合：`groupBy(status)`、待确认数、近 7 天新增、已用分类数，并给每条记忆附带同分类知识数 |
| `src/components/memories/memory-workspace.tsx` | 重写为「记忆中心」：5 张统计卡、状态 Tab、380ms 防抖搜索、三列记忆卡（状态/来源徽标、重要度 5 段条、同分类知识关联数）、AI 辅助新增强调待确认；弹窗字段与 PATCH/DELETE 行为不变 |
| `src/components/links/links-workspace.tsx` | 跟随新 token 换色与圆角（未做结构性重排，见未完成事项） |
| `src/components/taxonomy/taxonomy-workspace.tsx` | 换色 + 圆角 + 卡片层级 |
| `src/components/graph/graph-canvas.tsx` | 换色 + 画布/侧栏容器调整（未做全屏重构） |
| `src/app/(app)/audit/page.tsx` | 换色 + 表格/详情样式对齐（未加统计头，见未完成事项） |
| `src/components/settings/settings-workspace.tsx` | 换色 + 分组卡片（未加左侧锚点导航） |
| `src/components/knowledge/knowledge-editor.tsx` | 换色 + 编辑器排版对齐 |
| `src/components/bunny.tsx` | 保留独立桌宠身份与轻量浮层，仅调色；未改造成聊天机器人 |
| `src/components/brand.tsx` | Logo 渐变改为 `#6366F1 → #22C55E → #8B5CF6`，品牌字标排版 |
| `src/app/login/page.tsx`、`src/app/register/page.tsx`、`src/components/auth/auth-form.tsx` | 登录/注册页 2.0 视觉（左侧品牌叙事 + 右侧表单），认证逻辑未改 |

## 四、新增（3 个源码文件）

| 文件 | 说明 |
| --- | --- |
| `src/app/(app)/ai/models/page.tsx` | 模型管理独立路由（服务端读取模型与默认设置） |
| `src/components/ai/model-manager.tsx` | 4 个真实 KPI + 模型卡（provider/model、baseUrl、密钥末四位脱敏、用途、温度、最近校验、失败原因）+ 连接测试 / 设为默认 / 删除 / 新建编辑弹窗，全部调用既有 `/api/models*` |
| `src/components/ui/drawer.tsx` | 通用右侧 Drawer（Esc 关闭、滚动锁定、遮罩、slideIn）；已落地但详情页尚未接入，见未完成事项 |

## 五、其他

| 文件 | 改动 |
| --- | --- |
| `src/components/ui/{button,card,dialog,feedback,toast}.tsx` | 圆角/色板/尺寸对齐 2.0，props 与行为不变 |
| `src/lib/constants.ts` | 颜色常量随 2.0 色板更新（含分类默认色） |
| `src/app/api/{categories,tags}/route.ts`、`src/app/api/auth/register/route.ts` | 仅默认颜色常量与响应字段取色调整，未改接口结构 |
| `scripts/responsive-check.mjs` | 页面清单加入 `/ai/models`（7 档 × 10 页） |
| `scripts/screenshots.mjs` | 桌面/手机清单加入 `/ai/models`（18 张） |
| `docs/screenshots/*` | 17 张旧图重拍 + 新增 `desktop-ai-models`、`mobile-ai-models`、`desktop-knowledge-list`、`mobile-knowledge-list` |
| `test-results/{smoke,responsive}-report.json` | 本轮实测输出 |

## 六、2.0.1 安全修复（P0：模型地址 SSRF，2026-12-15）

| 文件 | 改动 |
| --- | --- |
| `src/lib/outbound.ts`（新增） | 出口安全层：`normalizeModelBaseUrl`（协议/凭据/查询串）、`assertModelEndpoint`（主机名黑名单 + IP 私网判定 + 域名全量解析判定 + 返回固定地址）、`postJsonToModel`（原生 http/https，`lookup` 固定到校验 IP，不跟随 3xx，响应上限 1 MiB，超时 504） |
| `src/lib/ssrf.ts` | `isPrivateAddress` 改为导出并补齐保留网段（192.0.0/24、192.0.2/24、198.18/15、198.51.100/24、203.0.113/24、fec0::/10、2001:db8::/32、64:ff9b::/96） |
| `src/app/api/models/route.ts` | 创建模型前 `assertModelEndpoint`，内网地址返回 400 |
| `src/app/api/models/[id]/route.ts` | PATCH 改地址同样校验，防止绕过 |
| `src/app/api/models/[id]/test/route.ts` | 请求前再校验一次，拦住修复前入库的内网地址 |
| `src/lib/ai.ts` | `chatComplete` 改用 `postJsonToModel`（连接测试 / RAG / 摘要共用），移除裸 `fetch` 与 AbortController |
| `scripts/smoke-test.mjs` | 新增 6 项 P0 用例（回环 IPv4/IPv6、云元数据、localhost、10/8、PATCH 绕过），冒烟用例的模型地址改为公网域名 |
| `scripts/verify-model-ssrf.mjs`（新增） | 4 项验证：直接改库模拟历史内网地址 → 请求阶段 400 且未发请求 → 恢复原值 |
| `src/components/shell/nav-config.ts`、`package.json` | 版本号 2.0.1 |
| `docs/{测试报告,已知限制,功能完成清单,UI升级未完成事项,UI升级改动清单}.md`、`README.md` | 记录修复与实测，未覆盖项如实保留 |

## 七、2.0.2 安全修复（P1：链接抓取 DNS 重绑定，2026-12-15）

| 文件 | 改动 |
| --- | --- |
| `src/lib/ip.ts`（新增） | 内网/保留地址判定集中到一处：`isPrivateAddress` / `stripBrackets` / `ipFamily`，链接抓取与模型出口共用，避免两套规则漂移 |
| `src/lib/outbound.ts` | 重构为通用出口层：`EndpointPolicy`（allowPrivate + label）、`resolveEndpoint`（每次请求前重新解析并全量校验）、`requestPinned`（GET/POST，`lookup` 固定到校验过的 IP，超时、响应上限、3xx 原样返回）、`postJsonToModel`（拒绝 3xx）、`assertModelEndpoint`（兼容旧调用） |
| `src/lib/ssrf.ts` | `fetchPageMeta` 改为逐跳 `requestPinned`（含重定向目标），删除「先校验再 fetch」两段式；`readLimited(Response)` 换成缓冲解码 `decodeHtml`，保留 charset 探测与 UTF-8 回退；`assertPublicUrl` 保留为落库前快速校验 |
| `scripts/verify-link-ssrf.mjs`（新增） | 7 项验证：4 类内网地址保存即 400、example.com 经固定 IP 通道抓取成功（标题 `Example Domain`）、重定向链 / 跳转内网两项在跳板站点 403 时如实记 SKIP、测试记录清理 |
| `src/components/shell/nav-config.ts`、`package.json` | 版本号 2.0.2 |
| `docs/*.md`、`README.md` | 记录 P1 修复、实测数字与缺口（对抗跳转未复现） |

## 八、2.0.3 交互增强（2026-12-15）

| 文件 | 改动 |
| --- | --- |
| `src/components/ui/input-context-menu.tsx`（新增） | 全局输入框右键菜单：剪切/复制/粘贴/全选/清空，受控组件用原生 setter + input 事件同步，剪贴板失败回退与提示，Esc/外部点击/滚动关闭，↑↓/Enter 键盘操作，视口钳制 |
| `src/app/layout.tsx` | 根布局挂载 `<InputContextMenu />`，全站 input/textarea 生效（含登录、注册页） |
| `src/app/icon.svg`（新增） | 品牌渐变书签图标，作为站点 icon，消除 favicon 404 |
| `scripts/verify-input-menu.mjs`（新增） | 17 项验证：菜单项随选区变化、复制/粘贴/清空、受控状态、键盘与关闭、复选框不劫持、textarea、390 宽度定位、无 404/无控制台报错 |
| `docs/screenshots/{desktop,mobile}-input-menu.png` | 菜单实拍 |
| `src/components/shell/nav-config.ts`、`package.json` | 版本号 2.0.3 |
| `docs/*.md`、`README.md` | 同步实施与实测记录 |

## 九、2.0.4 P2 加固实施（限流 + CSRF，2026-12-15）

| 文件 | 改动 |
| --- | --- |
| `src/lib/rate-rules.ts`（新增） | 14 类配额规则与 key 构造，固定窗口起点；Edge/Node 共用，无 node 依赖 |
| `src/lib/rate-core.ts`（新增） | 进程内固定窗口存储：桶上限 5 万、1 分钟懒清理、超限淘汰；`rateHeaders` / `retryAfterSeconds` |
| `src/lib/guards.ts`（新增） | `enforce(request, scope, ctx)`：429 + `Retry-After` + `X-RateLimit-*` |
| `src/lib/csrf.ts`（新增） | token 生成、常量时间比较、Origin/Referer/Sec-Fetch-Site 同源判定、双提交比对、`CSRF_MODE` |
| `src/lib/api-client.ts`（新增） | `apiFetch` / `apiJson`：自动带 `X-CSRF-Token`，统一 403/429 提示 |
| `src/middleware.ts` | matcher 纳入 `/api`；全局 IP → 写操作（按会话 SHA-256）→ 来源校验 → 双提交 token；`login/register/logout` 免 token 但仍查来源 |
| `src/lib/session.ts` | 签发/轮换 `kg_csrf`（非 HttpOnly、同站点、生产 Secure），登出清除 |
| `src/lib/http.ts` | `ApiError` 增加 `extra`；`fail()` 透传响应头 |
| `src/lib/rate-limit.ts` | 改为兼容转发（旧 3 处调用已迁到 `enforce`） |
| 10 个 API 路由 | 登录/注册/改密迁到 `enforce`；AI 问答、AI 整理、模型测试、导入、导出、上传、搜索各加一行守卫 |
| 5 个组件 | 13 处 `fetch("/api...")` 换成 `apiFetch`（settings 5、knowledge-workspace 4、knowledge-editor 2、ai-workspace 1、app-shell 1） |
| `scripts/smoke-test.mjs` | 自动携带 CSRF 头；新增 8 项 CSRF/限流用例（共 58 项） |
| `scripts/verify-{model,link}-ssrf.mjs` | 登录改为收集全部 Cookie 并带 `X-CSRF-Token` |
| `src/components/shell/nav-config.ts`、`package.json` | 版本号 2.0.4 |
| `docs/*.md`、`README.md` | 记录实施、实测数字与未覆盖项 |

## 十、2.0.5 AI 并发上限（2026-12-15）

| 文件 | 改动 |
| --- | --- |
| `src/lib/concurrency.ts`（新增） | 租约式信号量：`acquireSlot` / `release` / `activeSlots` / `resetSlots`；TTL 到期自动回收，异常中断不永久占名额 |
| `src/lib/guards.ts` | 新增 `AI_CONCURRENCY_LIMIT`（默认 2）与 `withAiConcurrency(userId, run)`；429 带 `Retry-After`、`X-Concurrency-Limit` |
| `src/app/api/ai/chat/route.ts` | 重写处理链并包住并发闸门（含降级路径） |
| `src/app/api/ai/enrich/route.ts` | 摘要 / 关键词两处模型调用包闸门 |
| `src/app/api/models/[id]/test/route.ts` | `chatComplete` 包闸门；提取 `provider` 常量修复闭包内类型收窄丢失（TS18047） |
| `scripts/smoke-test.mjs` | 新增并发用例（6 并发 → 200≤2、429≥1、`X-Concurrency-Limit=2`），共 59 项 |
| `src/components/shell/nav-config.ts`、`package.json` | 版本号 2.0.5 |
| `docs/*.md`、`README.md` | 同步实施与实测 |

## 十一、2.0.6 助手形象可切换（2026-12-15）

| 文件 | 改动 |
| --- | --- |
| `public/pets/*.png`（新增 10 个文件） | 5 个形象的正面透明图（460px）+ 160px 缩略图；由用户提供的三视图去白底、切正面、裁边生成，`public/pets` 共 1.7 MB |
| `src/components/bunny.tsx` | 重写为可切换形象的桌宠：5 形象 + 3 档尺寸、右键菜单与悬停菜单、拖拽与回位、点击气泡、暂停、`prefers-reduced-motion` 关闭浮动；`localStorage` 保存 `kg_pet_style` / `kg_pet_size`；仍不接收输入、不调用 AI |
| `scripts/verify-pet-switch.mjs`（新增） | 14 项验证：渲染、图片加载、5 个形象、缩略图、切换与持久化、刷新保持、尺寸、右键菜单、Esc、390 无溢出、无 404/无控制台报错 |
| `docs/screenshots/{desktop-pet-switch,mobile-pet}.png` | 形象切换菜单与移动端实拍 |
| `src/components/shell/nav-config.ts`、`package.json` | 版本号 2.0.6 |
| `docs/*.md`、`README.md` | 同步实施与实测 |

## 十二、2.0.7 审查 P0 加固（2026-12-15）

| 文件 | 改动 |
| --- | --- |
| `src/lib/body-limit.ts`（新增） | `PayloadTooLargeError`、`assertContentLength`（先看长度即拒）、`readBodyLimited`（流式计数上限），`JSON_BODY_LIMIT_BYTES` 默认 2 MB |
| `src/lib/file-signature.ts`（新增） | `detectSignature`（PDF/PNG/JPEG/WEBP/ZIP/文本）、`assertDeclaredMatches`（声明与内容不一致 415） |
| `src/lib/client-ip.ts`（新增） | 可信代理策略：默认忽略转发头；`TRUST_PROXY_HEADERS` + `TRUSTED_PROXY_HOPS` 从右取可信对端；纯字符串 IP 校验（Edge 兼容，首版用 `node:net` 导致构建失败已修） |
| `src/lib/http.ts` | `readJson()` 改为 `readBodyLimited` + 上限 2 MB，超限 413 |
| `src/app/api/files/route.ts` | 解析 multipart 前按 `Content-Length` 拒绝；写入前做文件头鉴定 |
| `src/app/api/files/[id]/route.ts` | inline 仅限图片；非图片一律 `attachment`；新增 `X-Download-Options: noopen` |
| `src/lib/guards.ts`、`src/middleware.ts`、`src/lib/session.ts` | 客户端 IP 统一走 `resolveClientIp` / `clientIpKey` |
| `scripts/verify-hardening.mjs`（新增） | 10 项验证：413、415×3、正常上传×2、inline/attachment、`noopen`、伪造 XFF 不影响业务 |
| `src/components/shell/nav-config.ts`、`package.json` | 版本号 2.0.7 |
| `docs/*.md`、`README.md` | 记录修复、实测与未覆盖项 |

## 十三、2.1.0 · 3.0 检索地基（2026-12-15）

| 文件 | 改动 |
| --- | --- |
| `prisma/schema.prisma` + 迁移 `20261215151842_retrieval_chunks` | 新增 `KnowledgeChunk`、`ChunkEmbedding`、`IndexingTask`；纯加表，旧数据不动 |
| `src/lib/chunker.ts`（新增） | Markdown 标题分节 → 段落 → 句切；900 字/块、120 字重叠、短块合并 |
| `src/lib/embedding.ts`（新增） | Embedding 提供方解析（用户 embedding 模型 / `OPENAI_EMBEDDING_*` / `EMBEDDING_PROVIDER=hash`）；远端 `/embeddings` 走 SSRF 出口；哈希向量确定性实现 |
| `src/lib/vector-store.ts`（新增） | float32 BLOB 打包/解包、余弦、RRF |
| `src/lib/indexer.ts`（新增） | 单篇索引、批量重建（20 篇/次）、首次检索自动索引、状态查询、清空 |
| `src/lib/retrieval.ts`（新增） | 关键词路（分块）+ 向量路（余弦）+ RRF 融合；同文档去重；`mode` 如实返回 |
| `src/lib/ai.ts` | 知识通道由"文档 contains + take 60"改为混合检索；返回值增加 `retrieval` |
| `src/app/api/ai/index/route.ts`（新增） | GET 状态；POST rebuild / index / clear，写审计与 AI 并发闸门 |
| `src/app/api/ai/retrieve/route.ts`（新增） | 检索调试接口（返回片段、双路排名、模式） |
| `src/components/ai/ai-workspace.tsx` | 回答区显示"检索方式：混合/向量/关键词 + 提供方" |
| `scripts/verify-retrieval.mjs`（新增） | 10 项（混合）/ 3 项（降级）验证 |
| `package.json`、`nav-config.ts` | 版本 2.1.0 |

## 十四、2.1.1 · 3.0 基础架构（2026-12-15）

| 文件 | 改动 |
| --- | --- |
| `src/lib/core/config.ts`（新增） | 环境变量集中读取（体积/代理/并发/Embedding/CSRF），数值带上下界 |
| `src/lib/core/logger.ts`（新增） | 单行 JSON 日志 + `errorFields()`（错误名/消息/stack 首行） |
| `src/lib/core/validate.ts`（新增） | `parseJson(request, schema)`：zod 校验 → 400 + 字段级中文提示，剥离未声明字段 |
| `src/lib/core/tx.ts`（新增） | `withTransaction` 统一 8s 超时与失败日志 |
| `src/lib/http.ts` | 未捕获异常改走 `logger.error("api.unhandled")` |
| `next.config.ts` | 新增 CSP（default/script/style/img/font/connect/object/base-uri/frame-ancestors/form-action） |
| `src/app/api/knowledge/route.ts` | POST 改用 zod schema（标题/类型/正文/标签等） |
| `src/app/api/memories/route.ts` | POST 改用 zod schema（origin 枚举、importance 1–5） |
| `src/app/api/ai/chat|index|retrieve/route.ts` | 全部改用 `parseJson`；action 枚举化、limit 收敛 1–20 |
| `src/lib/embedding.ts` | 改用 `config` 读取 Embedding 开关与端点 |
| `scripts/verify-core.mjs`（新增） | 12 项：CSP、字段提示、类型错误、字段剥离、枚举、清理 |
| `package.json`、`nav-config.ts` | 版本 2.1.1（zod 4.6.7 新增依赖） |

## 十五、2.2.0 · 3.0 记忆生命周期（2026-12-15）

| 文件 | 改动 |
| --- | --- |
| `prisma/schema.prisma` + 迁移 | `Memory` 加 `confidence`/`lastVerifiedAt`/`usageCount`/`sourceType`/`sourceId`；新增 `MemoryUsage`；`status` 扩为四态 |
| `src/lib/memory-distill.ts`（新增） | 知识/文本 → 模型提炼 JSON → 待确认记忆（置信度夹 30–85，写 `AIUsage`） |
| `src/app/api/memories/distill/route.ts`（新增） | 提炼入口：限流 + AI 并发闸门 + 审计 |
| `src/app/api/memories/route.ts` | 创建 ai_assisted → pending/55；status 参数白名单 |
| `src/app/api/memories/[id]/route.ts` | 四态 PATCH；确认写 `lastVerifiedAt`、拒绝置 `rejected` |
| `src/lib/ai.ts` | 记忆检索只取 active+confirmed；问答后写 `MemoryUsage` 并累加 `usageCount` |
| `src/lib/constants.ts` | 状态文案补 pending/rejected |
| `src/components/memories/memory-workspace.tsx` | 新增"已拒绝"筛选、拒绝按钮、置信度/使用次数 |
| `scripts/verify-memory.mjs`（新增） | 18 项生命周期用例 |
| `scripts/smoke-test.mjs` | 修正过期断言（pending 不在默认 active 列表） |

## 十六、2.3.0 · 3.0 文档抽取与附件索引（2026-12-16）

| 文件 | 改动 |
| --- | --- |
| `prisma/schema.prisma` + 迁移 `file_extraction` | `FileAsset` 加 `extractStatus/extractedKnowledgeId/extractError/extractedAt` |
| `src/lib/extract.ts`（新增） | PDF(unpdf)/DOCX(mammoth)/XLSX(SheetJS)/PPTX(JSZip)/TXT-GBK 文本抽取；20 万字上限；空文本不伪造 |
| `src/app/api/files/[id]/extract/route.ts`（新增） | 抽取 → 生成/更新 `excerpt` 知识（带版本）→ `derived_from` 关系 → 分块+向量 → 回写状态+审计 |
| `src/components/knowledge/knowledge-editor.tsx` | 附件行新增「提取文本」按钮（仅可抽取类型），成功提示字数/分块并刷新 |
| `next.config.ts` | `serverExternalPackages` 外部化 unpdf/mammoth/xlsx/jszip |
| `scripts/verify-extract.mjs`（新增） | 13 项：DOCX/TXT 抽取、检索命中、图片 400、重复抽取幂等、清理 |
| `package.json`、`nav-config.ts` | 版本 2.3.0（新增 unpdf/mammoth/xlsx/jszip） |

## 十七、2.4.0 · 3.0 UI 收口（2026-12-16）

| 文件 | 改动 |
| --- | --- |
| `src/components/knowledge/knowledge-workspace.tsx` | 新增 `preview` 状态、卡片/列表「快速预览」按钮、Drawer（类型/字数/标签/正文、截断提示、完整页入口） |
| `src/components/links/links-workspace.tsx` | 新增 `view` 状态与列表/卡片切换（默认列表），行内操作沿用收藏/编辑/删除 |
| `src/app/(app)/audit/page.tsx` | 新增四指标卡、高频操作 Top5（groupBy）、按日期分组的表格与移动端卡片 |
| `src/components/settings/settings-workspace.tsx` | 新增分区锚点导航；为外观/Bunny 分区补 id，各分区加 `scroll-mt-24` |
| `src/components/graph/graph-canvas.tsx` | 新增 `shellRef`/`fullscreen`/`toggleFullscreen`，工具栏「全屏画布」按钮与全屏尺寸切换 |
| `scripts/verify-ui-p7.mjs`（新增） | 13 项真实浏览器用例（抽屉、列表、审计、锚点、全屏） |
| `package.json`、`nav-config.ts` | 版本 2.4.0 |

## 十八、2.5.0 · 浅色主题（2026-12-16）

| 文件 | 改动 |
| --- | --- |
| `src/app/globals.css` | 新增 `[data-theme="light"]` token（背景/卡片/边框/文字/`color-scheme`）、panel 阴影与滚动条调整、硬编码色兼容层（text/border/bg 三类，含 slate 半透明族） |
| `src/components/shell/theme-bridge.tsx`（新增） | `ThemeBridge` 写入 `<html data-theme>` 与 `theme-color`；`applyTheme` 供设置页立即生效；同步 `localStorage.kg_theme` |
| `src/app/layout.tsx` | 首屏前内联脚本读取 `kg_theme`，避免浅色刷新闪深色 |
| `src/app/(app)/layout.tsx` | 从 `UserSetting.theme` 传入 `ThemeBridge` |
| `src/components/settings/settings-workspace.tsx` | 「深色主题」改为「界面主题」，新增「浅色」；保存成功后立即 `applyTheme` + 写 localStorage |
| `src/app/api/settings/route.ts` | `theme` 白名单放行 `light` |
| `src/lib/csrf.ts` | 同源判定改用 `Host` 头（修复 127.0.0.1/localhost 别名导致 403） |
| `scripts/verify-theme.mjs`（新增） | 15 项：切换、颜色、对比度、刷新保持、5 页浅色渲染、手机溢出、切回深色 |
| `docs/screenshots` | 新增桌面浅色驾驶舱、手机浅色知识库截图 |

## 十九、2.6.0 · 右侧上下文面板（2026-12-16）

| 文件 | 改动 |
| --- | --- |
| `src/components/shell/context-panel.tsx`（新增） | `ContextPanel`（≥1280px、可收起 56px、localStorage 持久化）、`ContextSection`、`ContextStat` |
| `src/app/(app)/knowledge/[id]/page.tsx` | 详情页左右布局；右侧显示类型/分类/字数/版本/附件/标签/关联知识/时间；新增 `KnowledgeRelation` 查询与关联标题解析 |
| `src/app/(app)/dashboard/page.tsx` | 驾驶舱左右布局；右侧显示待确认记忆、分块与向量数、最近 5 条审计、快捷入口；新增 3 个真实计数查询 |
| `scripts/verify-context-panel.mjs`（新增） | 18 项：面板可见与宽度、四个分区、收起/刷新保持/展开、驾驶舱真实数字、1024 隐藏 |
| `docs/screenshots` | 新增 `desktop-context-panel.png` |
| `package.json`、`nav-config.ts` | 版本 2.6.0 |

## 二十、2.7.0 · 移动端底部导航（2026-12-16）

| 文件 | 改动 |
| --- | --- |
| `src/components/shell/mobile-tabbar.tsx`（新增） | <768px 固定底栏：驾驶舱/知识/AI/记忆 +「更多」；`aria-current` 高亮、`safe-area-inset-bottom` 留白 |
| `src/components/shell/app-shell.tsx` | 挂载 `MobileTabbar`（「更多」打开抽屉）；顶栏菜单按钮改为 768–1023px 才显示；主内容底部留白 `pb-28 md:pb-24` |
| `src/components/bunny.tsx` | 桌宠 `max-md:bottom-[76px]`，避免压住底栏「更多」按钮 |
| `scripts/verify-mobile-tabbar.mjs`（新增） | 18 项：390 显示/高亮/跳转/抽屉、900 与 1440 断点隐藏 |
| `docs/screenshots` | 新增 `mobile-tabbar.png` |
| `package.json`、`nav-config.ts` | 版本 2.7.0 |
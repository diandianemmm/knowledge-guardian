# 知识管家 · Knowledge Guardian

个人知识操作系统（Personal Knowledge OS）：把分散的网页、文档、笔记与长期记忆收集进来，组织成可检索、可关联、可被 AI 理解的知识资产。

所有数据写入你自己的数据库；所有统计、状态、AI 结果都来自真实执行，不使用演示数据冒充业务。

- 桌面端与手机端截图：`docs/screenshots/`
- 全量功能与实现状态：`docs/功能完成清单.md`
- 已知限制与偏差说明：`docs/已知限制.md`
- 测试报告（59 项端到端 + 各阶段专项验证）：`docs/测试报告.md`
- 3.0 全量回归报告：`docs/3.0-REGRESSION-REPORT.md`
- 3.0.0 发布说明：`docs/RELEASE-3.0.0.md`
- 3.1 设计系统（token / 组件 / 动效）：`docs/DESIGN-SYSTEM-3.1.md`
- 3.1 视觉升级逐页对照：`docs/VISUAL-UPGRADE-3.1.md`
- 3.1 文件变更清单：`docs/FILE-CHANGES-3.1.md`
- 3.1 测试报告与未完成项：`docs/TEST-REPORT-3.1.md`
- 3.1 截图（14 页 × 5 档，70 张）：`docs/screenshots-3.1/`
- 3.2 设计系统 / 视觉增量 / 文件变更 / 测试报告：`docs/DESIGN-SYSTEM-3.2.md`、`docs/VISUAL-UPGRADE-3.2.md`、`docs/FILE-CHANGES-3.2.md`、`docs/TEST-REPORT-3.2.md`
- 3.2 截图（14 页 × 5 档，70 张）：`docs/screenshots-3.2/`
- 逐帧图集生成规范（Bunny）：`docs/BUNNY-FRAME-SPEC.md`
- 更新日志：`CHANGELOG.md`

**3.2.0 版本要点（相对 3.1.0 · Evidence & Completion）**

- 数据与账户：版本回滚/物理删除/完整数据包/注销；邮箱验证、找回密码、可选 TOTP 2FA。
- 规模与性能：图谱 500 节点 + 簇折叠、cursor 分页、驾驶舱 30s 缓存、LIKE 1.5s 闸门。
- AI 深化：大纲/翻译/建议标签（确认前不写回）；通知中心（6 个真实触发点）；命令面板时间筛选。
- Bunny：5 角色 × 11 动作 55 张图集；点击互动/双击挥手/拖拽摆动/随机眨眼/打盹/动作菜单。
- 工程：共享限流（数据库）、vitest 87 用例、CI 工作流、每日备份、PG 静态审计（blocked，需先替换 FTS5）。
- 证据：23 项回归全绿（`docs/TEST-REPORT-3.2.md`），矩阵 70/70 无溢出（`docs/screenshots-3.2/`）。

**3.1.0 版本要点（相对 3.0.2 · Visual MAX）**

- 设计系统：token 唯一真源（surface/accent/e1–e3/dur/ease），dialog/drawer/toast/button 统一八态。
- 页面：Shell 折叠 220ms、页面切换 180ms；Dashboard、AI 对话、知识库与阅读器、图谱与记忆、六个次级页逐页收口。
- 体验：应用级骨架与错误边界、11 个需登录页浅色对比度达标（标题 17.85 / 次级 7.58）、reduced-motion 生效、裸 hex 254 → 204。
- 证据：`docs/TEST-REPORT-3.1.md` 与 `docs/screenshots-3.1/`（14 页 × 5 档）。

**3.0.0 版本要点（相对 2.0.7）**

- 检索：FTS5 trigram + bm25 + 向量 RRF 混合，搜索历史/建议/高亮/过滤，模式如实返回。
- 治理：记忆 pending/confidence/使用记录；知识关系确认态（AI 候选必须确认）；文档抽取与 derived_from。
- 体验：浅色主题、右侧上下文面板、移动端底栏、5 形象桌宠、快速预览 Drawer、图谱全屏与路径探索。
- 安全与数据：提示词注入隔离、`db:backup`/`db:restore`（SHA-256 + 行数核对）、旧库迁移演练。
- 性能：1 万条知识搜索 P95 **43ms**、cursor 分页、`KnowledgeTag.knowledgeId` 索引。
- 验证：20 个脚本全量回归通过（`docs/3.0-REGRESSION-REPORT.md`）。


---

## 一、技术栈

| 层 | 实现 |
| --- | --- |
| 前端 | Next.js 15（App Router）+ React 19 + TypeScript + Tailwind CSS 3 |
| UI | 自建原子组件（Button / Dialog / Toast / Card / Badge / EmptyState / Skeleton），深色玻璃质感设计系统 |
| 后端 | Next.js Route Handlers + 模块化业务层（`src/lib`） |
| 数据库 | Prisma ORM 6 + SQLite（本地默认）/ PostgreSQL（可选，见 `docs/部署教程.md`） |
| 认证 | 自建会话：bcrypt 密码哈希 + `Session` 表 + HttpOnly Cookie（30 天，可主动失效） |
| AI | OpenAI Chat Completions 兼容适配器，多服务商、多模型、连接测试、RAG 检索 + 来源引用 |
| 检索 | SQLite FTS5（trigram + bm25）与向量路 RRF 融合；不足 3 字或 FTS 不可用时如实降级 LIKE；Embedding 未配置时标注「关键词检索」 |
| 文件 | 本地存储 `storage/uploads`，MIME 白名单 + 体积上限 + 鉴权下载 |

### 与原始提示词的偏差（均已核实并记录）

1. **PostgreSQL → SQLite（本地默认）**：本机未安装 PostgreSQL 与 Docker。Schema 与查询全部使用 Prisma，切换到 PostgreSQL 只需改 `provider` 并重建迁移；`docker-compose.yml` 已提供 Postgres 服务与切换说明。原因与步骤见 `docs/已知限制.md`。
2. **shadcn/ui → 自建原子组件**：避免依赖 CLI 生成器与大量未使用组件，组件 API 与视觉规范保持同一设计语言。
3. **Auth.js → 自建会话**：为保证 `Session` 实体真实落库、会话可审计可失效，采用 bcrypt + Session 表 + HttpOnly Cookie 的等价实现，接口语义与权限校验保持一致。
4. **Framer Motion → CSS 动画**：动效（呼吸、浮动、淡入、骨架屏）用 CSS/`prefers-reduced-motion` 实现，避免引入不稳定依赖。
5. **向量检索**：向量路已实现（OpenAI 兼容 Embedding 或本地 hash）；本机未配置远端 Embedding，语义质量待实测，未配置时搜索与问答如实降级并在界面标注。

---

## 二、快速开始（3 分钟）

环境：Node.js ≥ 20（实测 22.22），npm ≥ 10。

```bash
# 1. 安装依赖
npm install

# 2. 生成环境变量（复制模板并写入随机加密密钥）
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
#   把输出的 64 位十六进制填入 .env 的 ENCRYPTION_KEY

# 3. 初始化数据库（执行已有迁移，生成 prisma/dev.db）
npm run db:migrate

# 4. 启动
npm run dev        # 开发模式：http://localhost:3100
# 或
npm run build && npm run start
```

首次访问 `http://localhost:3100` 会跳转到登录页，点击「立即注册」创建账户即可。

### 可选：写入演示数据（用于截图与功能体验）

```bash
node scripts/seed-demo.mjs
# 演示账户：demo@kg.local / DemoKnowledge#2026
```

演示数据是真实写入数据库的记录（6 条知识、3 个链接、3 条记忆），可在你的数据库中自由删除。

---

## 三、核心功能

### 1. 智能驾驶舱

- 六项真实统计：知识总量、网页链接、文档/图片、长期记忆、收藏、近 7 天新增。
- 最近编辑的知识 / 最近添加的链接 / 最近操作（审计）/ 长期记忆。
- AI 智能核心：能量环与呼吸动画，**状态完全取决于模型连接测试的真实结果**（`0/0` 表示尚未配置模型）。
- 快捷操作直达真实界面：添加知识、保存链接、新建记忆、知识问答、回收站、审计中心。

### 2. 知识库

- 九类知识：笔记、Markdown、普通文本、网页链接、PDF、图片、Office 文档、摘录、自定义类型。
- Markdown 编辑器：编辑 / 预览双视图，安全渲染（先转义再按白名单重建标签，防 XSS）。
- 标题、类型、分类、标签、摘要、来源、来源链接。
- 自动保存（1.2 秒防抖）+ 手动保存；内容或标题变化自动生成版本历史（可查看 v1…vN）。
- 收藏、归档、删除（进回收站，可恢复）、批量收藏/归档/删除/恢复。
- 筛选：关键词、类型、分类、标签、收藏、归档、回收站；排序：最近更新/创建/标题；分页。
- 附件上传并关联知识（PDF/图片/MD/TXT/DOCX/XLSX/PPTX，单文件 ≤10MB，鉴权下载）。

### 3. 链接收集

- 服务端抓取标题、描述、预览图、域名；抓取失败可手动补充（真实错误原因会显示）。
- SSRF 防护：仅 http/https；拒绝 localhost、内网域名、内网/保留 IP（含 DNS 解析结果校验）；限制重定向次数、超时、响应体积。
- 重复链接检测（同账户 URL 归一化后唯一）。
- 备注、分类、收藏、搜索、删除。

### 4. 记忆库

- 独立于笔记：保存长期偏好、规则、项目背景与事实；重要度 1-5、分类、来源、状态。
- 来源区分：手动创建 / 知识提炼 / AI 辅助；**AI 辅助记忆保存后标记「待你确认」，确认前不作为长期事实优先引用**。
- 归档/恢复、搜索、删除。

### 5. 分类与标签

- 分类：唯一归属，最多两级，颜色标识，删除后内容保留（解除归属）。
- 标签：多对多横向维度，同名唯一，可编辑颜色、查看使用次数。

### 6. AI 知识引擎

- 多模型管理：任意 OpenAI 兼容服务（API 地址、模型 ID、API Key、用途、温度、max tokens、默认模型）。
- API Key 使用 **AES-256-GCM 加密存储**，接口只返回末四位，永不返回明文。
- 真实连接测试：直接请求模型服务，记录延迟与错误原因并写回模型状态（未验证 / 连接正常 / 连接失败）。
- 知识问答（RAG）：拆词 → 全文检索召回 → 标题/摘要/正文加权打分 → 组装上下文 → 调用模型 → 附来源引用（编号可点击回到原文）。
- 检索与模型解耦：未配置模型或调用失败时，返回**真实检索片段**并明确标注「未经模型生成」，不伪造答案；检索为空时直接说明。
- AI 整理：生成摘要、提取关键词（结果需你点击「采纳并保存」才写入）。
- 会话与消息落库，可在「最近问答」中继续。

### 7. 知识图谱

- 节点：知识、标签、分类、记忆；连线：知识-标签、知识-分类、记忆-分类。
- 只使用真实关联数据；没有关联时显示空状态，不生成虚构关系。
- 支持缩放、平移、按类型过滤、节点搜索、点击查看详情并跳转。

### 8. 全局搜索

- `Ctrl / ⌘ + K` 打开命令面板：实时搜索知识标题/正文/摘要、链接、记忆、标签、分类。
- 搜索历史（本地）、关键词过滤、键盘导航（↑↓ / Enter / Esc）、分组结果。

### 9. Bunny 桌宠

- 原创 SVG 占位形象（兔耳 + 知识书页围巾），透明背景、呼吸/眨眼/浮动动画。
- 可拖动并记住位置（localStorage）、隐藏、暂停动画（降低性能消耗），设置页可恢复。
- **Bunny 是品牌陪伴角色，不是聊天机器人**：仅按固定文案做轻量反馈，不接收输入、不调用 AI。

### 10. 审计中心

- 记录注册、登录（含失败）、资料修改、改密、知识增删改、批量操作、链接、记忆、分类标签、模型配置与测试、AI 调用、文件上传、导入导出、设置修改。
- 字段：操作、对象、时间、结果、摘要、IP、User-Agent；敏感信息（密码、API Key）不进入日志。
- 只读：没有任何修改/删除审计记录的接口。

### 11. 账户与安全

- 注册 / 登录 / 退出 / 修改密码（改密后其他设备会话失效）/ 资料与头像色。
- 所有业务查询强制带 `userId`，后端逐接口鉴权；跨用户读取/修改返回 404。
- 安全响应头（nosniff / DENY / Referrer-Policy / Permissions-Policy）、密码 bcrypt、登录与注册限流、附件 MIME 与体积校验、Markdown 渲染防 XSS。

### 12. 数据导入导出

- 导出：完整备份 JSON、Markdown、知识 CSV（不含 API Key 与会话）。
- 导入：JSON / Markdown / TXT / CSV，先解析预览（条数、重复标题），再选择「跳过 / 覆盖 / 保留两份」写入。

### 13. 设置

- 个人资料、密码与安全、深色主题（两档）、信息密度（舒适/紧凑）、AI 可读取范围（全部/仅收藏）、默认模型。
- Bunny 显示/暂停/重置位置；数据导入导出。

---

## 四、目录结构

```
knowledge-guardian/
├─ prisma/
│  ├─ schema.prisma              # 15 个数据模型
│  ├─ migrations/                # 可执行迁移（init）
│  └─ dev.db                     # 本地数据库（运行后生成，不随包交付）
├─ src/
│  ├─ app/
│  │  ├─ (app)/                  # 登录后的应用外壳与页面
│  │  │  ├─ dashboard/ knowledge/ links/ memories/
│  │  │  ├─ taxonomy/ ai/ graph/ audit/ settings/
│  │  ├─ api/                    # Route Handlers（鉴权 + 校验 + 审计）
│  │  ├─ login/ register/        # 认证页
│  │  ├─ globals.css layout.tsx  # 设计系统与根布局
│  ├─ components/
│  │  ├─ ui/                     # Button/Dialog/Toast/Card/Badge 等原子组件
│  │  ├─ shell/                  # 侧边栏、顶栏、命令面板
│  │  ├─ knowledge/ links/ memories/ taxonomy/ ai/ graph/ settings/
│  │  ├─ bunny.tsx icons.tsx brand.tsx
│  ├─ lib/
│  │  ├─ db.ts crypto.ts session.ts auth.ts audit.ts http.ts
│  │  ├─ ssrf.ts ai.ts markdown.ts rate-limit.ts utils.ts constants.ts
│  └─ middleware.ts              # 未登录页面跳转
├─ scripts/
│  ├─ smoke-test.mjs             # 59 项端到端接口测试
│  ├─ screenshots.mjs            # 桌面/手机截图 + 横向溢出检测
│  └─ seed-demo.mjs              # 可选演示数据
├─ docs/
│  ├─ 安装教程.md 启动教程.md 部署教程.md
│  ├─ 测试报告.md 功能完成清单.md 已知限制.md
│  └─ screenshots/               # 16 张桌面端/手机端截图
├─ docker-compose.yml Dockerfile
├─ .env.example
└─ README.md
```

---

## 五、数据库设计（23 个模型）

`User`、`Session`、`UserSetting`、`Knowledge`、`KnowledgeVersion`、`KnowledgeCategory`、`Tag`、`KnowledgeTag`、`KnowledgeRelation`、`Link`、`Memory`、`AIProvider`、`AIModel`、`AIConversation`、`AIMessage`、`AIUsage`、`FileAsset`、`AuditLog`。

- 全部业务表带 `userId` 外键与级联策略，索引覆盖常用查询（用户+更新时间、类型、分类、状态）。
- 唯一约束：邮箱、会话 token 哈希、`(userId, 分类名, 父级)`、`(userId, 标签名)`、`(userId, URL 哈希)`、`(知识, 版本号)`、`(用户, 来源, 目标, 关系类型)`。
- 知识删除为软删除（`deletedAt`），支持回收站恢复；版本历史随知识级联删除。
- 时间统一 `DateTime`（UTC 存储，界面本地化展示）。

---

## 六、安全清单

| 风险 | 处理 |
| --- | --- |
| 越权访问 | 每个接口 `requireApiUser()` + 查询携带 `userId`；跨用户返回 404 |
| 密码泄露 | bcrypt(10) 哈希；接口与页面均不回传哈希 |
| 会话劫持 | Cookie `HttpOnly` + `SameSite=Lax`，生产 `Secure`；改密后旧会话失效 |
| API Key 泄露 | AES-256-GCM 加密，密钥只在服务端；列表只回末四位 |
| SSRF | 协议白名单、内网/保留地址与 DNS 解析校验、重定向次数/超时/体积限制 |
| XSS | React 默认转义；Markdown 先 HTML 转义再白名单重建；不渲染原始 HTML |
| SQL 注入 | 全部通过 Prisma 参数化查询 |
| CSRF | 会话 Cookie `SameSite=Lax`；写操作仅接受 JSON/FormData，不提供跨站表单入口 |
| 恶意文件 | MIME 白名单 + 10MB 上限 + 随机存储名 + `nosniff` + 鉴权下载 |
| 暴力破解 | 登录/注册/改密按 IP/账户限流 |
| 审计篡改 | 审计接口只读，无修改/删除端点 |

---

## 七、脚本与测试

```bash
npm run build          # prisma generate + next build
npm run start          # 生产模式，端口 3100
npm run db:migrate     # 应用迁移（prisma migrate deploy）
npm run db:backup      # SQLite 一致性备份 + 清单（storage/backups）
npm run db:restore -- storage/backups/<file>.db   # 校验清单后恢复（先备份当前库）
npm run db:migrate:dev # 仅用于尚未引入 FTS5 的旧库；当前库含 FTS5 影子表，会触发 drift，改用 db:migrate
node scripts/smoke-test.mjs        # 59 项端到端测试（需服务已启动）
node scripts/verify-search.mjs     # 25 项搜索验证（FTS5/降级/过滤/历史/建议/高亮）
node scripts/verify-p8.mjs         # 22 项 P8：注入隔离单测 + 迁移演练 + 备份恢复演练
node scripts/perf-seed.mjs         # 为性能账户造 10,000 条样本（需先 db:migrate）
node scripts/verify-perf.mjs       # P9 性能实测（服务需 ALLOW_RATE_LIMIT_BYPASS=true 启动）
node scripts/screenshots.mjs       # 18 张截图（桌面 10 / 手机 8）+ 溢出检测
node scripts/responsive-check.mjs  # 7 档宽度 × 10 页溢出检测（含 /ai/models）
node scripts/verify-model-ssrf.mjs # 4 项模型地址 SSRF 拦截验证（含历史数据）
node scripts/verify-link-ssrf.mjs  # 7 项链接抓取 P1 验证（跳板不可达时如实跳过）
node scripts/verify-input-menu.mjs # 17 项输入框右键菜单验证

npm run lint                        # ESLint（当前 0 error / 13 warning）
node scripts/check-migrations.mjs   # 迁移状态检查 + FTS 影子表提示
node scripts/verify-backups.mjs     # 21 项备份创建/校验/保留/删除
node scripts/verify-memory-lifecycle.mjs # 18 项记忆冲突/合并/过期
node scripts/verify-embedding-version.mjs # 索引版本与 stale（需 EMBEDDING_PROVIDER=hash）
node scripts/verify-index-queue.mjs # 10 项索引队列（入队/单并发/排空）
node scripts/verify-pptx.mjs        # 7 项 PPTX 抽取实测
```

3.0.2 全量回归（2026-12-16）：20+ 脚本全部通过（smoke 59/59，lint 0 error / 13 warning），详见 `docs/RELEASE-3.0.2.md` 与 `test-results/regression-3.0.2/`；3.0.0 的历史性能数据（搜索 P95 43ms / 1 万条）见 `docs/HISTORY.md`。

历史版本实测数据已归档到 `docs/HISTORY.md`；3.0.2 的回归见 `docs/RELEASE-3.0.2.md`；3.1.0 Visual MAX 的逐项验收见 `docs/TEST-REPORT-3.1.md`。

安全相关环境变量：`CSRF_MODE`（`enforce` 默认 / `warn` 只记录 / `off` 关闭）、`ALLOW_RATE_LIMIT_BYPASS=true`（仅本地压测，跳过限流）、`APP_ORIGIN`（额外允许的来源，逗号分隔）、`ALLOW_PRIVATE_MODEL_URL` / `ALLOW_PRIVATE_FETCH`（本地模型与内网抓取开关）。

请求体与代理相关：`JSON_BODY_LIMIT_BYTES`（默认 2 MB）、`MAX_UPLOAD_MB`（默认 10 MB）、`TRUST_PROXY_HEADERS`（默认 `false`；置于可信反向代理之后才可设 `true`）、`TRUSTED_PROXY_HOPS`（默认 1，可信代理跳数）。未开启代理信任时所有请求按 `direct` 计数。

检索（3.0 地基）：知识保存后可在「AI 模型」中配置 `purpose` 含 `embedding` 的模型，或设置 `OPENAI_EMBEDDING_MODEL` + `OPENAI_EMBEDDING_BASE_URL` + `OPENAI_EMBEDDING_API_KEY`。两者都没有时检索自动降级为关键词模式，界面会显示"关键词（未配置 Embedding 模型）"；`EMBEDDING_PROVIDER=hash` 是零配置演示兜底（本地哈希向量，语义能力弱）。`POST /api/ai/index` 触发索引（`{"action":"rebuild"}` / `{"action":"index","knowledgeId":"..."}`），`POST /api/ai/retrieve` 可查看召回片段与双路排名。

---

## 八、部署

本地、Docker、Vercel/自有服务器三种方式见 `docs/部署教程.md`。生产环境必须：

- 设置强随机 `ENCRYPTION_KEY`（更换会导致已存 API Key 无法解密）；
- 使用 PostgreSQL 或持久化卷保存 SQLite 文件；
- 通过 HTTPS 访问（`NODE_ENV=production` 时 Cookie 自动 `Secure`）；
- 只允许可信网络访问 `/api/*`（如需公网开放，建议加反向代理与速率限制）。

---

## 九、产品官网与下载中心（3.2.1 MAX）

站点已从 `/site/*` 迁到根级路由，与应用共用设计令牌；旧链接保留 307 重定向。

| 路由 | 页面 |
| --- | --- |
| `/` | 官网首页（首屏产品预览切换、核心价值、能力、RAG 流程演示、入口） |
| `/features`、`/features/[slug]` | 功能总览 + 7 个模块详情（knowledge-base / ai-assistant / rag-search / knowledge-graph / ai-memory / notifications / security） |
| `/downloads` | 下载中心（网页版、完整源码、本机体验；版本卡片；可复制命令） |
| `/docs` | 文档中心（快速开始 / 安装 / Docker / 环境变量 / 备份恢复 / 故障排查） |
| `/faq`、`/changelog`、`/about` | 常见问题、更新日志、项目说明 |

站内所有外部地址来自 `src/lib/site-config.ts`，未配置即显示「未配置（变量名）」，不生成假按钮：

| 环境变量 | 用途 |
| --- | --- |
| `NEXT_PUBLIC_WEB_APP_URL` | 网页版在线体验地址 |
| `NEXT_PUBLIC_GITHUB_REPO_URL` | GitHub 仓库地址 |
| `NEXT_PUBLIC_GITHUB_RELEASES_URL` | 发布包下载地址 |
| `NEXT_PUBLIC_DOCS_URL` | 外部文档站 |
| `NEXT_PUBLIC_PRODUCT_VERSION` | 产品版本（缺省回退 `APP_VERSION`） |
| `NEXT_PUBLIC_SITE_URL` | sitemap / robots 的 base（缺省 `http://localhost:3100`） |
| `NEXT_PUBLIC_RELEASE_FILE` / `NEXT_PUBLIC_RELEASE_SHA256` | 版本卡的文件名与校验值 |
| `NEXT_PUBLIC_LICENSE` | 许可证名称（未确认前显示「待发布方确认」） |

公开变量只放 URL 与非敏感信息，禁止放 API Key、数据库密码或私钥。

验收：`npm run verify:site-max`（73 项）、`node scripts/verify-site-a11y.mjs`、`node scripts/verify-axe.mjs`。
细节见 `docs/PRODUCT-WEBSITE-3.2.1.md`、`docs/DOWNLOAD-CENTER-3.2.1.md`、`docs/UI-UX-QA-3.2.1.md`。

## 十、开源与贡献

- 贡献流程与提交前必跑检查：`CONTRIBUTING.md`
- 安全问题报告方式与现有防护：`SECURITY.md`
- 许可证：**尚未确定**，发布方确认后补 `LICENSE` 并填写 `NEXT_PUBLIC_LICENSE`；在此之前不擅自指定开源协议。
- 公开仓库只放干净源码：不含 `prisma/dev.db`、`.env`、`storage/`、`test-results/` 与个人附件。
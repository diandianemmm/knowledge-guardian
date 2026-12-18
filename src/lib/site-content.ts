import type { SiteFeatureSlug } from "./site-types";

/**
 * 3.2.1 MAX · 官网内容数据（唯一来源）
 *
 * 原则（来自指令 第十六/二十部分）：
 *  - 只写源码里真实存在的能力，未实测的能力标为「边界」而不是卖点；
 *  - 任何外部地址来自 siteConfig（环境变量），不在页面里硬编码；
 *  - 不出现虚构的用户数、访问量、准确率、性能提升百分比。
 */

export const SITE_NAV = [
  { href: "/", label: "首页" },
  { href: "/features", label: "功能" },
  { href: "/downloads", label: "下载" },
  { href: "/docs", label: "文档" },
  { href: "/faq", label: "常见问题" },
  { href: "/changelog", label: "更新日志" },
  { href: "/about", label: "关于" },
] as const;

export type SiteCapability = { title: string; desc: string; icon: "book" | "sparkles" | "search" | "network" | "brain" | "shield" };

export const SITE_CAPABILITIES: SiteCapability[] = [
  {
    icon: "book",
    title: "九类知识资产",
    desc: "笔记 / 文章 / 代码 / 对话 / 文档 / 图片 / 引用 / 灵感 / 摘录统一建模，支持版本、归档与回收站。",
  },
  {
    icon: "search",
    title: "混合检索",
    desc: "FTS5 关键词路与向量余弦路并行召回，RRF 融合排序，命中来源逐条标注。",
  },
  {
    icon: "network",
    title: "知识图谱",
    desc: "节点与连线都来自真实关联，支持簇视图与强度；不生成装饰性假图。",
  },
  {
    icon: "brain",
    title: "长期记忆",
    desc: "记忆条目带来源、状态与置信度，提炼与遗忘需你确认，AI 结果不会自动入库。",
  },
  {
    icon: "sparkles",
    title: "AI 问答",
    desc: "接入你自己的兼容 OpenAI 协议模型，回答带可点击引用；未配置时明确标注规则兜底。",
  },
  {
    icon: "shield",
    title: "本地优先与边界",
    desc: "数据默认在本机 SQLite；账号隔离、CSRF、限流、SSRF 防护在服务端执行。",
  },
];

export type SiteFeature = {
  slug: SiteFeatureSlug;
  name: string;
  icon: "book" | "sparkles" | "search" | "network" | "brain" | "bell" | "shield";
  tagline: string;
  value: string;
  problems: string[];
  scenarios: string[];
  capabilities: string[];
  shot: { src: string; alt: string } | null;
  appHref: string;
  appHrefLabel: string;
  related: SiteFeatureSlug[];
};

export const SITE_FEATURES: SiteFeature[] = [
  {
    slug: "knowledge-base",
    name: "智能知识库",
    icon: "book",
    tagline: "九类内容统一建模，收集之后还能继续组织",
    value:
      "把散落在笔记、网页、文档、对话里的内容收进同一套模型：有类型、有分类、有标签、有版本，删掉也能从回收站取回。",
    problems: ["内容分散在十几个工具里，找不到也串不起来", "复制粘贴成堆，格式与来源丢失", "误删之后无法恢复"],
    scenarios: ["读完一篇文章，存成 Markdown 并打上主题标签", "把项目笔记按分类归档，需要时按标签筛选", "把网页链接存为条目，服务端抓取标题与摘要"],
    capabilities: [
      "九类知识：笔记 / 文章 / 代码 / 对话 / 文档 / 图片 / 引用 / 灵感 / 摘录",
      "分类唯一归属 + 多标签，支持收藏、归档、回收站",
      "版本历史与差异对比，可回看任一版本",
      "JSON 导入导出，包含分类、标签与关联关系",
      "附件上传与解析（PDF / DOCX / XLSX / PPTX / TXT / MD）",
    ],
    shot: { src: "/screens/knowledge.png", alt: "知识库列表真实界面截图" },
    appHref: "/knowledge",
    appHrefLabel: "打开知识库",
    related: ["rag-search", "knowledge-graph"],
  },
  {
    slug: "ai-assistant",
    name: "AI 智能助手",
    icon: "sparkles",
    tagline: "用你自己的模型，回答带来源",
    value:
      "接入任何兼容 OpenAI 协议的模型（含本地推理服务），基于你的知识库回答，引用逐条可点回原文；没有模型时明确显示规则兜底，不伪装成 AI。",
    problems: ["通用助手不知道你的资料", "回答没有出处，无法核对", "模型密钥散落在各工具里"],
    scenarios: ["针对自己的知识库提问，直接看到引用来源", "把长期项目资料交给助手做汇总", "用本地模型处理不便上传的内容"],
    capabilities: [
      "流式回答与多轮会话，会话可保存与改名",
      "引用面板：点击定位到knowledge原文与分块",
      "模型管理：地址、密钥、用途、连通性测试真实发起请求",
      "未配置模型时标注「规则兜底模式（未接入 AI）」",
      "SSRF 防护：内网/回环/云元数据地址在保存与请求时双重拦截",
    ],
    shot: null,
    appHref: "/ai",
    appHrefLabel: "打开 AI 助手",
    related: ["rag-search", "ai-memory"],
  },
  {
    slug: "rag-search",
    name: "RAG 智能检索",
    icon: "search",
    tagline: "关键词与向量两路召回，融合排序且标注来源",
    value:
      "先检索再生成：FTS5 关键词路与向量余弦路并行召回，RRF 融合；每一条结果都标明命中方式，检索不足时如实降级。",
    problems: ["只搜标题找不到正文里的内容", "语义相关但字面不同的内容搜不到", "不知道结果为什么排在这里"],
    scenarios: ["用一句自然语言描述找相关笔记", "按时间范围与类型筛选后检索", "核对某条结论出自哪几篇资料"],
    capabilities: [
      "FTS5（trigram）关键词检索，中文子串可命中",
      "向量检索：按分块余弦取最高分，需配置 Embedding 模型",
      "RRF 融合与来源标注（keyword / vector）",
      "分页 offset/hasMore，候选池上限 4000 并返回 vectorTruncated",
      "PostgreSQL 方言：ILIKE 加权检索（已在真实 PG 19.0 实测）",
    ],
    shot: null,
    appHref: "/dashboard",
    appHrefLabel: "在工作台检索",
    related: ["knowledge-base", "ai-assistant"],
  },
  {
    slug: "knowledge-graph",
    name: "知识图谱",
    icon: "network",
    tagline: "节点与连线都来自真实数据",
    value: "显式关联由你建立，共现关系按标签与引用统计，图谱不做装饰性假图；可以按簇查看结构，也可以回到列表逐条处理。",
    problems: ["知识之间没有联系，形成信息孤岛", "想知道某个主题都和什么相关"],
    scenarios: ["查看某个标签下的知识簇", "为两篇笔记建立关联并在图里看到边", "从节点直接跳到原文"],
    capabilities: [
      "节点来自真实知识与标签，边来自显式关联与共现",
      "簇视图、关联强度、缩放与拖拽",
      "手动建立/删除关联，图谱与列表数据同源",
      "节点详情可直接跳转知识原文",
    ],
    shot: { src: "/screens/graph.png", alt: "知识图谱真实界面截图" },
    appHref: "/graph",
    appHrefLabel: "打开知识图谱",
    related: ["knowledge-base", "ai-memory"],
  },
  {
    slug: "ai-memory",
    name: "长期记忆",
    icon: "brain",
    tagline: "记忆有来源、有生命周期、由你决定去留",
    value: "重要信息可以沉淀成记忆条目，带来源与置信度；提炼、合并、遗忘都由你确认，AI 结果不会偷偷变成长记忆。",
    problems: ["每次对话都要重新交代背景", "AI 记下的内容无法核对来源"],
    scenarios: ["把长期偏好沉淀为记忆，后续问答自动带上", "清理过期记忆，避免上下文膨胀"],
    capabilities: [
      "记忆条目带状态、来源、置信度与使用次数",
      "提炼任务在队列中可见进度，失败有错误摘要",
      "合并与遗忘操作有二次确认",
      "记忆与知识双向可追溯",
    ],
    shot: { src: "/screens/memories.png", alt: "记忆中心真实界面截图" },
    appHref: "/memories",
    appHrefLabel: "打开记忆中心",
    related: ["ai-assistant", "knowledge-graph"],
  },
  {
    slug: "notifications",
    name: "通知与任务状态",
    icon: "bell",
    tagline: "索引、备份、AI 任务的进度都看得见",
    value: "长任务不靠猜：索引进度、队列状态、备份结果、失败原因都在通知中心与任务面板里，失败可以重试。",
    problems: ["点了重建索引之后不知道跑到哪了", "备份失败没有提示，直到需要恢复才发现"],
    scenarios: ["重建索引时查看逐篇进度", "备份完成后确认哈希与行数校验结果"],
    capabilities: [
      "通知中心：未读计数、按类型筛选、点击跳转",
      "索引队列：排队 / 运行 / 完成 / 失败，失败重试一次",
      "备份结果：SHA-256、integrity、逐表行数",
      "操作反馈：成功与失败都有明确文案，不用 toast 假装成功",
    ],
    shot: null,
    appHref: "/dashboard",
    appHrefLabel: "查看通知",
    related: ["security", "ai-memory"],
  },
  {
    slug: "security",
    name: "数据安全",
    icon: "shield",
    tagline: "本地优先，边界写在代码里",
    value: "数据默认只在本机 SQLite；账号隔离、CSRF、限流、SSRF 防护在服务端执行，破坏性操作需要二次确认。",
    problems: ["担心知识内容被上传到第三方", "多用户共用实例时数据串号"],
    scenarios: ["团队共用一个实例，各自只看自己的知识", "把实例放到内网，限制公网访问"],
    capabilities: [
      "账号隔离：所有查询按 userId 过滤",
      "CSRF 双提交令牌 + 登录/接口限流（支持多实例共享）",
      "SSRF 逐跳校验，内网与云元数据地址拦截",
      "密码 scrypt 哈希、TOTP 二次验证、会话管理",
      "审计中心记录敏感操作，可按对象与结果筛选",
      "备份/恢复为破坏性操作，需手动确认",
    ],
    shot: { src: "/screens/settings.png", alt: "设置页真实界面截图" },
    appHref: "/settings",
    appHrefLabel: "打开设置",
    related: ["notifications"],
  },
];

export const SITE_LIMITS = [
  "备份与恢复目前是 SQLite 专属实现（VACUUM INTO + PRAGMA），PostgreSQL 环境需改用 pg_dump，尚未适配。",
  "向量检索为暴力余弦，候选上限 4000；未接入 ANN，超限时返回 vectorTruncated 标记。",
  "索引队列是进程内单并发，多实例部署需要外部队列。",
  "邮箱验证与找回密码在未配置 SMTP 时以开发模式令牌文件交付，界面与文档同时标注。",
  "CI 未在 GitHub 实跑；Safari 真机未测；真实外部模型质量未评测。",
];

export const SITE_RELEASES = [
  {
    version: "3.2.1",
    date: "2026-12-18",
    title: "修实与安全 · 桌宠与官网",
    highlights: [
      "发布包脱敏与回读校验；检索分页与向量候选标记；索引游标续跑",
      "桌宠：14 动作 × 5 角色、能量跨设备同步、气泡设置与情绪引擎",
      "官网、下载中心、文档中心与 GitHub 门户（3.2.1 MAX）",
      "PostgreSQL：方言层 + 真实 PG 19.0 整机 smoke 60/60",
    ],
  },
  {
    version: "3.2.0",
    date: "2026-12-18",
    title: "Evidence & Completion",
    highlights: ["通知中心与命令面板", "索引队列可见与失败重试", "账户安全与会话管理", "备份界面化与保留策略"],
  },
  {
    version: "3.1.0",
    date: "2026-12-17",
    title: "Visual MAX",
    highlights: ["设计系统统一", "主要界面视觉重做", "截图矩阵与视觉回归"],
  },
] as const;

export const SITE_FAQ = [
  { q: "数据存在哪里？会上传吗？", a: "默认存在本机 prisma/dev.db（SQLite）。只有你主动配置了 AI 或 Embedding 模型，相应文本才会发给你配置的那个服务。" },
  { q: "没有 AI 密钥还能用吗？", a: "能。检索、分类、标签、图谱、导入导出、审计都不依赖模型；AI 问答在未配置时显示「规则兜底模式」，不会伪装成 AI 生成。" },
  { q: "支持 PostgreSQL 吗？", a: "支持。提供 PG 建库脚本与检索方言层，已在真实 PostgreSQL 19.0 上跑通整机 smoke 60/60；备份/恢复仍是 SQLite 专属，PG 下需用 pg_dump。" },
  { q: "怎么下载完整项目？", a: "下载中心提供 GitHub Releases 与仓库两个入口；未配置地址时会显示未配置状态与配置变量名，不生成打不开的按钮。" },
  { q: "在线体验地址为什么是空的？", a: "在线体验需要部署方配置 NEXT_PUBLIC_WEB_APP_URL。未配置时官网如实显示未配置，本机可以直接登录使用。" },
  { q: "AI 的回答会直接变成长记忆吗？", a: "不会。AI 生成内容必须经你确认才能进入长期记忆；记忆条目有来源与状态标记，可以提炼、合并与遗忘。" },
  { q: "怎么备份和恢复？", a: "设置页提供备份创建、下载与恢复；命令行等价命令是 npm run db:backup 与 npm run db:restore。恢复会覆盖当前数据库，需二次确认。" },
  { q: "桌宠是聊天机器人吗？", a: "不是。它不接收输入、不调用 AI：点击互动、双击挥手、拖拽有拖拽帧、静置 30 秒打盹，14 种动作由真实交互触发。" },
];

export const DOC_SECTIONS = [
  {
    id: "quick-start",
    title: "快速开始",
    intro: "从零到能登录，大约 5 分钟。需要 Node.js 20+ 与 npm 10+。",
    commands: ["npm install", "cp .env.example .env", "npm run db:migrate", "npm run dev"],
    notes: ["默认端口 3100；首次启动会自动用迁移建库。", "演示数据：node scripts/seed-demo.mjs（需先启动服务）。"],
  },
  {
    id: "install",
    title: "本地安装",
    intro: "从仓库获取源码并本地运行。",
    commands: ["git clone <你的仓库地址>", "cd knowledge-guardian", "npm install", "npx prisma generate", "npm run db:migrate", "npm run build && npm run start -- -p 3100"],
    notes: ["仓库地址未配置时，请用 NEXT_PUBLIC_GITHUB_REPO_URL 接入。", "构建前会执行 prisma generate；切换数据库方言时注意这点。"],
  },
  {
    id: "docker",
    title: "Docker 部署",
    intro: "工程内提供 docker-compose.yml 与 Dockerfile：默认应用 + SQLite；可选 profile 启动 PostgreSQL。",
    commands: ["docker compose up -d --build", "docker compose --profile postgres up -d db"],
    notes: ["本机未安装 Docker，容器化部署未实测（见测试报告）。", "PostgreSQL 需按 docs/PG-3.2.1.md 生成建库脚本并切换 provider。"],
  },
  {
    id: "environment",
    title: "环境变量",
    intro: "全部变量见 .env.example；公开变量只能放 URL，不能放密钥。",
    commands: ["DATABASE_URL=file:./dev.db", "SMTP_URL=（可选）", "NEXT_PUBLIC_WEB_APP_URL=（可选）", "NEXT_PUBLIC_GITHUB_REPO_URL=（可选）"],
    notes: ["模型密钥在应用内配置并加密存储，不放在环境变量里。", "未配置 SMTP 时邮箱令牌落 storage/dev/tokens.log，界面标注开发模式。"],
  },
  {
    id: "backup",
    title: "备份与恢复",
    intro: "备份是一致性快照，恢复是破坏性操作。",
    commands: ["npm run db:backup", "npm run db:backup:daily --keep 14", "npm run db:restore <文件名>"],
    notes: ["备份文件在 storage/backups，含 SHA-256 与逐表行数校验。", "PostgreSQL 环境请用 pg_dump，当前备份实现是 SQLite 专属。"],
  },
  {
    id: "troubleshooting",
    title: "常见问题",
    intro: "启动失败、数据库、AI 连接、检索为空、邮件与上传。",
    commands: [],
    notes: [
      "无法启动：先看端口占用与 .env；npm run db:migrate 是否执行。",
      "AI 连接失败：模型地址需公网可访问，内网地址会被 SSRF 防护拦截。",
      "检索没有结果：确认已完成索引；向量路需要 Embedding 模型。",
      "上传失败：检查文件类型与大小限制；PPTX/PDF 解析依赖服务端能力。",
    ],
  },
] as const;
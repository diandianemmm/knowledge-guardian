/**
 * 演示数据（可选）：为截图与功能演示创建一个独立账户，并写入真实的数据库记录。
 * 不会修改任何已有账户的数据；重复运行会跳过已存在的条目。
 *
 * 用法：node scripts/seed-demo.mjs   （需先启动服务）
 */
const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const EMAIL = process.env.DEMO_EMAIL || "demo@kg.local";
const PASSWORD = process.env.DEMO_PASSWORD || "DemoKnowledge#2026";

function cookieFrom(response) {
  const raw = response.headers.getSetCookie?.() ?? [];
  return raw.map((item) => item.split(";")[0]).join("; ");
}

async function call(pathname, { method = "GET", body, cookie = "" } = {}) {
  const init = { method, headers: {} };
  if (cookie) init.headers.Cookie = cookie;
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(`${BASE}${pathname}`, init);
  const payload = await response.json().catch(() => null);
  return { status: response.status, payload, cookie: cookieFrom(response) };
}

async function main() {
  let login = await call("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PASSWORD } });
  if (login.status !== 200) {
    const register = await call("/api/auth/register", {
      method: "POST",
      body: { email: EMAIL, name: "演示账户", password: PASSWORD },
    });
    if (register.status !== 200 && register.status !== 409) {
      console.error("演示账户创建失败：", register.status, register.payload);
      process.exit(1);
    }
    login = await call("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PASSWORD } });
  }
  if (login.status !== 200) {
    console.error("演示账户登录失败：", login.status, login.payload);
    process.exit(1);
  }
  const cookie = login.cookie;
  console.log("演示账户已登录：", EMAIL);

  const categories = {};
  for (const [name, color] of [
    ["技术研究", "#55C8FF"],
    ["产品设计", "#42E6D0"],
    ["个人成长", "#9B8CFF"],
  ]) {
    const result = await call("/api/categories", { method: "POST", cookie, body: { name, color } });
    if (result.status === 200) categories[name] = result.payload.data.id;
    else {
      const list = await call("/api/categories", { cookie });
      const existing = list.payload?.data?.items?.find((item) => item.name === name);
      if (existing) categories[name] = existing.id;
    }
  }

  for (const name of ["AI", "知识管理", "架构设计", "复盘"]) {
    await call("/api/tags", { method: "POST", cookie, body: { name } });
  }

  const knowledge = [
    {
      title: "AI Agent 架构设计要点",
      type: "markdown",
      category: "技术研究",
      tags: ["AI", "架构设计"],
      summary: "从规划、工具调用到记忆三层拆解 Agent 的工程结构。",
      content: `# AI Agent 架构设计要点

## 三层结构

1. **规划层**：任务拆解、反思与重试策略。
2. **工具层**：统一工具协议，限制单次调用权限与超时。
3. **记忆层**：短期上下文与长期记忆分离，长期记忆必须由用户确认。

## 工程约束

- 所有工具调用需要审计记录；
- 破坏性操作必须二次确认；
- 模型失败时降级为检索结果，不要伪造答案。

> 结论：Agent 的可靠性来自边界设计，而不是模型能力本身。`,
    },
    {
      title: "个人知识管理方法论",
      type: "markdown",
      category: "个人成长",
      tags: ["知识管理"],
      summary: "收集—组织—关联—理解—检索五步闭环。",
      content: `# 个人知识管理方法论

## 五步闭环

- **收集**：只收集未来会复用的信息；
- **组织**：分类做唯一归属，标签做横向维度；
- **关联**：主动建立知识与记忆之间的联系；
- **理解**：用自己的话重写摘要；
- **检索**：以问题为索引，而不是以目录为索引。

## 常见误区

1. 收藏即学会；
2. 分类层级过深；
3. 只存不读。`,
    },
    {
      title: "RAG 检索增强生成笔记",
      type: "text",
      category: "技术研究",
      tags: ["AI", "知识管理"],
      summary: "检索与生成解耦，检索不到就明确说明。",
      content:
        "RAG 的关键不在向量库，而在检索质量。先把查询拆成关键词，再用全文检索召回候选，按标题权重与命中次数排序；没有命中时应当明确告知用户，而不是让模型自由发挥。生成阶段要求模型按编号引用片段，便于回溯。",
    },
    {
      title: "产品需求文档模板",
      type: "excerpt",
      category: "产品设计",
      tags: ["知识管理"],
      summary: "问题、目标、范围、验收四段式结构。",
      content: `背景与问题：当前流程中哪一步最耗时？
目标：用可量化指标描述成功标准。
范围：明确不做什么，避免范围蔓延。
验收：列出必须满足的硬性条件与可选项。`,
    },
    {
      title: "本周复盘：把时间花在可复用的地方",
      type: "note",
      category: "个人成长",
      tags: ["复盘"],
      summary: "减少重复劳动，把一次性工作沉淀成模板。",
      content:
        "本周完成 3 篇技术笔记与 2 次方案评审。最大的浪费是重复整理同一类资料，下周开始把常用结构做成模板，并在知识库中建立对应的分类。",
    },
    {
      title: "阅读摘录：深度工作",
      type: "excerpt",
      tags: ["知识管理"],
      summary: "专注力是稀缺资源，需要被制度化管理。",
      content:
        "深度工作是一种在无干扰状态下专注进行职业活动的能力，这种能力可以使个人的认知能力达到极限。它需要固定的时间块、明确的目标以及可衡量的产出。",
    },
  ];

  let created = 0;
  for (const item of knowledge) {
    const result = await call("/api/knowledge", {
      method: "POST",
      cookie,
      body: {
        title: item.title,
        type: item.type,
        content: item.content,
        summary: item.summary,
        categoryId: item.category ? categories[item.category] : null,
        tags: item.tags ?? [],
        source: "演示数据",
      },
    });
    if (result.status === 200) created += 1;
  }

  const links = [
    {
      url: "https://openai.com/research",
      title: "OpenAI Research",
      description: "OpenAI 官方研究发布页，跟踪模型与安全研究进展。",
      note: "每周浏览一次选题",
    },
    {
      url: "https://www.notion.so/product",
      title: "Notion · 产品介绍",
      description: "文档、数据库与协作一体化的知识组织方式参考。",
      note: "研究信息架构",
    },
    {
      url: "https://obsidian.md/",
      title: "Obsidian",
      description: "本地优先的双向链接笔记工具，知识关联的经典实现。",
      note: "参考图谱交互",
    },
  ];
  for (const link of links) {
    await call("/api/links", {
      method: "POST",
      cookie,
      body: { ...link, autoFetch: false },
    });
  }

  const memories = [
    {
      title: "写作偏好",
      content: "回答保持结论先行，避免空泛铺垫；技术结论必须给出依据。",
      importance: 5,
    },
    {
      title: "工作节奏",
      content: "上午处理需要深度思考的任务，下午安排会议与沟通。",
      importance: 4,
    },
    {
      title: "项目背景：个人知识管家",
      content: "目标是把收集、组织、关联、理解、检索做成一个可长期使用的个人知识基础设施。",
      importance: 5,
    },
  ];
  for (const memory of memories) {
    await call("/api/memories", { method: "POST", cookie, body: { ...memory, origin: "manual" } });
  }

  console.log(`演示数据完成：知识新增 ${created} 条，链接 ${links.length} 个，记忆 ${memories.length} 条。`);
  console.log(`登录账号：${EMAIL} / ${PASSWORD}`);
}

main().catch((error) => {
  console.error("演示数据写入失败：", error);
  process.exit(1);
});
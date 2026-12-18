/**
 * 3.0 · P9 性能样本库（独立用户，避免污染演示数据）
 * 生成 10,000 条知识（含分类/部分标签），用于搜索、列表、图谱的 P95 实测。
 * 幂等：已存在 ≥10000 条时跳过。用法：node scripts/perf-seed.mjs [--force]
 */
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const EMAIL = "perf@kg.local";
const PASSWORD = "PerfKnowledge#2026";
const TOTAL = 10_000;

const user = await prisma.user.upsert({
  where: { email: EMAIL },
  update: {},
  create: {
    email: EMAIL,
    name: "性能样本用户",
    passwordHash: await bcrypt.hash(PASSWORD, 10),
    bio: "P9 性能测试专用账户",
  },
});

const existing = await prisma.knowledge.count({ where: { userId: user.id, deletedAt: null } });
if (existing >= TOTAL && !process.argv.includes("--force")) {
  console.log(`已存在 ${existing} 条样本，跳过`);
  await prisma.$disconnect();
  process.exit(0);
}

const categories = [];
for (const name of ["工程实践", "产品设计", "数据检索", "基础设施", "安全合规"]) {
  const found = await prisma.knowledgeCategory.findFirst({ where: { userId: user.id, name, parentId: null } });
  categories.push(
    found ??
      (await prisma.knowledgeCategory.create({
        data: { userId: user.id, name, color: "#6366F1" },
      })),
  );
}
const tags = [];
for (let i = 0; i < 20; i += 1) {
  tags.push(
    await prisma.tag.upsert({
      where: { userId_name: { userId: user.id, name: `perf-tag-${i}` } },
      update: {},
      create: { userId: user.id, name: `perf-tag-${i}`, color: "#8B5CF6" },
    }),
  );
}

const started = Date.now();
const BATCH = 500;
for (let offset = existing; offset < TOTAL; offset += BATCH) {
  const rows = [];
  for (let i = offset; i < Math.min(offset + BATCH, TOTAL); i += 1) {
    rows.push({
      userId: user.id,
      title: `性能样本 ${i} ${["索引与检索", "向量融合", "缓存与并发", "迁移演练", "高亮过滤"][i % 5]}`,
      type: ["note", "markdown", "text"][i % 3],
      content: `这是第 ${i} 条性能样本正文。主题覆盖 SQLite FTS5 trigram 检索、BM25 排序、RRF 融合、缓存策略与并发限流；用于测量一万条知识规模下的搜索与列表延迟。关键词：性能样本 ${i}。`,
      categoryId: categories[i % categories.length].id,
      wordCount: 100,
    });
  }
  await prisma.knowledge.createMany({ data: rows });
  // 每 500 条抽取 25 条打标签，避免标签表过大
  const tagged = await prisma.knowledge.findMany({
    where: { userId: user.id, deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 25,
    select: { id: true },
  });
  if (rows.length > 0 && offset % 2000 === 0) {
    const tagId = tags[(offset / BATCH) % tags.length].id;
    try {
      await prisma.knowledgeTag.createMany({
        data: tagged.map((item) => ({ knowledgeId: item.id, tagId })),
      });
    } catch {
      // 复合主键重复时忽略该批标签，避免中断造数
    }
  }
}

const count = await prisma.knowledge.count({ where: { userId: user.id, deletedAt: null } });
console.log(`样本库就绪：${count} 条知识，耗时 ${((Date.now() - started) / 1000).toFixed(1)}s，用户 ${EMAIL}`);
await prisma.$disconnect();

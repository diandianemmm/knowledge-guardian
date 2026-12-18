import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { KnowledgeReader } from "@/components/knowledge/knowledge-reader";
import { RelationManager } from "@/components/knowledge/relation-manager";
import { ContextPanel, ContextSection, ContextStat } from "@/components/shell/context-panel";
import { KNOWLEDGE_TYPE_LABEL } from "@/lib/constants";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function KnowledgeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;

  const knowledge = await prisma.knowledge.findFirst({
    where: { id, userId: user.id },
    include: {
      category: true,
      tags: { include: { tag: true } },
      versions: { orderBy: { version: "desc" }, take: 15 },
      files: true,
    },
  });
  if (!knowledge) notFound();

  const relations = await prisma.knowledgeRelation.findMany({
    where: { userId: user.id, OR: [{ sourceId: id }, { targetId: id }] },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const relatedIds = Array.from(
    new Set(relations.flatMap((row) => [row.sourceId, row.targetId])),
  ).filter((value) => value !== id);
  const relatedMap = new Map(
    (
      relatedIds.length
        ? await prisma.knowledge.findMany({
            where: { id: { in: relatedIds }, userId: user.id },
            select: { id: true, title: true, deletedAt: true },
          })
        : []
    ).map((item) => [item.id, item]),
  );

  const [categories, models, relationCandidates] = await Promise.all([
    prisma.knowledgeCategory.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.aIModel.findMany({
      where: { userId: user.id, status: "connected" },
      select: { id: true, name: true },
    }),
    prisma.knowledge.findMany({
      where: { userId: user.id, deletedAt: null, id: { not: id } },
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: { id: true, title: true },
    }),
  ]);

  const relationItems = relations.map((row) => {
    const otherId = row.sourceId === id ? row.targetId : row.sourceId;
    const other = relatedMap.get(otherId);
    return {
      id: row.id,
      direction: (row.sourceId === id ? "out" : "in") as "out" | "in",
      otherId,
      otherTitle: other?.deletedAt ? `${other.title}（已删除）` : (other?.title ?? "已失效"),
      otherMissing: !other,
      relationType: row.relationType,
      note: row.note,
      origin: row.origin,
      status: row.status,
      confidence: row.confidence,
    };
  });

  const confirmedRelated = relationItems
    .filter((item) => item.status === "confirmed" && !item.otherMissing && !relatedMap.get(item.otherId)?.deletedAt)
    .slice(0, 6);

  return (
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1">
        <KnowledgeReader
      tagItems={knowledge.tags.map((entry) => ({ id: entry.tag.id, name: entry.tag.name, color: entry.tag.color }))}
      related={confirmedRelated.map((item) => ({ id: item.otherId, title: item.otherTitle }))}
      knowledge={{
        id: knowledge.id,
        title: knowledge.title,
        type: knowledge.type,
        customType: knowledge.customType,
        content: knowledge.content,
        summary: knowledge.summary,
        source: knowledge.source,
        sourceUrl: knowledge.sourceUrl,
        categoryId: knowledge.categoryId,
        isFavorite: knowledge.isFavorite,
        isArchived: knowledge.isArchived,
        deletedAt: knowledge.deletedAt ? knowledge.deletedAt.toISOString() : null,
        updatedAt: knowledge.updatedAt.toISOString(),
        createdAt: knowledge.createdAt.toISOString(),
        tags: knowledge.tags.map((entry) => entry.tag.name),
        versions: knowledge.versions.map((version) => ({
          id: version.id,
          version: version.version,
          title: version.title,
          length: version.content.length,
          content: version.content.slice(0, 20000),
          changeNote: version.changeNote,
          createdAt: version.createdAt.toISOString(),
        })),
        files: knowledge.files.map((file) => ({
          id: file.id,
          filename: file.filename,
          mimeType: file.mimeType,
          size: file.size,
        })),
      }}
      categories={categories}
      models={models}
        />

        <RelationManager knowledgeId={id} items={relationItems} candidates={relationCandidates} />
      </div>

      <ContextPanel title="本篇上下文">
        <ContextSection title="属性">
          <ContextStat
            label="类型"
            value={knowledge.type === "custom" ? knowledge.customType || "自定义" : KNOWLEDGE_TYPE_LABEL[knowledge.type] ?? knowledge.type}
          />
          <ContextStat label="分类" value={knowledge.category?.name ?? "未分类"} />
          <ContextStat label="字数" value={knowledge.wordCount} />
          <ContextStat label="版本" value={knowledge.versions.length} />
          <ContextStat label="附件" value={knowledge.files.length} />
          <ContextStat label="关联" value={relationItems.length} />
        </ContextSection>

        <ContextSection title="标签" hint="点击标签可在知识库中筛选">
          {knowledge.tags.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {knowledge.tags.map((entry) => (
                <a
                  key={entry.tag.id}
                  href={`/knowledge?tagId=${entry.tag.id}`}
                  className="rounded-[5px] px-1.5 py-0.5 text-[10.5px]"
                  style={{ backgroundColor: `${entry.tag.color}1f`, color: entry.tag.color }}
                >
                  {entry.tag.name}
                </a>
              ))}
            </div>
          ) : (
            <span className="text-[var(--text-3)]">无标签</span>
          )}
        </ContextSection>

        <ContextSection title="关联知识" href="/graph" hrefLabel="图谱">
          {confirmedRelated.length > 0 ? (
            confirmedRelated.map((item) => (
              <a key={item.id} href={`/knowledge/${item.otherId}`} className="block truncate text-[#a5b4fc] hover:text-[var(--text)]">
                {item.otherTitle}
              </a>
            ))
          ) : (
            <span className="text-[var(--text-3)]">暂无已确认关联知识</span>
          )}
        </ContextSection>

        <ContextSection title="时间">
          <ContextStat label="创建" value={formatDateTime(knowledge.createdAt)} />
          <ContextStat label="更新" value={formatDateTime(knowledge.updatedAt)} />
        </ContextSection>
      </ContextPanel>
    </div>
  );
}
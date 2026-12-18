-- P9 性能：KnowledgeTag 按 knowledgeId 查询（列表 include tags）补齐索引
CREATE INDEX "KnowledgeTag_knowledgeId_idx" ON "KnowledgeTag"("knowledgeId");

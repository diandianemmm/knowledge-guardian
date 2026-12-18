-- CreateTable
CREATE TABLE "SearchQuery" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'hybrid',
    "filters" TEXT NOT NULL DEFAULT '{}',
    "resultCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SearchQuery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "SearchQuery_userId_createdAt_idx" ON "SearchQuery"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "SearchQuery_userId_query_idx" ON "SearchQuery"("userId", "query");

-- FTS5 全文索引：trigram 分词支持中文子串匹配，外部内容表 + 触发器自动同步
CREATE VIRTUAL TABLE "KnowledgeFts" USING fts5(
    "title", "summary", "content",
    content='Knowledge',
    content_rowid='rowid',
    tokenize='trigram'
);

CREATE TRIGGER "KnowledgeFts_ai" AFTER INSERT ON "Knowledge" BEGIN
  INSERT INTO "KnowledgeFts"(rowid, title, summary, content) VALUES (new.rowid, new.title, new.summary, new.content);
END;

CREATE TRIGGER "KnowledgeFts_ad" AFTER DELETE ON "Knowledge" BEGIN
  INSERT INTO "KnowledgeFts"("KnowledgeFts", rowid, title, summary, content) VALUES ('delete', old.rowid, old.title, old.summary, old.content);
END;

CREATE TRIGGER "KnowledgeFts_au" AFTER UPDATE ON "Knowledge" BEGIN
  INSERT INTO "KnowledgeFts"("KnowledgeFts", rowid, title, summary, content) VALUES ('delete', old.rowid, old.title, old.summary, old.content);
  INSERT INTO "KnowledgeFts"(rowid, title, summary, content) VALUES (new.rowid, new.title, new.summary, new.content);
END;

INSERT INTO "KnowledgeFts"("KnowledgeFts") VALUES ('rebuild');

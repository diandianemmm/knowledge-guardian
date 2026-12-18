-- 3.0.2 P1-4 向量索引版本（SQLite 表重建：新增 indexVersion/updatedAt）
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ChunkEmbedding" (
    "chunkId" TEXT NOT NULL PRIMARY KEY,
    "model" TEXT NOT NULL,
    "dim" INTEGER NOT NULL,
    "vector" BLOB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "indexVersion" TEXT NOT NULL DEFAULT '',
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ChunkEmbedding_chunkId_fkey" FOREIGN KEY ("chunkId") REFERENCES "KnowledgeChunk" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ChunkEmbedding" ("chunkId","model","dim","vector","createdAt","indexVersion","updatedAt")
SELECT "chunkId","model","dim","vector","createdAt",'',"createdAt" FROM "ChunkEmbedding";
DROP TABLE "ChunkEmbedding";
ALTER TABLE "new_ChunkEmbedding" RENAME TO "ChunkEmbedding";
CREATE INDEX "ChunkEmbedding_model_idx" ON "ChunkEmbedding"("model");
CREATE INDEX "ChunkEmbedding_indexVersion_idx" ON "ChunkEmbedding"("indexVersion");
PRAGMA foreign_keys=ON;

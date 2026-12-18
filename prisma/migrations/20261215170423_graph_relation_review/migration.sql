-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_KnowledgeRelation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL DEFAULT 'knowledge',
    "sourceId" TEXT NOT NULL,
    "targetType" TEXT NOT NULL DEFAULT 'knowledge',
    "targetId" TEXT NOT NULL,
    "relationType" TEXT NOT NULL DEFAULT 'related',
    "note" TEXT NOT NULL DEFAULT '',
    "origin" TEXT NOT NULL DEFAULT 'manual',
    "status" TEXT NOT NULL DEFAULT 'confirmed',
    "confidence" INTEGER NOT NULL DEFAULT 100,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "KnowledgeRelation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_KnowledgeRelation" ("createdAt", "id", "note", "relationType", "sourceId", "sourceType", "targetId", "targetType", "userId") SELECT "createdAt", "id", "note", "relationType", "sourceId", "sourceType", "targetId", "targetType", "userId" FROM "KnowledgeRelation";
DROP TABLE "KnowledgeRelation";
ALTER TABLE "new_KnowledgeRelation" RENAME TO "KnowledgeRelation";
CREATE INDEX "KnowledgeRelation_userId_status_idx" ON "KnowledgeRelation"("userId", "status");
CREATE INDEX "KnowledgeRelation_userId_sourceId_idx" ON "KnowledgeRelation"("userId", "sourceId");
CREATE INDEX "KnowledgeRelation_userId_targetId_idx" ON "KnowledgeRelation"("userId", "targetId");
CREATE UNIQUE INDEX "KnowledgeRelation_userId_sourceType_sourceId_targetType_targetId_relationType_key" ON "KnowledgeRelation"("userId", "sourceType", "sourceId", "targetType", "targetId", "relationType");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

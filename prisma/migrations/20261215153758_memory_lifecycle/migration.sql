-- CreateTable
CREATE TABLE "MemoryUsage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "memoryId" TEXT NOT NULL,
    "conversationId" TEXT,
    "query" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MemoryUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MemoryUsage_memoryId_fkey" FOREIGN KEY ("memoryId") REFERENCES "Memory" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Memory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "categoryId" TEXT,
    "importance" INTEGER NOT NULL DEFAULT 3,
    "status" TEXT NOT NULL DEFAULT 'active',
    "origin" TEXT NOT NULL DEFAULT 'manual',
    "confirmedByUser" BOOLEAN NOT NULL DEFAULT true,
    "confidence" INTEGER NOT NULL DEFAULT 70,
    "lastVerifiedAt" DATETIME,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "sourceType" TEXT NOT NULL DEFAULT '',
    "sourceId" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Memory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Memory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "KnowledgeCategory" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Memory" ("categoryId", "confirmedByUser", "content", "createdAt", "id", "importance", "origin", "source", "status", "title", "updatedAt", "userId") SELECT "categoryId", "confirmedByUser", "content", "createdAt", "id", "importance", "origin", "source", "status", "title", "updatedAt", "userId" FROM "Memory";
DROP TABLE "Memory";
ALTER TABLE "new_Memory" RENAME TO "Memory";
CREATE INDEX "Memory_userId_updatedAt_idx" ON "Memory"("userId", "updatedAt");
CREATE INDEX "Memory_userId_status_idx" ON "Memory"("userId", "status");
CREATE INDEX "Memory_userId_confirmedByUser_idx" ON "Memory"("userId", "confirmedByUser");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "MemoryUsage_userId_createdAt_idx" ON "MemoryUsage"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "MemoryUsage_memoryId_idx" ON "MemoryUsage"("memoryId");

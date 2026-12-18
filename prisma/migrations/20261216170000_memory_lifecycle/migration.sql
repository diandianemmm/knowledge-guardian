-- 3.0.2 P1-3 记忆生命周期（全部 additive）
ALTER TABLE "Memory" ADD COLUMN "mergedIntoId" TEXT;
ALTER TABLE "Memory" ADD COLUMN "archivedAt" DATETIME;
ALTER TABLE "Memory" ADD COLUMN "archiveReason" TEXT NOT NULL DEFAULT '';
CREATE INDEX "Memory_userId_status_archivedAt_idx" ON "Memory"("userId", "status", "archivedAt");

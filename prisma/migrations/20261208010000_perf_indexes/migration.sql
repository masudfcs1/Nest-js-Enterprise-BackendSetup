-- CreateIndex
CREATE INDEX "users_deletedAt_isActive_createdAt_idx" ON "users"("deletedAt", "isActive", "createdAt");

-- CreateIndex
CREATE INDEX "notifications_userId_isRead_createdAt_idx" ON "notifications"("userId", "isRead", "createdAt");

-- CreateIndex
CREATE INDEX "files_uploadedById_deletedAt_createdAt_idx" ON "files"("uploadedById", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_actorId_createdAt_idx" ON "audit_logs"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_organizationId_createdAt_idx" ON "audit_logs"("organizationId", "createdAt");

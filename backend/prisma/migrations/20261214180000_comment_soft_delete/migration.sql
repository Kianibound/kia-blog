-- Soft-delete for comments: keep the row so owner/admin lists can
-- show «حذف شده توسط ادمین / نویسنده کامنت»; public reads filter
-- deletedAt IS NULL. New enum type via CREATE TYPE (safe inside a
-- multi-statement migration, unlike ALTER TYPE ADD VALUE).
CREATE TYPE "CommentDeletedBy" AS ENUM ('ADMIN', 'AUTHOR');
ALTER TABLE "Comment" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
ALTER TABLE "Comment" ADD COLUMN IF NOT EXISTS "deletedBy" "CommentDeletedBy";
CREATE INDEX IF NOT EXISTS "Comment_deletedAt_idx" ON "Comment"("deletedAt");

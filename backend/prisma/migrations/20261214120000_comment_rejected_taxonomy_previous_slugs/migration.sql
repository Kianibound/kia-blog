-- Reject moderation state for comments.
ALTER TYPE "CommentStatus" ADD VALUE IF NOT EXISTS 'REJECTED';

-- Former taxonomy slugs so old category/tag URLs can redirect.
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "previousSlugs" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "Tag" ADD COLUMN IF NOT EXISTS "previousSlugs" TEXT[] NOT NULL DEFAULT '{}';

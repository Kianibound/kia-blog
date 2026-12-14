-- Reject moderation state for comments. Single statement on purpose:
-- ALTER TYPE ADD VALUE fails inside a multi-statement migration.
ALTER TYPE "CommentStatus" ADD VALUE IF NOT EXISTS 'REJECTED';

-- Public feed: WHERE status = 'PUBLISHED' ORDER BY publishedAt.
CREATE INDEX IF NOT EXISTS "Post_status_publishedAt_idx" ON "Post"("status", "publishedAt");

-- Public comments: WHERE postId = ? AND status = 'APPROVED' ORDER BY createdAt.
CREATE INDEX IF NOT EXISTS "Comment_postId_status_createdAt_idx" ON "Comment"("postId", "status", "createdAt");

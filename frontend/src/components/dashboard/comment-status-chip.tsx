import { commentsMessages as copy } from "@/i18n/messages/comments.fa";
import type {
  CommentDeletedBy,
  CommentStatus,
} from "@/lib/comments-contract";
import { DashboardChip } from "./dashboard-list-row";

/**
 * One status label for every comment list (own/author and admin):
 * در انتظار تأیید / تأیید شده / رد شده / حذف شده توسط ادمین /
 * حذف شده توسط نویسنده کامنت. Deleted wins over the moderation
 * status, since that is what the reader sees now.
 */
export function CommentStatusChip({
  status,
  deletedAt,
  deletedBy,
}: {
  status: CommentStatus;
  deletedAt: string | null;
  deletedBy: CommentDeletedBy | null;
}) {
  const deleted = deletedAt !== null;
  const label = deleted
    ? deletedBy === "ADMIN"
      ? copy.status.deletedByAdmin
      : copy.status.deletedByAuthor
    : status === "PENDING"
      ? copy.status.pending
      : status === "REJECTED"
        ? copy.status.rejected
        : copy.status.approved;
  return (
    <DashboardChip
      variant={!deleted && status === "APPROVED" ? "ok" : "warn"}
      sticky={deleted || status !== "APPROVED"}
    >
      {label}
    </DashboardChip>
  );
}

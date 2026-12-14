"use client";

import { avatarUrl } from "@/lib/cloudinary";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CheckCircle2, Trash2 } from "lucide-react";
import {
  blockUserAction,
  deleteUserAction,
  unblockUserAction,
} from "@/app/dashboard/user-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { usersMessages as copy, userErrorMessage } from "@/i18n/messages/users.fa";
import type { AdminUserRecord } from "@/lib/admin-authors-contract";
import { displayName, displayUsername } from "@/lib/display-name";
import { formatPublicationDate } from "@/lib/publication-date";
import { fa } from "@/lib/utils";

const ribbonClass = "bg-[var(--ribbon)] text-white hover:bg-[var(--ribbon)]/90";

type PendingAction = "block" | "unblock" | "delete";

function UserAvatar({ user, shownName }: { user: AdminUserRecord; shownName: string }) {
  const [broken, setBroken] = useState(false);
  if (user.avatarUrl && !broken)
    return (
      // User-uploaded avatar URL; next/image cannot optimize remote user content.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl(user.avatarUrl)}
        alt=""
        width={44}
        height={44}
        onError={() => setBroken(true)}
        className="size-11 shrink-0 rounded-full border border-border object-cover"
      />
    );
  return (
    <span
      aria-hidden="true"
      className="nb-sticky flex size-11 shrink-0 items-center justify-center rounded-full text-base font-extrabold shadow-sm"
    >
      {fa(Array.from(shownName)[0] ?? "")}
    </span>
  );
}

export function ProductionAdminUserList({
  initialUsers,
  currentUserId,
  csrfToken,
}: {
  initialUsers: AdminUserRecord[];
  currentUserId: string;
  csrfToken: string;
}) {
  const [users, setUsers] = useState(initialUsers);
  const [selected, setSelected] = useState<{
    user: AdminUserRecord;
    action: PendingAction;
  } | null>(null);
  const [state, setState] = useState<"idle" | "pending" | "failed" | "uncertain">("idle");
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef(false);
  const router = useRouter();
  const feedback = useRef<HTMLParagraphElement>(null);

  async function confirm() {
    if (!selected || pending.current || state === "uncertain") return;
    const { user, action } = selected;
    pending.current = true;
    setState("pending");
    setFailure("");
    try {
      const result =
        action === "block"
          ? await blockUserAction(user.id, csrfToken)
          : action === "unblock"
            ? await unblockUserAction(user.id, csrfToken)
            : null;
      const deleteResult =
        action === "delete" ? await deleteUserAction(user.id, csrfToken) : null;
      const outcome = result ?? deleteResult;
      if (outcome?.state === "success") {
        if (action === "delete") {
          setUsers((current) => current.filter((item) => item.id !== user.id));
        } else if (result?.state === "success") {
          const updated = result.user;
          setUsers((current) =>
            current.map((item) => (item.id === updated.id ? updated : item)),
          );
        }
        setSelected(null);
        setState("idle");
        router.refresh();
        setNotice(
          action === "block"
            ? copy.blockedNotice
            : action === "unblock"
              ? copy.unblockedNotice
              : copy.removedNotice,
        );
        toast(
          action === "block"
            ? copy.blockedToast
            : action === "unblock"
              ? copy.unblockedToast
              : copy.removedToast,
        );
        requestAnimationFrame(() => feedback.current?.focus());
      } else if (outcome?.state === "failure") {
        setState("failed");
        setFailure(userErrorMessage(outcome.reason));
      } else if (outcome?.state === "csrf") {
        setState("failed");
        setFailure(copy.csrf);
      } else {
        setState("uncertain");
      }
    } catch {
      setState("uncertain");
    } finally {
      pending.current = false;
    }
  }

  const selectedName = selected
    ? displayName(selected.user.name, selected.user.email, selected.user.username)
    : "";
  const dialogTitle =
    selected?.action === "block"
      ? copy.blockTitle
      : selected?.action === "unblock"
        ? copy.unblockTitle
        : copy.removeTitle;
  const dialogConfirm =
    selected?.action === "block"
      ? copy.blockConfirm
      : selected?.action === "unblock"
        ? copy.unblockConfirm
        : copy.removeConfirm;
  const dialogPending =
    selected?.action === "block"
      ? copy.blocking
      : selected?.action === "unblock"
        ? copy.unblocking
        : copy.removing;

  return (
    <>
      {users.length ? (
        <ul className="space-y-3">
          {users.map((user) => {
            const shownName = displayName(user.name, user.email, user.username);
            const role = user.role ?? "USER";
            // Only regular users can be blocked/deleted, never yourself;
            // Nest enforces the same rule again server-side.
            // Null-role legacy rows are regular users (backend agrees).
            const manageable =
              (user.role === "USER" || user.role === null) &&
              user.id !== currentUserId;
            return (
              <li
                key={user.id}
                className="db-row flex flex-wrap items-center gap-4 p-4 wrap-anywhere sm:p-5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <UserAvatar user={user} shownName={shownName} />
                  <div className="min-w-0 space-y-1">
                    <p className="font-bold">{fa(shownName)}</p>
                    <p className="text-sm text-muted-foreground">
                      <bdi dir="ltr">{user.email}</bdi>
                      {" · "}
                      <bdi dir="ltr">@{displayUsername(user.email, user.username)}</bdi>
                    </p>
                    <p className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          role === "ADMIN" ? "admin" : role === "AUTHOR" ? "ok" : "category"
                        }
                        className={role === "USER" ? "nb-sticky shadow-sm" : undefined}
                      >
                        {copy.roles[role]}
                      </Badge>
                      <Badge
                        variant={user.disabledAt ? "warn" : "ok"}
                        className={user.disabledAt ? "nb-sticky shadow-sm" : undefined}
                      >
                        {user.disabledAt
                          ? role === "USER"
                            ? copy.blocked
                            : copy.disabled
                          : copy.active}
                      </Badge>
                      <span className="text-sm text-muted-foreground">
                        {copy.joined}{" "}
                        <time dateTime={user.createdAt}>
                          {formatPublicationDate(user.createdAt)}
                        </time>
                      </span>
                    </p>
                  </div>
                </div>
                {manageable && (
                  <div className="flex shrink-0 flex-wrap items-center gap-2 self-center">
                    <Button
                      size="md"
                      variant={user.disabledAt ? "brand" : "warning-outline"}
                      aria-haspopup="dialog"
                      onClick={() => {
                        setSelected({
                          user,
                          action: user.disabledAt ? "unblock" : "block",
                        });
                        setState("idle");
                        setFailure("");
                      }}
                    >
                      {user.disabledAt ? (
                        <CheckCircle2 aria-hidden="true" strokeWidth={2} />
                      ) : (
                        <Ban aria-hidden="true" strokeWidth={2} />
                      )}
                      {user.disabledAt ? copy.unblock : copy.block}
                    </Button>
                    <Button
                      size="md"
                      variant="destructive"
                      aria-haspopup="dialog"
                      onClick={() => {
                        setSelected({ user, action: "delete" });
                        setState("idle");
                        setFailure("");
                      }}
                    >
                      <Trash2 aria-hidden="true" strokeWidth={2} />
                      {copy.remove}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="nb-sticky rounded-surface p-4 shadow-sm">{copy.empty}</p>
      )}
      <p
        ref={feedback}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className={
          notice
            ? "nb-sticky min-h-11 rounded-surface px-4 py-2 text-sm font-bold shadow-sm"
            : "min-h-6"
        }
      >
        {notice}
      </p>
      <Dialog
        open={Boolean(selected)}
        title={dialogTitle}
        description={
          selected?.action === "delete" ? (
            <>
              حساب «{fa(selectedName)}» برای همیشه حذف می‌شود و برگشت‌پذیر نیست.{" "}
              {fa(selected.user.counts.comments)} دیدگاه،{" "}
              {fa(selected.user.counts.repliesReceived)} پاسخ دیگران به دیدگاه‌هایش،{" "}
              {fa(selected.user.counts.bookmarks)} بوکمارک،{" "}
              {fa(selected.user.counts.postLikes)} پسند،{" "}
              {fa(selected.user.counts.media)} رسانه و{" "}
              {fa(selected.user.counts.posts)} مقاله‌ی او هم همراهش حذف می‌شوند.
            </>
          ) : (
            <>
              آیا «{fa(selectedName)}»{" "}
              {selected?.action === "block" ? "مسدود شود" : "رفع مسدودی شود"}؟{" "}
              {selected?.action === "block"
                ? copy.blockDescription
                : copy.unblockDescription}
            </>
          )
        }
        dismissible={state !== "pending"}
        onOpenChange={(open) => {
          if (!open && !pending.current) setSelected(null);
        }}
        footer={
          <>
            <Button
              data-autofocus=""
              size="md"
              variant="outline"
              disabled={state === "pending"}
              onClick={() => setSelected(null)}
            >
              {copy.cancel}
            </Button>
            <Button
              size="md"
              variant={selected?.action === "unblock" ? "brand" : "destructive"}
              className={selected?.action === "unblock" ? undefined : ribbonClass}
              loading={state === "pending"}
              disabled={state === "pending" || state === "uncertain"}
              onClick={confirm}
            >
              {dialogConfirm}
            </Button>
          </>
        }
      >
        {state === "pending" && <p role="status">{dialogPending}</p>}
        {state === "failed" && (
          <p role="alert" className="text-sm text-destructive">{failure}</p>
        )}
        {state === "uncertain" && (
          <p role="alert" className="text-sm text-destructive">{copy.uncertain}</p>
        )}
      </Dialog>
    </>
  );
}

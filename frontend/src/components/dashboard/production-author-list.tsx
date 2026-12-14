"use client";
import { displayName } from "@/lib/display-name";

import { useRef, useState } from "react";
import { UserCheck, UserX } from "lucide-react";
import {
  activateAuthorAction,
  deactivateAuthorAction,
} from "@/app/dashboard/author-actions";
import { Button } from "@/components/ui/button";
import {
  DashboardActionButton,
  DashboardChip,
  DashboardEmptyState,
  DashboardNotice,
} from "./dashboard-list-row";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { authorsMessages as copy, authorErrorMessage } from "@/i18n/messages/authors.fa";
import type { AdminAuthorRecord } from "@/lib/admin-authors-contract";
import { fa } from "@/lib/utils";

const ribbonClass = "bg-[var(--ribbon)] text-white hover:bg-[var(--ribbon)]/90";

export function ProductionAuthorList({
  initialAuthors,
  csrfToken,
}: {
  initialAuthors: AdminAuthorRecord[];
  csrfToken: string;
}) {
  const [authors, setAuthors] = useState(initialAuthors);
  const [selected, setSelected] = useState<AdminAuthorRecord | null>(null);
  const [state, setState] = useState<
    "idle" | "pending" | "done" | "failed" | "uncertain"
  >("idle");
  const [doneMessage, setDoneMessage] = useState("");
  const [failure, setFailure] = useState("");
  const pending = useRef(false);
  const feedback = useRef<HTMLParagraphElement>(null);

  async function confirm() {
    if (!selected || pending.current || state === "uncertain") return;
    pending.current = true;
    setState("pending");
    setFailure("");
    const activating = Boolean(selected.disabledAt);
    try {
      const result = activating
        ? await activateAuthorAction(selected.id, csrfToken)
        : await deactivateAuthorAction(selected.id, csrfToken);
      if (result.state === "success") {
        setAuthors((current) =>
          current.map((item) =>
            item.id === result.author.id
              ? { ...result.author, postStats: result.author.postStats ?? item.postStats }
              : item,
          ),
        );
        setSelected(null);
        setState("done");
        setDoneMessage(activating ? copy.activated : copy.deactivated);
        toast(activating ? copy.activatedToast : copy.deactivatedToast);
        requestAnimationFrame(() => feedback.current?.focus());
      } else if (result.state === "failure") {
        setState("failed");
        setFailure(authorErrorMessage(result.reason));
      } else if (result.state === "csrf") {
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

  return (
    <>
      {authors.length ? (
        <ul className="space-y-3">
          {authors.map((item) => {
            const shownName = displayName(item.name, item.email, item.username);
            return (
              <li
                key={item.id}
                className="nb-author-card db-row grid grid-cols-1 items-center gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(220px,1fr)_auto_minmax(160px,1fr)]"
              >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex size-14 shrink-0 items-center justify-center rounded-full border-[3px] border-[var(--nb-sheet)] bg-brand text-xl font-black text-brand-foreground shadow-[0_0_0_1.5px_var(--border)]"
                    >
                      {fa(shownName.slice(0, 2))}
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <p className="flex flex-wrap items-center gap-2 text-lg leading-snug font-black">
                        {fa(shownName)}
                        <DashboardChip
                          variant={item.disabledAt ? "warn" : "ok"}
                          sticky={Boolean(item.disabledAt)}
                          className={item.disabledAt ? undefined : "nb-sticker-label"}
                        >
                          {item.disabledAt ? copy.disabled : copy.active}
                        </DashboardChip>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        <bdi dir="ltr">{item.email}</bdi>
                      </p>
                      {item.postStats ? (
                        <p className="truncate text-[13px] text-muted-foreground">
                          {item.postStats.latestPost ? (
                            <>
                              {copy.latestArticle}:{" "}
                              <b className="font-bold text-foreground">
                                {fa(item.postStats.latestPost.title)}
                              </b>
                              {item.postStats.latestPost.status === "DRAFT"
                                ? ` (${copy.latestArticleDraft})`
                                : ""}
                            </>
                          ) : (
                            copy.noArticleYet
                          )}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  {item.postStats ? (
                    <div className="grid w-full max-w-md grid-cols-3 gap-2.5 justify-self-center lg:w-auto">
                      <div className="nb-author-stat">
                        <p><b>{fa(String(item.postStats.total))}</b><span>{copy.statsTotal}</span></p>
                      </div>
                      <div className="nb-author-stat nb-author-stat-published">
                        <p><b>{fa(String(item.postStats.published))}</b><span>{copy.statsPublished}</span></p>
                      </div>
                      <div className="nb-author-stat">
                        <p><b>{fa(String(item.postStats.drafts))}</b><span>{copy.statsDrafts}</span></p>
                      </div>
                    </div>
                  ) : (
                    <div aria-hidden="true" className="hidden lg:block" />
                  )}
                <div className="flex items-center justify-start lg:justify-self-end">
                  <DashboardActionButton
                    variant={item.disabledAt ? "brand" : "destructive-outline"}
                    aria-haspopup="dialog"
                    onClick={() => {
                      setSelected(item);
                      setState("idle");
                      setFailure("");
                    }}
                  >
                    {item.disabledAt ? (
                      <UserCheck aria-hidden="true" strokeWidth={2} />
                    ) : (
                      <UserX aria-hidden="true" strokeWidth={2} />
                    )}
                    {item.disabledAt ? copy.activate : copy.deactivate}
                  </DashboardActionButton>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <DashboardEmptyState>{copy.empty}</DashboardEmptyState>
      )}
      <DashboardNotice message={state === "done" ? doneMessage : ""} feedbackRef={feedback} />
      <Dialog
        open={Boolean(selected)}
        title={selected?.disabledAt ? copy.activateTitle : copy.deactivateTitle}
        description={
          <>
            آیا «{fa(displayName(selected?.name, selected?.email, selected?.username ?? "") || "")}»{" "}
            {selected?.disabledAt ? "فعال" : "غیرفعال"} شود؟{" "}
            {selected?.disabledAt ? copy.activateDescription : copy.deactivateDescription}
          </>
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
              variant={selected?.disabledAt ? "brand" : "destructive"}
              className={selected?.disabledAt ? undefined : ribbonClass}
              loading={state === "pending"} disabled={state === "pending" || state === "uncertain"}
              onClick={confirm}
            >
              {selected?.disabledAt ? copy.activateConfirm : copy.deactivateConfirm}
            </Button>
          </>
        }
      >
        {state === "pending" && <p role="status">{selected?.disabledAt ? copy.activating : copy.deactivating}</p>}
        {state === "failed" && <p role="alert" className="text-sm text-destructive">{failure}</p>}
        {state === "uncertain" && <p role="alert" className="text-sm text-destructive">{copy.uncertain}</p>}
      </Dialog>
    </>
  );
}

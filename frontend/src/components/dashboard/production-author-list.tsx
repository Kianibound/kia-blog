"use client";
import { displayName } from "@/lib/display-name";

import { useRef, useState } from "react";
import { UserCheck, UserX } from "lucide-react";
import {
  activateAuthorAction,
  deactivateAuthorAction,
} from "@/app/dashboard/author-actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
            item.id === result.author.id ? result.author : item,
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
                className="db-row flex flex-wrap items-center justify-between gap-4 p-4 wrap-anywhere sm:p-5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="nb-sticky flex size-11 shrink-0 items-center justify-center rounded-full text-base font-extrabold shadow-sm"
                  >
                    {fa(shownName.slice(0, 1))}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p className="font-bold">{fa(shownName)}</p>
                    <p className="text-sm text-muted-foreground">
                      <bdi dir="ltr">{item.email}</bdi>
                    </p>
                    <Badge
                      variant={item.disabledAt ? "warn" : "ok"}
                      className={item.disabledAt ? "nb-sticky shadow-sm" : undefined}
                    >
                      {item.disabledAt ? copy.disabled : copy.active}
                    </Badge>
                  </div>
                </div>
                {/* Always rendered in the same spot: the label flips with
                    the account state instead of the button disappearing. */}
                <Button
                  size="md"
                  variant={item.disabledAt ? "brand" : "destructive-outline"}
                  className="shrink-0 self-center"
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
                </Button>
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
        className={state === "done" ? "nb-sticky min-h-11 rounded-surface px-4 py-2 text-sm font-bold shadow-sm" : "min-h-6"}
      >
        {state === "done" ? doneMessage : ""}
      </p>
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

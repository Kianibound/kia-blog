"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { DashboardActionButton } from "./dashboard-list-row";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { updateArticleStatusAction } from "@/app/dashboard/article-actions";
import { publicationMessages as copy } from "@/i18n/messages/publication.fa";
import { publicationFailureMessage } from "@/lib/article-write";

/**
 * Publish a draft straight from its «مقاله‌های من» card — same
 * confirmation modal, specific errors (e.g. missing category) and
 * toast as the editor's publication controls, without opening the
 * editor. On success the card updates in place via router.refresh
 * (status chip + filter counts), no navigation.
 */
export function PublishDraftButton({
  postId,
  postTitle,
  csrfToken,
}: {
  postId: string;
  postTitle: string;
  csrfToken: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [state, setState] = useState<
    "idle" | "pending" | "published" | "failed" | "uncertain"
  >("idle");
  const [failureMessage, setFailureMessage] = useState("");
  const pending = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);

  function cancel() {
    setConfirming(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function confirm() {
    if (pending.current) return;
    pending.current = true;
    setState("pending");
    setFailureMessage("");
    try {
      const result = await updateArticleStatusAction(
        postId,
        "PUBLISHED",
        csrfToken,
      );
      if (result.state === "saved") {
        setState("published");
        setConfirming(false);
        toast(copy.productionPublished);
        router.refresh();
      } else if (result.state === "error") {
        setFailureMessage(
          publicationFailureMessage(result, copy.productionFailed),
        );
        setState("failed");
      } else {
        setState("uncertain");
        setConfirming(false);
        toast(copy.productionUncertain);
        router.refresh();
      }
    } catch {
      setState("uncertain");
      setConfirming(false);
      toast(copy.productionUncertain);
      router.refresh();
    } finally {
      pending.current = false;
    }
  }

  if (state === "published") return null;

  return (
    <>
      <DashboardActionButton
        aria-haspopup="dialog"
        aria-expanded={confirming}
        aria-label={`${copy.publish}: ${postTitle}`}
        onClick={(event) => {
          trigger.current = event.currentTarget;
          setState("idle");
          setFailureMessage("");
          setConfirming(true);
        }}
      >
        <Send aria-hidden="true" className="size-[18px]" strokeWidth={2} />
        {copy.publish}
      </DashboardActionButton>
      <Dialog
        open={confirming}
        onOpenChange={(open) => {
          if (!open && state !== "pending") cancel();
        }}
        title={copy.confirmTitle}
        description={copy.productionPublishHelp}
        dismissible={state !== "pending"}
        footer={
          <>
            <Button
              data-autofocus=""
              size="md"
              loading={state === "pending"}
              onClick={confirm}
            >
              {copy.productionConfirmPublish}
            </Button>
            <Button
              size="md"
              variant="outline"
              disabled={state === "pending"}
              onClick={cancel}
            >
              {copy.cancel}
            </Button>
          </>
        }
      >
        {state === "failed" && (
          <p role="alert">{failureMessage || copy.productionFailed}</p>
        )}
        {state === "pending" && <p role="status">{copy.pending}</p>}
      </Dialog>
    </>
  );
}

"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, UserPlus, X } from "lucide-react";
import { createAuthorAction } from "@/app/dashboard/author-actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { authorsMessages as copy, authorErrorMessage } from "@/i18n/messages/authors.fa";
import {
  validateAuthorCreateInput,
  type AuthorCreateInputErrors,
} from "@/lib/author-form-contract";

/**
 * Shared create-author form: used by the /dashboard/authors/new screen and
 * by the «افزودن نویسنده» modal on the authors list. `onSuccess` lets the
 * modal close and refresh the list; the page form keeps its inline
 * «created» message.
 */
export function ProductionAuthorCreateForm({
  csrfToken,
  onSuccess,
  onPendingChange,
}: {
  csrfToken: string;
  onSuccess?: () => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<AuthorCreateInputErrors>({});
  const [state, setState] = useState<
    "idle" | "saving" | "created" | "failed" | "uncertain"
  >("idle");
  const [failure, setFailure] = useState("");
  const [duplicate, setDuplicate] = useState(false);
  const pending = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || state === "created" || state === "uncertain") return;
    const invalid = validateAuthorCreateInput({ name, email, password });
    setErrors(invalid);
    if (invalid.name || invalid.email || invalid.password) {
      const target = invalid.name
        ? "#author-name"
        : invalid.email
          ? "#author-email"
          : "#author-password";
      event.currentTarget.querySelector<HTMLElement>(target)?.focus();
      return;
    }
    pending.current = true;
    onPendingChange?.(true);
    setState("saving");
    setFailure("");
    setDuplicate(false);
    try {
      const result = await createAuthorAction(
        { name: name.trim(), email: email.trim(), password },
        csrfToken,
      );
      if (result.state === "success") {
        // The password is never retained after the server accepted it.
        setPassword("");
        setName("");
        setEmail("");
        setState("created");
        onSuccess?.();
      } else if (result.state === "failure") {
        setState("failed");
        setDuplicate(result.reason === "duplicate");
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
      onPendingChange?.(false);
    }
  }

  function edited() {
    setErrors({});
    setDuplicate(false);
    if (state === "failed") {
      setState("idle");
      setFailure("");
    }
  }

  const nameError = errors.name ? copy.nameRequired : undefined;
  const emailError = errors.email
    ? errors.email === "required"
      ? copy.emailRequired
      : copy.emailFormat
    : duplicate
      ? copy.errors.duplicate
      : undefined;
  const busy = state === "saving";
  const blocked = busy || state === "created" || state === "uncertain";

  const checklist = [
    { label: copy.passwordChecklist.length, met: password.length >= 8 },
    { label: copy.passwordChecklist.letter, met: /[A-Za-z]/.test(password) },
    { label: copy.passwordChecklist.digit, met: /[0-9]/.test(password) },
    { label: copy.passwordChecklist.symbol, met: /[^A-Za-z0-9]/.test(password) },
  ];

  return (
    <form noValidate onSubmit={submit} className="space-y-4" aria-busy={busy}>
      <fieldset disabled={blocked} className="min-w-0 space-y-4">
        <Field label={copy.name} htmlFor="author-name">
          <Input
            id="author-name"
            name="name"
            autoComplete="name"
            value={name}
            required
            error={nameError}
            onChange={(event) => {
              setName(event.target.value);
              edited();
            }}
          />
        </Field>
        <Field label={copy.email} htmlFor="author-email">
          <Input
            id="author-email"
            name="email"
            type="email"
            dir="ltr"
            autoComplete="email"
            value={email}
            required
            error={emailError}
            onChange={(event) => {
              setEmail(event.target.value);
              edited();
            }}
          />
        </Field>
        <Field
          label={copy.password}
          htmlFor="author-password"
          hint={copy.passwordHint}
        >
          <Input
            id="author-password"
            name="password"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            value={password}
            required
            error={errors.password}
            aria-describedby="author-password-checklist"
            onChange={(event) => {
              setPassword(event.target.value);
              edited();
            }}
          />
        </Field>
        <ul id="author-password-checklist" className="grid gap-2 sm:grid-cols-2">
          {checklist.map((item) => (
            <li
              key={item.label}
              className={
                item.met
                  ? "flex min-h-6 items-center gap-2 text-sm font-bold text-brand"
                  : "flex min-h-6 items-center gap-2 text-sm text-muted-foreground"
              }
            >
              {item.met ? (
                <Check aria-hidden="true" className="size-4.5 shrink-0" strokeWidth={2} />
              ) : (
                <X aria-hidden="true" className="size-4.5 shrink-0" strokeWidth={1.5} />
              )}
              {item.label}
            </li>
          ))}
        </ul>
      </fieldset>
      <div className="min-h-6">
        <p role="status" aria-live="polite">
          {state === "created" && !onSuccess ? copy.created : busy ? copy.creating : ""}
        </p>
        {state === "failed" && !duplicate && (
          <p role="alert" className="text-sm text-destructive">{failure}</p>
        )}
        {state === "uncertain" && (
          <p role="alert" className="text-sm text-destructive">{copy.uncertain}</p>
        )}
      </div>
      <Button type="submit" size="md" disabled={blocked} className="w-full motion-reduce:transition-none sm:w-auto">
        <UserPlus aria-hidden="true" strokeWidth={2} />
        {busy ? copy.creating : copy.create}
      </Button>
    </form>
  );
}

/** «افزودن نویسنده» button + create-author modal for the authors list. */
export function ProductionAuthorCreateDialog({ csrfToken }: { csrfToken: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [formKey, setFormKey] = useState(0);

  return (
    <>
      <Button
        size="md"
        aria-haspopup="dialog"
        onClick={() => {
          setFormKey((value) => value + 1);
          setOpen(true);
        }}
      >
        <UserPlus aria-hidden="true" strokeWidth={2} />
        {copy.addAuthor}
      </Button>
      <Dialog
        open={open}
        title={copy.createTitle}
        description={copy.createDescription}
        dismissible={!pending}
        onOpenChange={(next) => {
          if (!next && !pending) setOpen(false);
        }}
      >
        <ProductionAuthorCreateForm
          key={formKey}
          csrfToken={csrfToken}
          onPendingChange={setPending}
          onSuccess={() => {
            setOpen(false);
            toast(copy.created);
            router.refresh();
          }}
        />
      </Dialog>
    </>
  );
}

export function ProductionAuthorForm({ csrfToken }: { csrfToken: string }) {
  return (
    <Card className="db-row min-h-64 space-y-6 p-4 sm:p-5">
      <div className="space-y-2">
        <h2 className="text-lg leading-tight font-extrabold">
          {copy.createTitle}
        </h2>
        <p className="text-muted-foreground">{copy.createDescription}</p>
      </div>
      <ProductionAuthorCreateForm csrfToken={csrfToken} />
      <Link
        href="/dashboard/authors"
        className="inline-flex min-h-11 items-center rounded-control px-4 underline focus-visible:outline-2 focus-visible:outline-ring"
      >
        {copy.backToList}
      </Link>
    </Card>
  );
}

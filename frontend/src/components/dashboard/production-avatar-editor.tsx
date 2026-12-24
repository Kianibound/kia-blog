"use client";

import { displayUsername } from "@/lib/display-name";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Pencil, Trash2, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  profileErrorMessage,
  profileMessages as copy,
} from "@/i18n/messages/profile.fa";
import { validateImageFile } from "@/lib/media-upload";
import { removeAvatar, uploadAvatar } from "@/lib/profile-avatar";
import { updateDisplayNameAction } from "@/app/dashboard/profile-actions";
import { toast } from "@/components/ui/toast";
import { invalidateViewerContext } from "@/components/public/viewer-context";
import { ChangePasswordForm } from "./change-password-form";

type State =
  | "idle"
  | "saving"
  | "removing"
  | "saved"
  | "removed"
  | "failed"
  | "conflict"
  | "uncertain";

const ribbonClass = "bg-[var(--ribbon)] text-white hover:bg-[var(--ribbon)]/90";

function AvatarImage({
  src,
  alt,
}: {
  src: string | null;
  alt: string;
}) {
  return (
    <div className="nb-sticky flex size-21 shrink-0 items-center justify-center overflow-hidden rounded-full shadow-sm">
      {src ? (
        // Server-resolved Cloudinary URLs and transient local previews only.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          width={84}
          height={84}
          className="aspect-square size-21 object-cover"
        />
      ) : (
        <div role="img" aria-label={copy.none}>
          <UserRound aria-hidden="true" className="size-9" strokeWidth={1.5} />
        </div>
      )}
    </div>
  );
}

export function ProductionAvatarEditor({
  initialAvatarUrl,
  csrfToken,
  hasPassword,
  profile,
}: {
  initialAvatarUrl: string | null;
  csrfToken: string;
  hasPassword: boolean;
  profile: {
    name: string;
    rawName: string;
    username: string;
    email: string;
    roleLabel: string;
  };
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialAvatarUrl);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [invalid, setInvalid] = useState<"invalid" | "too-large" | "empty" | null>(null);
  const [state, setState] = useState<State>("idle");
  const [failure, setFailure] = useState("");
  const [changeOpen, setChangeOpen] = useState(false);
  const [displayName, setDisplayName] = useState(profile.rawName);
  const [nameState, setNameState] = useState<
    "idle" | "saving" | "saved" | "failed"
  >("idle");
  const [nameFailure, setNameFailure] = useState("");
  const [removeOpen, setRemoveOpen] = useState(false);
  const objectUrl = useRef<string | null>(null);
  const pending = useRef(false);

  const busy = state === "saving" || state === "removing";
  const blocked = busy || state === "uncertain" || state === "conflict";

  useEffect(
    () => () => {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );

  function clearSelection(resetInput = true) {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
    setPreview(null);
    setFile(undefined);
    setInvalid(null);
    if (resetInput) setInputKey((value) => value + 1);
  }

  function select(next?: File) {
    clearSelection(false);
    setState("idle");
    setFailure("");
    if (!next) return;
    const problem = validateImageFile(next);
    if (problem === "invalid" || problem === "too-large" || problem === "empty") {
      setInvalid(problem);
      return;
    }
    objectUrl.current = URL.createObjectURL(next);
    setPreview(objectUrl.current);
    setFile(next);
  }

  async function save() {
    if (!file || pending.current || blocked) return;
    pending.current = true;
    setState("saving");
    setFailure("");
    try {
      const result = await uploadAvatar(file, { csrfToken });
      if (result.state === "success") {
        setSaved(result.profile.avatarUrl);
        clearSelection();
        setState("saved");
        setChangeOpen(false);
      } else if (result.state === "failure") {
        if (result.reason === "conflict") setState("conflict");
        else {
          setState("failed");
          setFailure(profileErrorMessage(result.reason));
        }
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

  async function remove() {
    if (!saved || pending.current || blocked) return;
    pending.current = true;
    setState("removing");
    setFailure("");
    try {
      const result = await removeAvatar({ csrfToken });
      if (result.state === "success") {
        setSaved(null);
        clearSelection();
        setState("removed");
        setRemoveOpen(false);
      } else if (result.state === "failure") {
        if (result.reason === "conflict") setState("conflict");
        else {
          setState("failed");
          setFailure(profileErrorMessage(result.reason));
        }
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

  const message =
    state === "saving"
      ? copy.saving
      : state === "removing"
        ? copy.removing
        : state === "saved"
          ? copy.saved
          : state === "removed"
            ? copy.removed
            : "";

  async function saveDisplayName() {
    const trimmed = displayName.replace(/\s+/g, " ").trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      setNameState("failed");
      setNameFailure(copy.displayNameInvalid);
      return;
    }
    setNameState("saving");
    setNameFailure("");
    try {
      const result = await updateDisplayNameAction(trimmed, csrfToken);
      if (result.state === "success") {
        setDisplayName(result.profile.name ?? trimmed);
        setNameState("saved");
        toast(copy.displayNameSaved);
        // Navbar/author identity refetch with the new name.
        invalidateViewerContext(true);
        router.refresh();
      } else if (result.state === "failure") {
        setNameState("failed");
        setNameFailure(
          result.reason === "invalid"
            ? copy.displayNameInvalid
            : profileErrorMessage(result.reason),
        );
      } else if (result.state === "csrf") {
        setNameState("failed");
        setNameFailure(copy.csrf);
      } else {
        setNameState("failed");
        setNameFailure(copy.uncertain);
      }
    } catch {
      setNameState("failed");
      setNameFailure(copy.uncertain);
    }
  }

  const statusBlock = (
    <div className="min-h-6" aria-live="polite">
      {(busy || state === "saved" || state === "removed") && (
        <div role="status" className="space-y-2">
          <p
            className={
              state === "saved" || state === "removed"
                ? "nb-sticky min-h-11 rounded-surface px-4 py-2 text-sm font-bold shadow-sm"
                : undefined
            }
          >
            {message}
          </p>
          {busy && <Skeleton className="h-11 w-full motion-reduce:animate-none" />}
        </div>
      )}
      {state === "failed" && (
        <p role="alert" className="text-sm text-destructive">{failure}</p>
      )}
      {state === "uncertain" && (
        <p role="alert" className="text-sm text-destructive">{copy.uncertain}</p>
      )}
      {state === "conflict" && (
        <div role="alert" className="space-y-3">
          <p className="text-sm text-destructive">{copy.conflict}</p>
          <Button
            size="md"
            variant="outline"
            onClick={() => {
              setState("idle");
              setChangeOpen(false);
              setRemoveOpen(false);
              router.refresh();
            }}
          >
            {copy.reload}
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <Card className="db-row space-y-6 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-6">
        <AvatarImage src={saved} alt={copy.title} />
        <div className="min-w-0 space-y-2">
          <p className="text-lg leading-tight font-extrabold wrap-anywhere">{profile.name}</p>
          <p className="text-sm text-muted-foreground">
            {copy.usernameLabel}: <bdi dir="ltr">{displayUsername(profile.email, profile.username)}</bdi>
          </p>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {copy.roleLabel}:
            <Badge variant="category" className="nb-sticky shadow-sm">{profile.roleLabel}</Badge>
          </p>
        </div>
      </div>

      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void saveDisplayName();
        }}
      >
        <Field label={copy.displayNameLabel} htmlFor="profile-display-name" hint={copy.displayNameHint}>
          <Input
            id="profile-display-name"
            value={displayName}
            disabled={nameState === "saving"}
            aria-invalid={nameState === "failed"}
            placeholder="احسان"
            onChange={(event) => {
              setDisplayName(event.target.value);
              if (nameState !== "idle") setNameState("idle");
              setNameFailure("");
            }}
          />
        </Field>
        {nameState === "failed" && (
          <p role="alert" className="text-sm text-destructive">{nameFailure}</p>
        )}
        {nameState === "saved" && (
          <p role="status" className="nb-sticky min-h-11 rounded-surface px-4 py-2 text-sm font-bold shadow-sm">
            {copy.displayNameSaved}
          </p>
        )}
        <Button
          type="submit"
          size="md"
          loading={nameState === "saving"}
          disabled={nameState === "saving" || displayName.trim() === profile.rawName}
        >
          <Pencil aria-hidden="true" strokeWidth={2} />
          {nameState === "saving" ? copy.displayNameSaving : copy.displayNameSave}
        </Button>
      </form>

      <Field label={copy.emailLabel} htmlFor="profile-email">
        <Input
          id="profile-email"
          type="email"
          dir="ltr"
          value={profile.email}
          readOnly
          aria-readonly="true"
        />
      </Field>

      <ChangePasswordForm csrfToken={csrfToken} hasPassword={hasPassword} />

      {!changeOpen && !removeOpen && statusBlock}

      <div className="flex flex-wrap gap-2">
        <Button
          size="md"
          disabled={blocked}
          aria-haspopup="dialog"
          onClick={() => {
            clearSelection();
            if (state === "failed" || state === "saved" || state === "removed") {
              setState("idle");
              setFailure("");
            }
            setChangeOpen(true);
          }}
        >
          <Camera aria-hidden="true" strokeWidth={2} />
          {copy.changePhoto}
        </Button>
        <Button
          size="md"
          variant="destructive-outline"
          disabled={!saved || blocked}
          aria-haspopup="dialog"
          onClick={() => {
            if (state === "failed" || state === "saved" || state === "removed") {
              setState("idle");
              setFailure("");
            }
            setRemoveOpen(true);
          }}
        >
          <Trash2 aria-hidden="true" strokeWidth={2} />
          {copy.remove}
        </Button>
      </div>

      <Dialog
        open={changeOpen}
        title={copy.changePhoto}
        description={copy.help}
        dismissible={state !== "saving"}
        onOpenChange={(open) => {
          if (!open && !pending.current) setChangeOpen(false);
        }}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <AvatarImage src={preview ?? saved} alt={preview ? copy.preview : copy.title} />
            {preview && <p className="text-sm font-bold">{copy.selected}</p>}
          </div>
          <Field label={copy.fileLabel} htmlFor="avatar-file" hint={copy.help}>
            <Input
              key={inputKey}
              id="avatar-file"
              type="file"
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              disabled={blocked}
              className="min-w-0 max-w-full"
              aria-invalid={Boolean(invalid)}
              aria-describedby={invalid ? "avatar-file-error" : undefined}
              onChange={(event) => select(event.target.files?.[0])}
            />
            {invalid && (
              <p id="avatar-file-error" role="alert" className="text-sm text-destructive">
                {invalid === "too-large" ? copy.errors["too-large"] : invalid === "empty" ? "فایل تصویر خالی است؛ یک فایل دیگر انتخاب کنید." : copy.errors.invalid}
              </p>
            )}
          </Field>
          {statusBlock}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button
              size="md"
              variant="outline"
              disabled={state === "saving"}
              onClick={() => setChangeOpen(false)}
            >
              {copy.cancel}
            </Button>
            <Button
              size="md"
              loading={state === "saving"} disabled={!file || Boolean(invalid) || blocked}
              className="motion-reduce:transition-none"
              onClick={() => void save()}
            >
              {copy.save}
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={removeOpen}
        title={copy.remove}
        description={copy.removeDescription}
        dismissible={state !== "removing"}
        onOpenChange={(open) => {
          if (!open && !pending.current) setRemoveOpen(false);
        }}
        footer={
          <>
            <Button
              data-autofocus=""
              size="md"
              variant="outline"
              disabled={state === "removing"}
              onClick={() => setRemoveOpen(false)}
            >
              {copy.cancel}
            </Button>
            <Button
              size="md"
              variant="destructive"
              className={ribbonClass}
              loading={state === "removing"} disabled={!saved || blocked}
              onClick={() => void remove()}
            >
              {copy.confirmRemove}
            </Button>
          </>
        }
      >
        {statusBlock}
      </Dialog>
    </Card>
  );
}

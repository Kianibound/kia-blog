"use client";

import { useRef, useState, type FormEvent } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import {
  createTaxonomyAction,
  deleteTaxonomyAction,
  updateTaxonomyAction,
} from "@/app/dashboard/taxonomy-actions";
import { Button } from "@/components/ui/button";
import {
  DashboardActionButton,
  DashboardEmptyState,
  DashboardListRow,
} from "./dashboard-list-row";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import {
  taxonomyErrorMessage,
  taxonomyMessages as copy,
} from "@/i18n/messages/taxonomy.fa";
import {
  isLegacyFinglishSlug,
  taxonomyNameError,
  taxonomySlugError,
  type TaxonomyFailureReason,
  type TaxonomyKind,
  type TaxonomyRecord,
} from "@/lib/taxonomy-contract";
import { fa } from "@/lib/utils";

type CreateState = "idle" | "pending" | "created" | "failed" | "uncertain";
type DeleteState = "idle" | "pending" | "deleted" | "failed" | "uncertain";
type RenameState = "idle" | "pending" | "renamed" | "failed" | "uncertain";

const ribbonClass = "bg-[var(--ribbon)] text-white hover:bg-[var(--ribbon)]/90";

export function ProductionTaxonomyManager({
  kind,
  initialItems,
  csrfToken,
}: {
  kind: TaxonomyKind;
  initialItems: TaxonomyRecord[];
  csrfToken: string;
}) {
  const title = kind === "categories" ? copy.categories : copy.tags;
  const addLabel = kind === "categories" ? copy.addCategories : copy.addTags;
  const nameLabel =
    kind === "categories" ? copy.categoriesName : copy.tagsName;
  const createdMessage =
    kind === "categories" ? copy.createdCategories : copy.createdTags;
  const deletedMessage =
    kind === "categories" ? copy.deletedCategories : copy.deletedTags;
  const deleteTitle =
    kind === "categories" ? copy.deleteTitleCategories : copy.deleteTitleTags;
  const renamedMessage =
    kind === "categories" ? copy.renamedCategories : copy.renamedTags;

  const [items, setItems] = useState(initialItems);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugInvalid, setSlugInvalid] = useState(false);
  const [required, setRequired] = useState(false);
  const [createState, setCreateState] = useState<CreateState>("idle");
  const [createReason, setCreateReason] =
    useState<TaxonomyFailureReason | null>(null);
  const [createFailure, setCreateFailure] = useState("");
  const [selected, setSelected] = useState<TaxonomyRecord | null>(null);
  const [deleteState, setDeleteState] = useState<DeleteState>("idle");
  const [deleteReason, setDeleteReason] =
    useState<TaxonomyFailureReason | null>(null);
  const [deleteFailure, setDeleteFailure] = useState("");
  const [editing, setEditing] = useState<TaxonomyRecord | null>(null);
  const [editName, setEditName] = useState("");
  const [editSlug, setEditSlug] = useState("");
  const [editSlugInvalid, setEditSlugInvalid] = useState(false);
  const [renameState, setRenameState] = useState<RenameState>("idle");
  const [renameFailure, setRenameFailure] = useState("");
  const pending = useRef(false);
  const feedback = useRef<HTMLParagraphElement>(null);
  const deleteFeedback = useRef<HTMLParagraphElement>(null);

  const busy =
    createState === "pending" ||
    deleteState === "pending" ||
    renameState === "pending";

  const nameInputId = `taxonomy-name-${kind}`;
  const requiredId = `taxonomy-required-${kind}`;
  const duplicateId = `taxonomy-duplicate-${kind}`;

  function openCreate() {
    setName("");
    setSlug("");
    setSlugInvalid(false);
    setRequired(false);
    setCreateState("idle");
    setCreateReason(null);
    setCreateFailure("");
    setCreating(true);
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const error = taxonomyNameError(name);
    setRequired(Boolean(error));
    const slugError = taxonomySlugError(slug);
    setSlugInvalid(Boolean(slugError));
    if (slugError && !error) {
      event.currentTarget.querySelector<HTMLElement>(`#taxonomy-slug-${kind}`)?.focus();
      return;
    }
    if (error) {
      event.currentTarget.querySelector<HTMLElement>(`#${nameInputId}`)?.focus();
      return;
    }
    pending.current = true;
    setCreateState("pending");
    setCreateFailure("");
    setCreateReason(null);
    try {
      const result = await createTaxonomyAction(kind, name.trim(), csrfToken, slug.trim() || undefined);
      if (result.state === "success" && result.item) {
        const item = result.item;
        setItems((current) =>
          [...current, item].sort((a, b) =>
            a.name.localeCompare(b.name, "fa"),
          ),
        );
        setName("");
        setSlug("");
        setCreating(false);
        setCreateState("created");
        requestAnimationFrame(() => feedback.current?.focus());
      } else if (result.state === "failure") {
        setCreateState("failed");
        setCreateReason(result.reason);
        setCreateFailure(taxonomyErrorMessage(result.reason));
      } else if (result.state === "csrf") {
        setCreateState("failed");
        setCreateFailure(copy.csrf);
      } else {
        setCreateState("uncertain");
      }
    } catch {
      setCreateState("uncertain");
    } finally {
      pending.current = false;
    }
  }

  async function remove() {
    if (!selected || pending.current || deleteState === "uncertain") return;
    pending.current = true;
    setDeleteState("pending");
    setDeleteFailure("");
    setDeleteReason(null);
    try {
      const result = await deleteTaxonomyAction(
        kind,
        selected.id,
        csrfToken,
      );
      if (result.state === "success") {
        setItems((current) => current.filter((item) => item.id !== selected.id));
        setSelected(null);
        setDeleteState("deleted");
        requestAnimationFrame(() => deleteFeedback.current?.focus());
      } else if (result.state === "failure") {
        setDeleteState("failed");
        setDeleteReason(result.reason);
        setDeleteFailure(taxonomyErrorMessage(result.reason));
      } else if (result.state === "csrf") {
        setDeleteState("failed");
        setDeleteFailure(copy.csrf);
      } else {
        setDeleteState("uncertain");
      }
    } catch {
      setDeleteState("uncertain");
    } finally {
      pending.current = false;
    }
  }

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || pending.current) return;
    if (taxonomyNameError(editName)) {
      setRenameState("failed");
      setRenameFailure(copy.nameRequired);
      return;
    }
    if (taxonomySlugError(editSlug)) {
      setEditSlugInvalid(true);
      setRenameState("failed");
      setRenameFailure(copy.slugInvalid);
      return;
    }
    pending.current = true;
    setRenameState("pending");
    setRenameFailure("");
    try {
      const result = await updateTaxonomyAction(
        kind,
        editing.id,
        editName.trim(),
        csrfToken,
        editSlug.trim() || undefined,
      );
      if (result.state === "success" && result.item) {
        const item = result.item;
        setItems((current) =>
          current
            .map((entry) => (entry.id === item.id ? item : entry))
            .sort((a, b) => a.name.localeCompare(b.name, "fa")),
        );
        setEditing(null);
        setRenameState("renamed");
      } else if (result.state === "failure") {
        setRenameState("failed");
        setRenameFailure(taxonomyErrorMessage(result.reason));
      } else if (result.state === "csrf") {
        setRenameState("failed");
        setRenameFailure(copy.csrf);
      } else {
        setRenameState("uncertain");
      }
    } catch {
      setRenameState("uncertain");
    } finally {
      pending.current = false;
    }
  }

  function edited() {
    setRequired(false);
    if (createState === "failed") {
      setCreateState("idle");
      setCreateFailure("");
      setCreateReason(null);
    }
  }

  const duplicate = createState === "failed" && createReason === "duplicate";
  const statusMessage =
    createState === "created"
      ? createdMessage
      : deleteState === "deleted"
        ? deletedMessage
        : renameState === "renamed"
          ? renamedMessage
          : "";

  return (
    <Card className="db-row min-h-64 space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base leading-tight font-extrabold">{title}</h3>
        <Button size="md" disabled={busy} aria-haspopup="dialog" onClick={openCreate}>
          <Plus aria-hidden="true" strokeWidth={2} />
          {addLabel}
        </Button>
      </div>

      <p
        ref={feedback}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className={statusMessage ? "nb-sticky min-h-11 rounded-surface px-4 py-2 text-sm font-bold shadow-sm" : "min-h-6"}
      >
        <span ref={deleteFeedback} tabIndex={-1}>
          {statusMessage}
        </span>
      </p>

      {items.length ? (
        <ul className="space-y-2">
          {items.map((item) => (
            <DashboardListRow
              key={item.id}
              className="p-4 sm:p-4"
              actions={
                <>
                  <DashboardActionButton
                    variant="outline"
                    disabled={busy}
                    aria-haspopup="dialog"
                    onClick={() => {
                      setEditing(item);
                      setEditName(item.name);
                      setEditSlug(isLegacyFinglishSlug(item.slug) ? "" : item.slug);
                      setEditSlugInvalid(false);
                      setRenameState("idle");
                      setRenameFailure("");
                    }}
                  >
                    <Pencil aria-hidden="true" strokeWidth={2} />
                    {copy.edit}
                  </DashboardActionButton>
                  <DashboardActionButton
                    variant="destructive-outline"
                    disabled={busy}
                    aria-haspopup="dialog"
                    onClick={() => {
                      setSelected(item);
                      setDeleteState("idle");
                      setDeleteReason(null);
                      setDeleteFailure("");
                    }}
                  >
                    <Trash2 aria-hidden="true" strokeWidth={2} />
                    {copy.delete}
                  </DashboardActionButton>
                </>
              }
            >
              <div className="min-w-0 space-y-1">
                <p className="font-bold wrap-anywhere">{fa(item.name)}</p>
                {item.slug.trim() && !isLegacyFinglishSlug(item.slug) && (
                  <p className="text-sm text-muted-foreground">
                    <bdi dir="ltr">{item.slug}</bdi>
                  </p>
                )}
              </div>
            </DashboardListRow>
          ))}
        </ul>
      ) : (
        <DashboardEmptyState>{copy.empty}</DashboardEmptyState>
      )}

      <Dialog
        open={creating}
        title={addLabel}
        description={copy.slugHint}
        dismissible={createState !== "pending"}
        onOpenChange={(open) => {
          if (!open && !pending.current) setCreating(false);
        }}
      >
        <form noValidate onSubmit={create} className="space-y-4" aria-busy={createState === "pending"}>
          <Field label={nameLabel} htmlFor={nameInputId} hint={copy.nameHint}>
            <Input
              id={nameInputId}
              name="name"
              required
              value={name}
              disabled={createState === "pending"}
              aria-invalid={required || duplicate}
              aria-describedby={
                required ? requiredId : duplicate ? duplicateId : undefined
              }
              onChange={(event) => {
                setName(event.target.value);
                edited();
              }}
            />
            {required && (
              <p id={requiredId} className="text-sm text-destructive">
                {copy.nameRequired}
              </p>
            )}
            {duplicate && (
              <p id={duplicateId} role="alert" className="text-sm text-destructive">
                {copy.errors.duplicate}
              </p>
            )}
          </Field>
          <Field label={copy.slugLabel} htmlFor={`taxonomy-slug-${kind}`} hint={copy.slugFieldHint}>
            <Input
              id={`taxonomy-slug-${kind}`}
              dir="ltr"
              value={slug}
              disabled={createState === "pending"}
              aria-invalid={slugInvalid}
              placeholder="backend"
              onChange={(event) => {
                setSlug(event.target.value);
                setSlugInvalid(false);
                edited();
              }}
            />
            {slugInvalid && (
              <p role="alert" className="text-sm text-destructive">
                {copy.slugInvalid}
              </p>
            )}
          </Field>
          {createState === "pending" && <p role="status">{copy.adding}</p>}
          {createState === "failed" && !duplicate && (
            <p role="alert" className="text-sm text-destructive">{createFailure}</p>
          )}
          {createState === "uncertain" && (
            <p role="alert" className="text-sm text-destructive">{copy.uncertain}</p>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button
              type="button"
              size="md"
              variant="outline"
              disabled={createState === "pending"}
              onClick={() => setCreating(false)}
            >
              {copy.cancel}
            </Button>
            <Button type="submit" size="md" loading={createState === "pending"} disabled={createState === "pending"} className="motion-reduce:transition-none">
              <Plus aria-hidden="true" strokeWidth={2} />
              {copy.add}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(editing)}
        title={copy.edit}
        description={editing ? fa(editing.name) : undefined}
        dismissible={renameState !== "pending"}
        onOpenChange={(open) => {
          if (!open && !pending.current) setEditing(null);
        }}
      >
        <form noValidate onSubmit={rename} className="space-y-4" aria-busy={renameState === "pending"}>
          <Field
            label={nameLabel}
            htmlFor={editing ? `taxonomy-edit-${kind}-${editing.id}` : undefined}
            hint={copy.renameHint}
          >
            <Input
              id={editing ? `taxonomy-edit-${kind}-${editing.id}` : undefined}
              value={editName}
              disabled={renameState === "pending"}
              aria-invalid={renameState === "failed"}
              onChange={(event) => {
                setEditName(event.target.value);
                if (renameState === "failed") {
                  setRenameState("idle");
                  setRenameFailure("");
                }
              }}
            />
          </Field>
          <Field
            label={copy.slugLabel}
            htmlFor={editing ? `taxonomy-edit-slug-${kind}-${editing.id}` : undefined}
            hint={copy.slugFieldHint}
          >
            <Input
              id={editing ? `taxonomy-edit-slug-${kind}-${editing.id}` : undefined}
              dir="ltr"
              value={editSlug}
              disabled={renameState === "pending"}
              aria-invalid={editSlugInvalid}
              placeholder="backend"
              onChange={(event) => {
                setEditSlug(event.target.value);
                setEditSlugInvalid(false);
                if (renameState === "failed") {
                  setRenameState("idle");
                  setRenameFailure("");
                }
              }}
            />
            {editSlugInvalid && (
              <p role="alert" className="text-sm text-destructive">
                {copy.slugInvalid}
              </p>
            )}
          </Field>
          {renameState === "pending" && <p role="status">{copy.savingEdit}</p>}
          {renameState === "failed" && (
            <p role="alert" className="text-sm text-destructive">{renameFailure}</p>
          )}
          {renameState === "uncertain" && (
            <p role="alert" className="text-sm text-destructive">{copy.uncertain}</p>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button
              type="button"
              size="md"
              variant="outline"
              disabled={renameState === "pending"}
              onClick={() => setEditing(null)}
            >
              {copy.cancelEdit}
            </Button>
            <Button type="submit" size="md" loading={renameState === "pending"} disabled={renameState === "pending"} className="motion-reduce:transition-none">
              {copy.saveEdit}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(selected)}
        title={deleteTitle}
        description={
          <>
            آیا «{fa(selected?.name ?? "")}» حذف شود؟ {copy.deleteDescription}
          </>
        }
        dismissible={deleteState !== "pending"}
        onOpenChange={(open) => {
          if (!open && !pending.current) setSelected(null);
        }}
        footer={
          <>
            <Button
              data-autofocus=""
              size="md"
              variant="outline"
              disabled={deleteState === "pending"}
              onClick={() => setSelected(null)}
            >
              {copy.cancel}
            </Button>
            <Button
              size="md"
              variant="destructive"
              className={ribbonClass}
              loading={deleteState === "pending"} disabled={deleteState === "pending" || deleteState === "uncertain"}
              onClick={remove}
            >
              {copy.deleteConfirm}
            </Button>
          </>
        }
      >
        {deleteState === "pending" && <p role="status">{copy.deleting}</p>}
        {deleteState === "failed" &&
          (deleteReason === "in-use" ? (
            <p role="alert" className="nb-sticky rounded-surface p-4 text-sm font-bold shadow-sm">
              {deleteFailure}
            </p>
          ) : (
            <p role="alert" className="text-sm text-destructive">{deleteFailure}</p>
          ))}
        {deleteState === "uncertain" && (
          <p role="alert" className="text-sm text-destructive">{copy.uncertain}</p>
        )}
      </Dialog>
    </Card>
  );
}

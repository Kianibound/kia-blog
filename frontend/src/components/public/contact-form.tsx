"use client";

import {
  useState,
  type ChangeEvent,
  type FocusEvent,
  type FormEvent,
} from "react";
import { sendContactMessageAction } from "@/app/(public)/contact-actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { messages } from "@/i18n/messages/fa";

type ContactField = "name" | "email" | "message";
type SubmitStatus = "idle" | "sending" | "success" | "error";

export function ContactForm() {
  const [errors, setErrors] = useState<Partial<Record<ContactField, string>>>({});
  const [status, setStatus] = useState<SubmitStatus>("idle");
  const sending = status === "sending";

  function validate(field: ContactField, control: HTMLInputElement | HTMLTextAreaElement) {
    const value = control.value.trim();
    const invalid =
      field === "name"
        ? value.length < 2 || value.length > 100
        : field === "email"
          ? !value || value.length > 254 || !control.validity.valid
          : value.length < 10 || value.length > 5000;
    const error = {
      name: value ? messages.contact.nameInvalid : messages.contact.nameRequired,
      email: messages.contact.emailInvalid,
      message: value
        ? messages.contact.messageInvalid
        : messages.contact.messageRequired,
    }[field];
    setErrors((current) => ({ ...current, [field]: invalid ? error : undefined }));
    return !invalid;
  }

  function fieldProps(field: ContactField) {
    return {
      id: `contact-${field}`,
      name: field,
      required: true,
      disabled: sending,
      "aria-invalid": Boolean(errors[field]),
      "aria-describedby": `contact-${field}-error`,
      onBlur: (event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => validate(field, event.currentTarget),
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (status === "error") setStatus("idle");
        if (errors[field]) validate(field, event.currentTarget);
      },
    };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;

    const form = event.currentTarget;
    const controls = {
      name: form.elements.namedItem("name") as HTMLInputElement,
      email: form.elements.namedItem("email") as HTMLInputElement,
      message: form.elements.namedItem("message") as HTMLTextAreaElement,
    };
    const valid = (Object.keys(controls) as ContactField[]).map((field) =>
      validate(field, controls[field]),
    );
    if (valid.includes(false)) {
      setStatus("idle");
      return;
    }

    setStatus("sending");
    const result = await sendContactMessageAction({
      name: controls.name.value.trim(),
      email: controls.email.value.trim().toLowerCase(),
      message: controls.message.value.trim(),
    });

    if (result.status === "success") {
      form.reset();
      setErrors({});
      setStatus("success");
    } else {
      setStatus("error");
    }
  }

  // Success replaces the form with a panel that cannot be missed:
  // big mark, big heading, stays until the reader chooses to write
  // another message. No alert, no page-level toast.
  if (status === "success") {
    return (
      <div
        role="status"
        className="space-y-5 rounded-surface border-2 border-brand/40 bg-brand/10 px-6 py-10 text-center"
      >
        <span
          aria-hidden="true"
          className="mx-auto grid size-20 place-items-center rounded-full bg-brand text-4xl font-black text-brand-foreground shadow-control"
        >
          ✓
        </span>
        <p className="text-2xl leading-snug font-black">
          {messages.contact.success}
        </p>
        <p className="text-base leading-8 opacity-80">
          یه ایمیل تشکر هم برات فرستادم؛ اگه ندیدیش پوشه‌ی spam رو هم چک کن.
        </p>
        <Button
          type="button"
          size="lg"
          variant="secondary"
          onClick={() => setStatus("idle")}
        >
          فرستادن یه پیام دیگه
        </Button>
      </div>
    );
  }

  return (
    <form aria-label={messages.contact.title} noValidate onSubmit={onSubmit} className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-xl leading-snug font-black">{messages.contact.formTitle}</h2>
        <p className="text-sm opacity-80">{messages.contact.requiredHint}</p>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
      <Field label={messages.contact.name} htmlFor="contact-name">
        <Input {...fieldProps("name")} autoComplete="name" placeholder={messages.contact.namePlaceholder} className="motion-reduce:transition-none" />
        <p id="contact-name-error" aria-live="polite" className="text-sm text-destructive">{errors.name}</p>
      </Field>
      <Field label={messages.contact.email} htmlFor="contact-email">
        <Input {...fieldProps("email")} type="email" dir="ltr" autoComplete="email" placeholder={messages.contact.emailPlaceholder} className="motion-reduce:transition-none" />
        <p id="contact-email-error" aria-live="polite" className="text-sm text-destructive">{errors.email}</p>
      </Field>
      </div>
      <Field label={messages.contact.message} htmlFor="contact-message">
        <Textarea {...fieldProps("message")} rows={6} placeholder={messages.contact.messagePlaceholder} className="nb-ruled motion-reduce:transition-none" />
        <p id="contact-message-error" aria-live="polite" className="text-sm text-destructive">{errors.message}</p>
      </Field>
      {status === "error" ? (
        <p role="alert" className="text-sm leading-8 text-destructive">
          {messages.contact.error}
        </p>
      ) : null}
      <Button type="submit" size="md" disabled={sending} className="w-full motion-reduce:transition-none sm:ms-auto sm:flex sm:w-auto">
        {sending ? messages.contact.sending : messages.contact.send}
      </Button>
    </form>
  );
}

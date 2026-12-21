/**
 * Contact-form validation mirrored from the backend DTO
 * (name 2..100, email <=254, message 10..5000) so oversized or malformed
 * input is rejected here instead of round-tripping. Name and email end up
 * in mail headers/subject on the backend, so CR/LF and other control
 * characters are rejected outright (header-injection guard); the message
 * body may contain newlines and tabs only.
 */

export type ContactInput = { name: string; email: string; message: string };

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const MESSAGE_CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
// Deliberately loose shape check; the backend's @IsEmail is authoritative.
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateContactInput(input: unknown): ContactInput | null {
  if (typeof input !== "object" || input === null) return null;
  const { name, email, message } = input as Record<string, unknown>;
  if (
    typeof name !== "string" ||
    typeof email !== "string" ||
    typeof message !== "string"
  )
    return null;

  const trimmedName = name.trim();
  const trimmedEmail = email.trim().toLowerCase();
  const trimmedMessage = message.trim();

  if (trimmedName.length < 2 || trimmedName.length > 100) return null;
  if (CONTROL_CHARS.test(trimmedName)) return null;
  if (trimmedEmail.length === 0 || trimmedEmail.length > 254) return null;
  if (CONTROL_CHARS.test(trimmedEmail) || !EMAIL_SHAPE.test(trimmedEmail))
    return null;
  if (trimmedMessage.length < 10 || trimmedMessage.length > 5000) return null;
  if (MESSAGE_CONTROL_CHARS.test(trimmedMessage)) return null;

  return { name: trimmedName, email: trimmedEmail, message: trimmedMessage };
}

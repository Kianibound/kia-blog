import Link from "next/link";

/**
 * Shared Google/GitHub sign-in buttons for the login and register
 * forms (and the simulate preview): brand colors and the providers'
 * own marks, side by side so both choices are visible without
 * scrolling. The private admin login never renders these — OAuth is
 * closed for ADMIN accounts.
 */

export function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0">
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.09 3.57-5.16 3.57-8.81z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.1A11.99 11.99 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.61H1.29a12 12 0 0 0 0 10.78l3.98-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42A11.98 11.98 0 0 0 12 0 11.99 11.99 0 0 0 1.29 6.61l3.98 3.1C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  );
}

export function GitHubMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-5 shrink-0"
      fill="#1f2328"
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55v-2.15c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.75 2.69 1.25 3.34.95.1-.74.4-1.25.72-1.53-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 1.28 1.06.41.78.41 1.58v4.68c0 .3.2.67.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
    </svg>
  );
}

const baseClass =
  "inline-flex min-h-12 min-w-0 items-center justify-center gap-3 rounded-control px-3 text-sm font-bold leading-tight transition-[background-color,box-shadow,transform] duration-200 hover:shadow-control active:scale-[0.99] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-60";

/** Fixed-size disc behind each mark: the icon can never sit on top
 *  of the label or blend into the button surface (the GitHub mark
 *  was dark-on-dark and overlapped the text on narrow screens). */
const markDiscClass =
  "grid size-8 shrink-0 place-items-center rounded-full";

/** Google's brand surface: white with the multicolor G. */
export const googleButtonClass = `${baseClass} border border-[#dadce0] bg-white text-[#1f1f1f] hover:bg-[#f8f9fa]`;
/** GitHub surface: white/near-white (owner: dark bg hid the mark)
 *  with the dark Octocat and a visible border in both themes. */
export const githubButtonClass = `${baseClass} border border-[#d0d7de] bg-[#f6f8fa] text-[#1f2328] hover:bg-[#eef1f4]`;

export function OAuthButtons({
  mode,
  next = "/",
}: {
  mode: "login" | "register";
  next?: string;
}) {
  const verb = mode === "register" ? "ثبت‌نام با" : "ورود با";
  const suffix =
    next && next !== "/" ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <Link href={`/auth/google${suffix}`} className={googleButtonClass}>
        <span className={`${markDiscClass} bg-[#f1f3f4]`}>
          <GoogleMark />
        </span>
        <span className="min-w-0 text-center">{verb} Google</span>
      </Link>
      <Link href={`/auth/github${suffix}`} className={githubButtonClass}>
        <span className={`${markDiscClass} bg-[#eaeef2]`}>
          <GitHubMark />
        </span>
        <span className="min-w-0 text-center">{verb} GitHub</span>
      </Link>
    </div>
  );
}

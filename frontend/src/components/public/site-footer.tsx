import Image from "next/image";
import Link from "next/link";
import { messages } from "@/i18n/messages/fa";

// Explicit configuration only; malformed or unsafe URLs never become links.
function socialUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function SiteFooter() {
  // Official white marks from the GitHub, LinkedIn and X brand kits.
  // GitHub and X default to the owner's profiles; env vars override.
  const social = [
    { name: messages.public.socialGithub, src: "/social/github.svg", href: socialUrl(process.env.SOCIAL_GITHUB_URL) ?? "https://github.com/Kianibound" },
    { name: messages.public.socialLinkedin, src: "/social/linkedin.png", href: socialUrl(process.env.SOCIAL_LINKEDIN_URL) },
    { name: messages.public.socialTwitter, src: "/social/twitter.svg", href: socialUrl(process.env.SOCIAL_X_URL ?? process.env.SOCIAL_TWITTER_URL) ?? "https://x.com/darkblueroar" },
  ];
  return (
    <footer className="border-t border-border bg-[var(--nb-sheet)]">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4 sm:px-6">
        <p className="font-black">{messages.metadata.title}</p>
        <nav aria-label={messages.public.navigation} className="flex flex-wrap items-center gap-1">
          <Link href="/" prefetch={true} className="inline-flex min-h-11 items-center rounded-[12px] px-2.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">{messages.public.home}</Link>
          <Link href="/about" prefetch={true} className="inline-flex min-h-11 items-center rounded-[12px] px-2.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">{messages.public.about}</Link>
          <Link href="/contact" prefetch={true} className="inline-flex min-h-11 items-center rounded-[12px] px-2.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">{messages.public.contact}</Link>
        </nav>
        <p className="max-w-xl text-sm text-muted-foreground">{messages.public.footerDescription}</p>
        <p className="text-sm text-muted-foreground">{messages.public.footerCopyright}</p>
        <ul aria-label={messages.public.socialLinks} className="flex items-center gap-2 sm:ms-auto">
          {social
            .filter((item): item is typeof item & { href: string } => item.href !== null)
            .map(({ name, src, href }) => {
              const icon = <Image src={src} alt="" width={24} height={24} className="social-brand-icon size-[18px] object-contain" />;
              return (
                <li key={src}>
                  <a href={href} aria-label={name} target="_blank" rel="noopener noreferrer" className="inline-flex size-11 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">{icon}</a>
                </li>
              );
            })}
        </ul>
      </div>
    </footer>
  );
}

import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { AccountHeader } from "@/components/public/account-header";
import { PublicPrefetch } from "@/components/public/public-prefetch";
import { getPublicCategories } from "@/lib/categories";

/**
 * Public shell with no per-request private reads: the signed-in identity
 * (session cookie + no-store backend hop) used to opt this whole tree
 * out of static/ISR rendering. It now resolves in the AccountHeader
 * client island via the shared viewer context, so about/contact/
 * categories/tags/articles prerender and home/category/tag/search keep
 * only their searchParams dynamism on cached data. No account, CSRF or
 * bookmark data ever enters the static HTML.
 */
export default async function PublicLayout({
  children,
  accountEntry,
  mobileAccount,
}: {
  children: React.ReactNode;
  /** Test preview override; production resolves the real Nest identity. */
  accountEntry?: React.ReactNode;
  /** Test preview override; production derives it from the resolved account. */
  mobileAccount?: { canWrite: boolean } | null;
}) {
  // Public taxonomy is data-cached (300s, stale-while-revalidate), so
  // awaiting it here is ~free when warm and keeps the header complete
  // in the first paint.
  const categories = await getPublicCategories();
  return (
    <div className="notebook-scope flex min-h-svh flex-col">
      {accountEntry ? (
        <SiteHeader
          categories={categories}
          mobileAccount={mobileAccount ?? null}
          accountEntry={accountEntry}
        />
      ) : (
        <AccountHeader categories={categories} />
      )}
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-3 py-4 sm:px-6 sm:py-8"
      >
        <div className="nb-sheet min-h-96 py-7 pe-5 ps-12 sm:py-10 sm:pe-8 sm:ps-16">{children}</div>
      </main>
      <SiteFooter />
      <PublicPrefetch />
    </div>
  );
}

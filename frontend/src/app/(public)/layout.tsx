import { Suspense } from "react";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { AccountEntry } from "@/components/public/account-entry";
import { getPublicAccount } from "@/lib/auth/current-user";
import { getPublicCategories, type Category } from "@/lib/categories";

/**
 * The signed-in identity is the one private, uncacheable read on public
 * pages: it needs the session cookie plus a no-store backend hop
 * (~1s on Faable). It therefore streams in behind Suspense instead of
 * blocking the whole HTML shell — page content paints immediately and
 * only the account corner of the header waits for the session check.
 * Anonymous visitors resolve instantly (no cookie, no backend call).
 */
async function AccountHeader({ categories }: { categories: Category[] | null }) {
  const account = await getPublicAccount();
  return (
    <SiteHeader
      categories={categories}
      mobileAccount={
        account
          ? { canWrite: account.user.role === "AUTHOR" || account.user.role === "ADMIN" }
          : null
      }
      accountEntry={account ? <AccountEntry account={account} /> : undefined}
    />
  );
}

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
  // in the first paint. Only the account read streams.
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
        <Suspense
          fallback={
            <SiteHeader
              categories={categories}
              mobileAccount={null}
              accountEntry={
                // Reserve the account corner's space (zero layout shift)
                // without flashing login/register at signed-in users.
                <div aria-hidden="true" className="min-h-11 w-28 sm:w-40" />
              }
            />
          }
        >
          <AccountHeader categories={categories} />
        </Suspense>
      )}
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-3 py-4 sm:px-6 sm:py-8"
      >
        <div className="nb-sheet min-h-96 py-7 pe-5 ps-12 sm:py-10 sm:pe-8 sm:ps-16">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}

import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { AccountEntry } from "@/components/public/account-entry";
import { getPublicAccount } from "@/lib/auth/current-user";
import { getPublicCategories } from "@/lib/categories";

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
  const [account, categories] = await Promise.all([
    accountEntry ? Promise.resolve(null) : getPublicAccount(),
    getPublicCategories(),
  ]);
  const resolvedMobileAccount = accountEntry
    ? (mobileAccount ?? null)
    : account
      ? { canWrite: account.user.role === "AUTHOR" || account.user.role === "ADMIN" }
      : null;
  return (
    <div className="notebook-scope flex min-h-svh flex-col">
      <SiteHeader
        categories={categories}
        mobileAccount={resolvedMobileAccount}
        accountEntry={
          accountEntry ?? (account ? <AccountEntry account={account} /> : undefined)
        }
      />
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

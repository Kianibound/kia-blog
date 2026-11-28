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
    <div className="flex min-h-svh flex-col">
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
        className="mx-auto min-h-96 w-full max-w-5xl flex-1 px-4 pt-6.5 pb-11 sm:px-6 sm:pt-13 sm:pb-14"
      >
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}

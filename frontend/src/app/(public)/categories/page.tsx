import type { Metadata } from "next";
import { Suspense } from "react";
import { DiscoveryLoading } from "@/components/posts/discovery-loading";
import { TaxonomyIndex } from "@/components/posts/taxonomy-index";
import { messages } from "@/i18n/messages/fa";
import { getPublicCategories } from "@/lib/categories";

// ISR: public data is cached (lib fetches revalidate 300s) and article/
// taxonomy actions revalidatePath("/", "layout") on publish/edit, so
// changes still appear immediately. Search/filter params render
// dynamically on top of the cached data.
export const revalidate = 300;

export const metadata: Metadata = {
  title: messages.discovery.categoriesTitle,
  description: messages.discovery.categoriesDescription,
  alternates: { canonical: "/categories" },
};

async function CategoriesContent() {
  // Categories only — this page never pays for the tags read.
  const categories = await getPublicCategories();
  if (!categories)
    return (
      <div className="space-y-8">
        <h1 className="text-3xl leading-tight font-black">
          {messages.discovery.categoriesTitle}
        </h1>
        <p role="alert">{messages.discovery.taxonomyUnavailable}</p>
      </div>
    );
  return <TaxonomyIndex kind="categories" items={categories} />;
}

export default function CategoriesPage() {
  return (
    <Suspense fallback={<DiscoveryLoading />}>
      <CategoriesContent />
    </Suspense>
  );
}

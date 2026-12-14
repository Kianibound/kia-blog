import type { Metadata } from "next";
import { Suspense } from "react";
import { DiscoveryLoading } from "@/components/posts/discovery-loading";
import { TaxonomyIndex } from "@/components/posts/taxonomy-index";
import { messages } from "@/i18n/messages/fa";
import { getPublicTags } from "@/lib/taxonomy";

// ISR: public data is cached (lib fetches revalidate 300s) and article/
// taxonomy actions revalidatePath("/", "layout") on publish/edit, so
// changes still appear immediately. Search/filter params render
// dynamically on top of the cached data.
export const revalidate = 300;

export const metadata: Metadata = {
  title: messages.discovery.tagsTitle,
  description: messages.discovery.tagsDescription,
  alternates: { canonical: "/tags" },
};

async function TagsContent() {
  // Tags only — this page never pays for the categories read.
  const tags = await getPublicTags();
  if (!tags)
    return (
      <div className="space-y-8">
        <h1 className="text-3xl leading-tight font-black">
          {messages.discovery.tagsTitle}
        </h1>
        <p role="alert">{messages.discovery.taxonomyUnavailable}</p>
      </div>
    );
  return <TaxonomyIndex kind="tags" items={tags} />;
}

export default function TagsPage() {
  return (
    <Suspense fallback={<DiscoveryLoading />}>
      <TagsContent />
    </Suspense>
  );
}

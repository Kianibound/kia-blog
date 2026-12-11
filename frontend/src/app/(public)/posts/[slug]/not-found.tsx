import Link from "next/link";
import { messages } from "@/i18n/messages/fa";

export default function ArticleNotFound() {
  return (
    <div className="nb-sticky nb-sticky-note mx-auto min-h-64 max-w-3xl space-y-6 rounded-[12px] p-8">
      <h1 className="text-3xl font-black">{messages.article.notFound}</h1>
      <p>{messages.article.notFoundHelp}</p>
      <Link href="/" className="inline-flex min-h-11 items-center rounded-[12px] bg-brand px-5 font-bold text-brand-foreground hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">{messages.article.backToFeed}</Link>
    </div>
  );
}

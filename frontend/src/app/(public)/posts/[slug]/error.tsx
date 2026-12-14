"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { messages } from "@/i18n/messages/fa";

/**
 * Article fetch failure boundary. The page throws instead of returning
 * an error card, so this state is never ISR-cached as the article;
 * retry re-renders the route.
 */
export default function ArticleError({ reset }: { reset: () => void }) {
  return (
    <Card role="alert" className="mx-auto min-h-64 max-w-3xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold">{messages.article.error}</h1>
      <p>{messages.home.feedErrorHelp}</p>
      <Button
        type="button"
        size="lg"
        className="motion-reduce:transition-none"
        onClick={() => reset()}
      >
        {messages.home.retry}
      </Button>
    </Card>
  );
}

import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { messages } from "@/i18n/messages/fa";

export const metadata: Metadata = {
  title: messages.about.title,
  description: messages.about.introduction,
};

export default function About() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="space-y-6">
        <div className="space-y-4">
          <h1 className="text-3xl leading-tight font-black">{messages.about.title}</h1>
          <p className="text-muted-foreground">{messages.about.introduction}</p>
        </div>
        <div className="space-y-4 text-base leading-9 text-secondary-foreground">
          <p>{messages.about.purpose}</p>
          <p>{messages.about.second}</p>
          <p>{messages.about.third}</p>
        </div>
      </div>
      <Card soft className="nb-sticky nb-sticky-note space-y-4 border-0 p-6">
        <h2 id="about-purpose" className="text-lg leading-tight font-extrabold">{messages.about.purposeTitle}</h2>
        <p className="text-sm leading-8">{messages.about.invitation}</p>
      </Card>
    </div>
  );
}

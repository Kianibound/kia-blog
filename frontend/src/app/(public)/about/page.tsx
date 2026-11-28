import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { messages } from "@/i18n/messages/fa";

export const metadata: Metadata = {
  title: messages.about.title,
  description: messages.about.introduction,
};

export default function About() {
  return (
    <div className="grid gap-8.5 lg:grid-cols-5">
      <div className="space-y-6 lg:col-span-3">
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
      <Card soft className="space-y-4 p-5.5 lg:col-span-2">
        <h2 id="about-purpose" className="text-lg leading-tight font-extrabold">{messages.about.purposeTitle}</h2>
        <p className="text-sm leading-8 text-muted-foreground">{messages.about.invitation}</p>
      </Card>
    </div>
  );
}

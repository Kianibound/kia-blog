import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { ContactForm } from "@/components/public/contact-form";
import { messages } from "@/i18n/messages/fa";

export const metadata: Metadata = {
  title: messages.contact.title,
  description: messages.contact.description,
};

export default function Contact() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="space-y-6">
        <div className="space-y-4">
          <h1 className="text-3xl leading-tight font-black">{messages.contact.title}</h1>
          <p className="text-muted-foreground">{messages.contact.introduction}</p>
        </div>
        <Card className="p-6 sm:p-7">
          <ContactForm />
        </Card>
      </div>
      <Card soft className="nb-sticky nb-sticky-note space-y-4 border-0 p-6">
        <h2 className="text-lg leading-tight font-extrabold">{messages.contact.otherWaysTitle}</h2>
        <p className="text-sm leading-8">{messages.contact.otherWaysText}</p>
      </Card>
    </div>
  );
}

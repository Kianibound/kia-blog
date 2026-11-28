import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { ContactForm } from "@/components/public/contact-form";
import { messages } from "@/i18n/messages/fa";

export const metadata: Metadata = {
  title: messages.contact.title,
  description: messages.contact.unavailable,
};

export default function Contact() {
  return (
    <div className="grid gap-8.5 lg:grid-cols-5">
      <div className="space-y-6 lg:col-span-3">
        <div className="space-y-4">
          <h1 className="text-3xl leading-tight font-black">{messages.contact.title}</h1>
          <p className="text-muted-foreground">{messages.contact.introduction}</p>
        </div>
        <Card className="p-6 sm:p-7">
          <ContactForm />
        </Card>
      </div>
      <Card soft className="space-y-4 p-5.5 lg:col-span-2">
        <h2 className="text-lg leading-tight font-extrabold">{messages.contact.otherWaysTitle}</h2>
        <p className="text-sm leading-8 text-muted-foreground">{messages.contact.otherWaysText}</p>
      </Card>
    </div>
  );
}

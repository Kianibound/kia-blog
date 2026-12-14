import type { Metadata } from "next";
import Image from "next/image";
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
          <h1 className="text-3xl leading-[1.6] font-black">{messages.contact.title}</h1>
          <p className="text-muted-foreground">{messages.contact.introduction}</p>
        </div>
        <Card className="nb-contact-note border-0 p-6 sm:p-7">
          <span aria-hidden="true" className="nb-tape-strip" />
          <ContactForm />
        </Card>
      </div>
      <Card soft className="nb-sticky nb-sticky-note space-y-4 border-0 p-6">
        <h2 className="text-lg leading-[1.6] font-extrabold">{messages.contact.otherWaysTitle}</h2>
        <p className="text-sm leading-8">{messages.contact.otherWaysText}</p>
        <ul aria-label={messages.public.socialLinks} className="flex flex-wrap items-center gap-3">
          {[
            {
              name: messages.public.socialGithub,
              src: "/social/github.svg",
              href: "https://github.com/Kianibound",
            },
            {
              name: messages.public.socialTwitter,
              src: "/social/twitter.svg",
              href: "https://x.com/darkblueroar",
            },
          ].map(({ name, src, href }) => (
            <li key={href}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={name}
                className="inline-flex min-h-11 items-center gap-2.5 rounded-[12px] bg-[#22303c] px-4 py-2 text-sm font-bold text-white shadow-sm transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring motion-reduce:transition-none"
              >
                <Image src={src} alt="" width={24} height={24} className="size-5 object-contain" />
                {name}
              </a>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

"use client";

import { AtSign, MessageCircle } from "lucide-react";

import { property } from "@/data/property";
import { useLanguage } from "@/hooks/use-language";

export function Footer() {
  const { t, tr } = useLanguage();
  const { contact } = property;

  return (
    <footer className="mt-20 border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-display text-2xl">{property.shortName}</p>
          <p className="mt-1 text-sm text-muted-foreground">{tr(property.locationLabel)}</p>
          <p className="mt-4 text-xs text-muted-foreground">
            © 2026 {property.shortName}. {t.footer.rights} {t.footer.demo}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {t.footer.direct}
          </p>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <li>
              <a
                href={`https://wa.me/${contact.whatsappNumber}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 hover:text-primary"
              >
                <MessageCircle className="size-4" aria-hidden />
                {t.footer.whatsapp}
              </a>
            </li>
            <li>
              <a
                href={contact.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 hover:text-primary"
              >
                <AtSign className="size-4" aria-hidden />
                {contact.instagramHandle.replace(/^@/, "")}
              </a>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}

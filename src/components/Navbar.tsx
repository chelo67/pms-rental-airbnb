"use client";

import { property } from "@/data/property";
import { useLanguage } from "@/hooks/use-language";
import { cn } from "@/lib/utils";

const LANGS = ["es", "en", "pt"] as const;

export function Navbar() {
  const { lang, setLang, t } = useLanguage();
  const links = [
    { href: "#galeria", label: t.nav.gallery },
    { href: "#comodidades", label: t.nav.amenities },
    { href: "#ubicacion", label: t.nav.location },
    { href: "#resenas", label: t.nav.reviews },
  ];

  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b bg-background/85 backdrop-blur-md">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <a
          href="#top"
          aria-label={`${property.shortName} · ${t.nav.home}`}
          className="font-display text-xl tracking-tight"
        >
          {property.shortName}
        </a>
        <ul className="hidden items-center gap-8 text-sm text-muted-foreground md:flex">
          {links.map((link) => (
            <li key={link.href}>
              <a href={link.href} className="transition-colors hover:text-foreground">
                {link.label}
              </a>
            </li>
          ))}
        </ul>
        <div
          role="group"
          aria-label={t.nav.languageLabel}
          className="flex shrink-0 items-center rounded-full border bg-card p-0.5 text-xs font-medium"
        >
          {LANGS.map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={lang === code}
              onClick={() => setLang(code)}
              className={cn(
                "min-h-8 rounded-full px-3 transition-colors",
                lang === code
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {code.toUpperCase()}
            </button>
          ))}
        </div>
      </nav>
    </header>
  );
}

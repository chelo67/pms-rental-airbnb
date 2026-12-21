"use client";

import { Footprints, ShieldCheck } from "lucide-react";

import { property } from "@/data/property";
import { useLanguage } from "@/hooks/use-language";

import { nearbyIcons } from "./icons";

export function Location() {
  const { t, tr } = useLanguage();
  const { location } = property;

  return (
    <section id="ubicacion" className="scroll-mt-24 border-t pt-12">
      <h2 className="font-display text-2xl sm:text-3xl">{t.sections.location}</h2>
      <p className="mt-2 text-muted-foreground">{t.sections.locationIntro}</p>

      <div className="mt-6 overflow-hidden rounded-2xl border bg-muted">
        <iframe
          src={location.mapEmbedUrl}
          title={t.sections.mapTitle}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          className="block aspect-[4/3] w-full sm:aspect-[16/9]"
        />
      </div>

      <p className="mt-4 font-medium">{tr(location.areaLabel)}</p>
      <p className="mt-2 flex items-start gap-2 rounded-xl bg-accent px-4 py-3 text-sm text-accent-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
        {t.sections.exactAddress}
      </p>

      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {location.nearby.map((spot) => {
          const Icon = nearbyIcons[spot.icon];
          return (
            <li
              key={spot.place.es}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-card px-4 py-3"
            >
              <Icon className="size-5 text-primary" aria-hidden />
              <span className="text-sm font-medium">{tr(spot.place)}</span>
              <span className="flex items-center gap-1 text-sm whitespace-nowrap text-muted-foreground">
                <Footprints className="size-3.5" aria-hidden />
                {t.sections.walking(spot.walkMinutes)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

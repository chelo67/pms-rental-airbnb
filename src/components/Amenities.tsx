"use client";

import { property } from "@/data/property";
import { useLanguage } from "@/hooks/use-language";

import { amenityIcons } from "./icons";

export function Amenities() {
  const { t, tr } = useLanguage();

  return (
    <section id="comodidades" className="scroll-mt-24 border-t pt-12">
      <h2 className="font-display text-2xl sm:text-3xl">{t.sections.amenities}</h2>
      <p className="mt-2 text-muted-foreground">{t.sections.amenitiesIntro}</p>
      <ul className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {property.amenities.map((amenity) => {
          const Icon = amenityIcons[amenity.icon];
          return (
            <li key={amenity.icon} className="flex items-start gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                <Icon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="font-medium">{tr(amenity.title)}</p>
                <p className="text-sm text-muted-foreground">{tr(amenity.detail)}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

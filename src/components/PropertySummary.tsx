"use client";

import { property } from "@/data/property";
import { useLanguage } from "@/hooks/use-language";

import { summaryIcons } from "./icons";

export function PropertySummary() {
  const { t, tr } = useLanguage();
  const { summary, description } = property;

  return (
    <section>
      <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-4">
        {summary.map((item) => {
          const Icon = summaryIcons[item.icon];
          return (
            <li key={item.icon} className="flex flex-col gap-2 bg-card p-4">
              <Icon className="size-5 text-primary" aria-hidden />
              <span className="text-sm leading-snug">{tr(item.label)}</span>
            </li>
          );
        })}
      </ul>

      <div className="mt-10 space-y-8">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl">{t.sections.aboutSpace}</h2>
          <div className="mt-4 space-y-4 leading-relaxed text-muted-foreground">
            {description.space.map((paragraph) => (
              <p key={paragraph.es}>{tr(paragraph)}</p>
            ))}
          </div>
        </div>
        <div>
          <h2 className="font-display text-2xl sm:text-3xl">{t.sections.aboutNeighborhood}</h2>
          <div className="mt-4 space-y-4 leading-relaxed text-muted-foreground">
            {description.neighborhood.map((paragraph) => (
              <p key={paragraph.es}>{tr(paragraph)}</p>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

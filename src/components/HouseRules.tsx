"use client";

import { property } from "@/data/property";
import { useLanguage } from "@/hooks/use-language";

import { ruleIcons } from "./icons";

export function HouseRules() {
  const { t, tr } = useLanguage();

  return (
    <section className="border-t pt-12">
      <h2 className="font-display text-2xl sm:text-3xl">{t.sections.rules}</h2>
      <ul className="mt-6 divide-y rounded-2xl border bg-card">
        {property.rules.map((rule) => {
          const Icon = ruleIcons[rule.icon];
          return (
            <li
              key={rule.icon}
              className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 px-4 py-3.5 sm:grid-cols-[auto_10rem_minmax(0,1fr)]"
            >
              <Icon className="row-span-2 size-5 text-primary sm:row-span-1" aria-hidden />
              <p className="font-medium">{tr(rule.title)}</p>
              <p className="col-start-2 text-sm text-muted-foreground sm:col-start-3 sm:text-base">
                {tr(rule.detail)}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

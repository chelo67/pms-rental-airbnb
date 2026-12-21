"use client";

import { Star } from "lucide-react";

import { property } from "@/data/property";
import { useLanguage } from "@/hooks/use-language";

export function Reviews() {
  const { t, tr } = useLanguage();
  const { rating, reviews } = property;

  return (
    <section id="resenas" className="scroll-mt-24 border-t pt-12">
      <h2 className="font-display text-2xl sm:text-3xl">{t.sections.reviews}</h2>
      <div className="mt-4 flex items-end gap-4">
        <p className="font-display text-6xl leading-none">
          {rating.score.toFixed(1)}
          <span className="ml-1 font-sans text-base text-muted-foreground">
            {t.sections.outOfFive}
          </span>
        </p>
        <div className="pb-1">
          <div className="flex gap-0.5" aria-hidden>
            {Array.from({ length: 5 }, (_, i) => (
              <Star key={i} className="size-4 fill-star text-star" />
            ))}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.sections.reviewsIntro(rating.count)}
          </p>
        </div>
      </div>

      <ul className="mt-8 grid gap-4 md:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
        {reviews.map((review) => (
          <li key={review.name} className="flex flex-col rounded-2xl border bg-card p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-0.5" aria-label={`${review.rating} ${t.sections.outOfFive}`}>
                {Array.from({ length: review.rating }, (_, i) => (
                  <Star key={i} className="size-3.5 fill-star text-star" aria-hidden />
                ))}
              </div>
              <span className="text-xs text-muted-foreground">
                {t.sections.viaSource(review.source)}
              </span>
            </div>
            <blockquote className="mt-3 flex-1 text-sm leading-relaxed">
              “{tr(review.text)}”
            </blockquote>
            <div className="mt-4 border-t pt-3">
              <p className="text-sm font-medium">{review.name}</p>
              <p className="text-xs text-muted-foreground">
                {tr(review.origin)} · {tr(review.date)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

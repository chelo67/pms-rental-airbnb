"use client";

import { MessageCircle, Minus, Plus, RefreshCw } from "lucide-react";

import { property } from "@/data/property";
import type { BookingState } from "@/hooks/use-booking";
import { useLanguage } from "@/hooks/use-language";
import { buildWhatsAppUrl, formatDay, formatMoney } from "@/lib/booking";
import { cn } from "@/lib/utils";

import { BookingCalendar } from "./BookingCalendar";

const stepper =
  "flex size-9 items-center justify-center rounded-full border transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40";
const ctaClass =
  "flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors";

export function BookingCard({ booking, className }: { booking: BookingState; className?: string }) {
  const { t, tr } = useLanguage();
  const { pricing, maxGuests, contact } = property;
  const { selection, quote, guests, setGuests, clearDates } = booking;
  const money = (amount: number) => formatMoney(amount, pricing.currency);

  const whatsappUrl =
    quote && selection.checkIn && selection.checkOut
      ? buildWhatsAppUrl(
          contact.whatsappNumber,
          t.booking.whatsappMessage({
            name: tr(property.name),
            checkIn: formatDay(selection.checkIn, t.locale, "long"),
            checkOut: formatDay(selection.checkOut, t.locale, "long"),
            nights: quote.nights,
            guests,
            total: money(quote.total),
          }),
        )
      : null;

  const dateCells = [
    { label: t.booking.checkIn, value: selection.checkIn },
    { label: t.booking.checkOut, value: selection.checkOut },
  ];

  return (
    <div className={cn("space-y-5", className)}>
      <p className="flex items-baseline gap-1.5">
        <span className="font-display text-3xl">{money(pricing.nightly)}</span>
        <span className="text-sm text-muted-foreground">/ {t.booking.perNight}</span>
      </p>

      <div>
        <div className="grid grid-cols-2 divide-x overflow-hidden rounded-xl border">
          {dateCells.map((cell) => (
            <div key={cell.label} className="px-3 py-2.5">
              <p className="text-[0.6875rem] font-medium tracking-wide text-muted-foreground uppercase">
                {cell.label}
              </p>
              <p className={cn("text-sm", !cell.value && "text-muted-foreground")}>
                {cell.value ? formatDay(cell.value, t.locale) : t.booking.pickDate}
              </p>
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground">
            <RefreshCw className="size-3" aria-hidden />
            {t.booking.synced}
          </p>
          {selection.checkIn && (
            <button
              type="button"
              onClick={clearDates}
              className="text-xs whitespace-nowrap text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              {t.booking.clearDates}
            </button>
          )}
        </div>
      </div>

      <BookingCalendar booking={booking} />

      <div className="flex items-center justify-between border-t pt-4">
        <div>
          <p className="text-sm font-medium">{t.booking.guests}</p>
          <p className="text-xs text-muted-foreground">{t.booking.guestsMax(maxGuests)}</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label={t.booking.fewerGuests}
            disabled={guests <= 1}
            onClick={() => setGuests(guests - 1)}
            className={stepper}
          >
            <Minus className="size-4" />
          </button>
          <span
            className="w-4 text-center tabular-nums"
            aria-live="polite"
            data-testid="guest-count"
          >
            {guests}
          </span>
          <button
            type="button"
            aria-label={t.booking.moreGuests}
            disabled={guests >= maxGuests}
            onClick={() => setGuests(guests + 1)}
            className={stepper}
          >
            <Plus className="size-4" />
          </button>
        </div>
      </div>

      {quote && (
        <dl className="space-y-2 border-t pt-4 text-sm" data-testid="quote">
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">
              {money(pricing.nightly)} × {t.booking.nights(quote.nights)}
            </dt>
            <dd className="tabular-nums">{money(quote.subtotal)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{t.booking.cleaning}</dt>
            <dd className="tabular-nums">{money(quote.cleaningFee)}</dd>
          </div>
          <div className="flex justify-between gap-4 border-t pt-3 text-base font-medium">
            <dt>{t.booking.total}</dt>
            <dd className="tabular-nums" data-testid="quote-total">
              {money(quote.total)}
            </dd>
          </div>
        </dl>
      )}

      <div>
        {whatsappUrl ? (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(ctaClass, "hover:bg-primary/90")}
          >
            <MessageCircle className="size-4" aria-hidden />
            {t.booking.cta}
          </a>
        ) : (
          <>
            <button type="button" disabled className={cn(ctaClass, "opacity-50")}>
              <MessageCircle className="size-4" aria-hidden />
              {t.booking.cta}
            </button>
            <p className="mt-2 text-center text-xs text-muted-foreground">{t.booking.ctaHint}</p>
          </>
        )}
        <p className="mt-3 text-center text-xs leading-relaxed text-muted-foreground">
          {t.booking.note}
        </p>
      </div>
    </div>
  );
}

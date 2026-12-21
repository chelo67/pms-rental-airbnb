"use client";

import { useState } from "react";

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { property } from "@/data/property";
import type { BookingState } from "@/hooks/use-booking";
import { useLanguage } from "@/hooks/use-language";
import { formatDay, formatMoney } from "@/lib/booking";

import { BookingCard } from "./BookingCard";

/** Phone-only bar that keeps the price in view and opens the full booking card. */
export function MobileBookingBar({ booking }: { booking: BookingState }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const { pricing } = property;
  const { selection, quote } = booking;

  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="min-w-0">
            {quote && selection.checkIn && selection.checkOut ? (
              <>
                <p className="truncate font-medium">
                  {formatMoney(quote.total, pricing.currency)}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    · {t.booking.nights(quote.nights)}
                  </span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {formatDay(selection.checkIn, t.locale, "short")} –{" "}
                  {formatDay(selection.checkOut, t.locale, "short")}
                </p>
              </>
            ) : (
              <>
                <p className="truncate font-medium">
                  {formatMoney(pricing.nightly, pricing.currency)}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    / {t.booking.perNight}
                  </span>
                </p>
                <p className="truncate text-xs text-muted-foreground">{t.booking.synced}</p>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="min-h-11 shrink-0 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {quote ? t.booking.reserve : t.booking.checkAvailability}
          </button>
        </div>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          className="max-h-[92dvh] overflow-y-auto rounded-t-3xl px-5 pb-8"
        >
          <SheetHeader className="text-left">
            <SheetTitle className="font-display text-xl font-normal">
              {t.booking.sheetTitle}
            </SheetTitle>
          </SheetHeader>
          <BookingCard booking={booking} />
        </SheetContent>
      </Sheet>
    </>
  );
}

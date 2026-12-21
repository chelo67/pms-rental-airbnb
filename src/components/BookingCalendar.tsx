"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import type { BookingState } from "@/hooks/use-booking";
import { useLanguage } from "@/hooks/use-language";
import { formatDay, isDaySelectable, toISO } from "@/lib/booking";
import { cn } from "@/lib/utils";

/** How many months ahead the calendar lets visitors browse. */
const MAX_MONTHS_AHEAD = 11;

const navButton =
  "flex size-9 items-center justify-center rounded-full border transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40";

export function BookingCalendar({ booking }: { booking: BookingState }) {
  const { t } = useLanguage();
  const { today, blocked, selection, selectDay } = booking;
  const [monthOffset, setMonthOffset] = useState(0);

  // The visitor's "today" is only known in the browser; hold the space until then.
  if (!today) return <div className="h-[19.5rem] animate-pulse rounded-xl bg-muted" aria-hidden />;

  const [yearText = "1970", monthText = "01"] = today.split("-");
  const first = new Date(Date.UTC(Number(yearText), Number(monthText) - 1 + monthOffset, 1));
  const year = first.getUTCFullYear();
  const month = first.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  // Weeks start on Monday.
  const leadingBlanks = (first.getUTCDay() + 6) % 7;
  const monthLabel = new Intl.DateTimeFormat(t.locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(first);

  return (
    <div>
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label={t.booking.previousMonth}
          disabled={monthOffset === 0}
          onClick={() => setMonthOffset((value) => value - 1)}
          className={navButton}
        >
          <ChevronLeft className="size-4" />
        </button>
        <p className="text-sm font-medium capitalize" aria-live="polite">
          {monthLabel}
        </p>
        <button
          type="button"
          aria-label={t.booking.nextMonth}
          disabled={monthOffset >= MAX_MONTHS_AHEAD}
          onClick={() => setMonthOffset((value) => value + 1)}
          className={navButton}
        >
          <ChevronRight className="size-4" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-7 text-center text-xs text-muted-foreground" aria-hidden>
        {t.booking.weekdays.map((day, i) => (
          <span key={i} className="py-1">
            {day}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1">
        {Array.from({ length: leadingBlanks }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const iso = toISO(year, month, i + 1);
          const isBlocked = blocked.has(iso);
          const selectable = isDaySelectable(iso, today, blocked);
          const isStart = iso === selection.checkIn;
          const isEnd = iso === selection.checkOut;
          const inRange =
            selection.checkIn !== null &&
            selection.checkOut !== null &&
            iso > selection.checkIn &&
            iso < selection.checkOut;
          const status = isBlocked
            ? ` · ${t.booking.unavailable}`
            : isStart
              ? ` · ${t.booking.checkIn}`
              : isEnd
                ? ` · ${t.booking.checkOut}`
                : "";

          return (
            <button
              key={iso}
              type="button"
              data-day={iso}
              disabled={!selectable}
              aria-pressed={isStart || isEnd}
              aria-label={`${formatDay(iso, t.locale, "long")}${status}`}
              onClick={() => selectDay(iso)}
              className={cn(
                "flex h-10 items-center justify-center text-sm tabular-nums transition-colors",
                selectable && !isStart && !isEnd && !inRange && "rounded-full hover:bg-accent",
                inRange && "bg-accent text-accent-foreground",
                isStart && "rounded-l-full bg-primary font-medium text-primary-foreground",
                isEnd && "rounded-r-full bg-primary font-medium text-primary-foreground",
                isStart && selection.checkOut === null && "rounded-r-full",
                isBlocked && "rounded-md bg-muted text-muted-foreground/60 line-through",
                !selectable && !isBlocked && "text-muted-foreground/40",
              )}
            >
              {i + 1}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-muted ring-1 ring-border" aria-hidden />
          {t.booking.unavailable}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-full bg-primary" aria-hidden />
          {t.booking.selected}
        </span>
      </div>
    </div>
  );
}

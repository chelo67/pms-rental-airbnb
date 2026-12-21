"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { property } from "@/data/property";
import {
  calcQuote,
  localTodayISO,
  nextSelection,
  resolveBlockedDates,
  type Selection,
} from "@/lib/booking";

const EMPTY: Selection = { checkIn: null, checkOut: null };

/** Shared booking state for the sticky card and the mobile bar. */
export function useBooking() {
  // Today depends on the visitor's clock, so it is only known after hydration.
  const [today, setToday] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(EMPTY);
  const [guests, setGuests] = useState(2);

  useEffect(() => {
    setToday(localTodayISO());
  }, []);

  const blocked = useMemo(
    () =>
      today ? resolveBlockedDates(today, property.availability.blockedRanges) : new Set<string>(),
    [today],
  );

  const selectDay = useCallback(
    (day: string) => {
      if (!today) return;
      setSelection((current) => nextSelection(current, day, today, blocked));
    },
    [today, blocked],
  );

  const clearDates = useCallback(() => setSelection(EMPTY), []);

  const quote =
    selection.checkIn && selection.checkOut
      ? calcQuote(selection.checkIn, selection.checkOut, property.pricing)
      : null;

  return { today, blocked, selection, selectDay, clearDates, guests, setGuests, quote };
}

export type BookingState = ReturnType<typeof useBooking>;

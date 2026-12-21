/**
 * Booking rules. Days are "YYYY-MM-DD" strings handled in UTC, so they compare
 * correctly as plain strings and never shift with the visitor's timezone.
 */

const DAY_MS = 86_400_000;

export type Selection = { checkIn: string | null; checkOut: string | null };
export type Pricing = { currency: string; nightly: number; cleaningFee: number };
export type Quote = { nights: number; subtotal: number; cleaningFee: number; total: number };

export function toISO(year: number, monthIndex: number, day: number): string {
  return new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
}

function toTime(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

export function addDays(iso: string, days: number): string {
  return new Date(toTime(iso) + days * DAY_MS).toISOString().slice(0, 10);
}

export function diffNights(checkIn: string, checkOut: string): number {
  return Math.round((toTime(checkOut) - toTime(checkIn)) / DAY_MS);
}

/** Today in the visitor's own calendar. */
export function localTodayISO(now: Date = new Date()): string {
  return toISO(now.getFullYear(), now.getMonth(), now.getDate());
}

export function resolveBlockedDates(
  today: string,
  ranges: { fromOffset: number; toOffset: number }[],
): Set<string> {
  const blocked = new Set<string>();
  for (const range of ranges) {
    for (let offset = range.fromOffset; offset <= range.toOffset; offset++) {
      blocked.add(addDays(today, offset));
    }
  }
  return blocked;
}

/** A day can be picked when it is not in the past and not already booked. */
export function isDaySelectable(day: string, today: string, blocked: Set<string>): boolean {
  return day >= today && !blocked.has(day);
}

/** A stay is valid when it lasts at least one night and touches no booked or past day. */
export function isRangeAvailable(
  checkIn: string,
  checkOut: string,
  today: string,
  blocked: Set<string>,
): boolean {
  if (checkOut <= checkIn || checkIn < today) return false;
  for (let day = checkIn; day <= checkOut; day = addDays(day, 1)) {
    if (blocked.has(day)) return false;
  }
  return true;
}

/** Applies a calendar click: first click sets check-in, a valid later click sets check-out. */
export function nextSelection(
  current: Selection,
  day: string,
  today: string,
  blocked: Set<string>,
): Selection {
  if (!isDaySelectable(day, today, blocked)) return current;
  if (
    current.checkIn &&
    !current.checkOut &&
    isRangeAvailable(current.checkIn, day, today, blocked)
  ) {
    return { checkIn: current.checkIn, checkOut: day };
  }
  return { checkIn: day, checkOut: null };
}

/** Total = nights × nightly price + one cleaning fee. */
export function calcQuote(checkIn: string, checkOut: string, pricing: Pricing): Quote {
  const nights = diffNights(checkIn, checkOut);
  const subtotal = nights * pricing.nightly;
  return {
    nights,
    subtotal,
    cleaningFee: pricing.cleaningFee,
    total: subtotal + pricing.cleaningFee,
  };
}

export function formatMoney(amount: number, currency: string): string {
  return `${currency} $${amount}`;
}

export function formatDay(
  iso: string,
  locale: string,
  style: "short" | "medium" | "long" = "medium",
): string {
  const options: Intl.DateTimeFormatOptions =
    style === "short"
      ? { day: "numeric", month: "short" }
      : style === "medium"
        ? { day: "numeric", month: "short", year: "numeric" }
        : { weekday: "long", day: "numeric", month: "long", year: "numeric" };
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
    new Date(toTime(iso)),
  );
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

import { describe, expect, it } from "vitest";

import { property } from "@/data/property";
import { ui } from "@/data/ui";
import {
  buildWhatsAppUrl,
  calcQuote,
  isDaySelectable,
  isRangeAvailable,
  nextSelection,
  resolveBlockedDates,
} from "@/lib/booking";
import { findFaq } from "@/lib/concierge";

const today = "2027-01-10";
const blocked = resolveBlockedDates(today, [{ fromOffset: 5, toOffset: 6 }]); // Jan 15 and 16

describe("booking total", () => {
  it("is nights × USD 65 plus the one-time USD 25 cleaning fee", () => {
    const quote = calcQuote("2027-01-11", "2027-01-14", property.pricing);
    expect(quote.nights).toBe(3);
    expect(quote.total).toBe(3 * 65 + 25);
  });
});

describe("date availability", () => {
  it("rejects past days and blocked days", () => {
    expect(isDaySelectable("2027-01-09", today, blocked)).toBe(false);
    expect(isDaySelectable("2027-01-15", today, blocked)).toBe(false);
    expect(isDaySelectable("2027-01-12", today, blocked)).toBe(true);
  });

  it("rejects a stay that crosses blocked days", () => {
    expect(isRangeAvailable("2027-01-13", "2027-01-18", today, blocked)).toBe(false);
    expect(isRangeAvailable("2027-01-11", "2027-01-14", today, blocked)).toBe(true);
  });

  it("restarts the selection when the second click would cross blocked days", () => {
    const first = nextSelection({ checkIn: null, checkOut: null }, "2027-01-13", today, blocked);
    expect(first).toEqual({ checkIn: "2027-01-13", checkOut: null });
    expect(nextSelection(first, "2027-01-18", today, blocked)).toEqual({
      checkIn: "2027-01-18",
      checkOut: null,
    });
    expect(nextSelection(first, "2027-01-14", today, blocked)).toEqual({
      checkIn: "2027-01-13",
      checkOut: "2027-01-14",
    });
  });
});

describe("WhatsApp request", () => {
  const details = {
    name: "Loft Botánico – Palermo Soho",
    checkIn: "11 ene 2027",
    checkOut: "14 ene 2027",
    nights: 3,
    guests: 2,
    total: "USD $220",
  };

  it("goes to the host number with the stay details in Spanish", () => {
    const url = buildWhatsAppUrl("5491100000000", ui.es.booking.whatsappMessage(details));
    expect(url.startsWith("https://wa.me/5491100000000?text=")).toBe(true);
    const text = decodeURIComponent(url.split("?text=")[1] ?? "");
    expect(text).toContain("Loft Botánico – Palermo Soho");
    expect(text).toContain("Huéspedes: 2");
    expect(text).toContain("Total estimado: USD $220");
  });

  it("is written in English when English is active", () => {
    const text = ui.en.booking.whatsappMessage(details);
    expect(text).toContain("Guests: 2");
    expect(text).toContain("Estimated total: USD $220");
  });
});

describe("concierge answers", () => {
  const faqs = property.concierge.faqs;

  it("matches questions in either language, with or without accents", () => {
    expect(findFaq("¿Tiene calefacción?", faqs)?.id).toBe("climate");
    expect(findFaq("what is the wifi password", faqs)?.id).toBe("wifi");
    expect(findFaq("How does check-in work?", faqs)?.id).toBe("checkin");
  });

  it("returns nothing for a question it has no answer for", () => {
    expect(findFaq("¿Hay pileta?", faqs)).toBeNull();
  });
});

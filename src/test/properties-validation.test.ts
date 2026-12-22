import { describe, expect, it } from "vitest";

import {
  buildLocalizedParagraphs,
  buildLocalizedText,
  canManageProperties,
  getLocalizedText,
  propertyFormSchema,
  ruleFormSchema,
  unitFormSchema,
} from "@/lib/properties/validation";

describe("properties validation helpers", () => {
  it("builds and resolves localized ES/EN/PT objects", () => {
    const text = buildLocalizedText(" Hola ", "", " Olá ");
    expect(text).toEqual({ es: "Hola", pt: "Olá" });
    expect(getLocalizedText(text, "en")).toBe("Hola");
    expect(getLocalizedText(text, "pt")).toBe("Olá");
  });

  it("splits paragraphs into localized arrays", () => {
    const result = buildLocalizedParagraphs(
      "Uno\n\nDos",
      "One\n\nTwo",
      "Um\n\nDois",
    );
    expect(result).toEqual([
      { es: "Uno", en: "One", pt: "Um" },
      { es: "Dos", en: "Two", pt: "Dois" },
    ]);
  });

  it("checks management roles properly", () => {
    expect(canManageProperties("owner")).toBe(true);
    expect(canManageProperties("admin")).toBe(true);
    expect(canManageProperties("manager")).toBe(true);
    expect(canManageProperties("housekeeping")).toBe(false);
    expect(canManageProperties("maintenance")).toBe(false);
    expect(canManageProperties(null)).toBe(false);
  });

  it("validates property, unit, and rule schemas", () => {
    expect(
      propertyFormSchema.safeParse({
        shortName: "Loft Botánico",
        defaultLanguage: "es",
        status: "draft",
        checkInFrom: "15:00",
        checkOutUntil: "11:00",
        mapEmbedUrl: "https://www.google.com/maps/embed?pb=123",
      }).success,
    ).toBe(true);

    expect(
      propertyFormSchema.safeParse({
        shortName: "Loft Botánico",
        checkInFrom: "15:00",
        checkOutUntil: "11:00",
        mapEmbedUrl: "https://evil.example.com/map",
      }).success,
    ).toBe(false);

    expect(
      unitFormSchema.safeParse({
        nameEs: "Depto A",
        unitType: "apartment",
        maxGuests: "4",
        bedrooms: "1",
        bathrooms: "1.5",
        baseNightlyRate: "95",
        cleaningFee: "25",
        currency: "usd",
        minNights: "2",
        maxNights: "14",
      }).success,
    ).toBe(true);

    expect(
      unitFormSchema.safeParse({
        nameEs: "Depto A",
        maxGuests: "4",
        bedrooms: "1",
        bathrooms: "1",
        baseNightlyRate: "95",
        currency: "USD",
        minNights: "5",
        maxNights: "2",
      }).success,
    ).toBe(false);

    expect(
      ruleFormSchema.safeParse({
        iconKey: "pets",
        titleEs: "Mascotas",
        detailEs: "No se admiten mascotas.",
      }).success,
    ).toBe(true);
  });
});

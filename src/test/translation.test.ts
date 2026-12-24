import { describe, expect, it, vi } from "vitest";

import { translateFieldsToEnPt } from "@/lib/i18n/translator";
import { TranslationServiceError, type TranslationProvider } from "@/lib/i18n/types";

describe("AI translation service", () => {
  it("translates Spanish fields to EN and PT in a single batch call", async () => {
    const translateBatch = vi.fn(async () => ({
      provider: "mock",
      model: "mock-flash-lite",
      translations: {
        name: { en: "Botanical Loft", pt: "Loft Botânico" },
        tagline: { en: "Sunny two-room loft", pt: "Loft iluminado de dois ambientes" },
      },
    }));
    const provider: TranslationProvider = { name: "mock", translateBatch };

    const outcome = await translateFieldsToEnPt(
      [
        { key: "name", es: "Loft Botánico", current: {} },
        { key: "tagline", es: "Loft luminoso de dos ambientes", current: {} },
      ],
      { provider },
    );

    expect(translateBatch).toHaveBeenCalledTimes(1);
    expect(outcome.status).toBe("translated");
    expect(outcome.translatedKeys).toEqual(["name", "tagline"]);
    expect(outcome.translations["name"]).toEqual({
      en: "Botanical Loft",
      pt: "Loft Botânico",
    });
  });

  it("skips fields that already have EN/PT when Spanish did not change", async () => {
    const translateBatch = vi.fn(async () => ({
      provider: "mock",
      model: "mock-flash-lite",
      translations: {},
    }));
    const provider: TranslationProvider = { name: "mock", translateBatch };

    const outcome = await translateFieldsToEnPt(
      [
        {
          key: "name",
          es: "Loft Botánico",
          previousEs: "Loft Botánico",
          current: { en: "Botanical Loft", pt: "Loft Botânico" },
        },
      ],
      { provider },
    );

    expect(translateBatch).not.toHaveBeenCalled();
    expect(outcome.status).toBe("skipped");
    expect(outcome.skippedKeys).toEqual(["name"]);
  });

  it("re-translates only changed fields when Spanish is edited", async () => {
    const translateBatch = vi.fn(async (fields) => ({
      provider: "mock",
      model: "mock-flash-lite",
      translations: Object.fromEntries(
        fields.map((f: { key: string }) => [f.key, { en: "Updated EN", pt: "Updated PT" }]),
      ),
    }));
    const provider: TranslationProvider = { name: "mock", translateBatch };

    const outcome = await translateFieldsToEnPt(
      [
        {
          key: "name",
          es: "Loft Botánico",
          previousEs: "Loft Botánico",
          current: { en: "Botanical Loft", pt: "Loft Botânico" },
        },
        {
          key: "tagline",
          es: "Nuevo subtítulo con balcón",
          previousEs: "Subtítulo anterior",
          current: { en: "Old subtitle", pt: "Subtítulo antigo" },
        },
      ],
      { provider },
    );

    expect(translateBatch).toHaveBeenCalledTimes(1);
    expect(outcome.translatedKeys).toEqual(["tagline"]);
    expect(outcome.skippedKeys).toEqual(["name"]);
  });

  it("returns a graceful error without throwing when provider fails", async () => {
    const provider: TranslationProvider = {
      name: "mock",
      translateBatch: vi.fn(async () => {
        throw new TranslationServiceError("PROVIDER_ERROR", "Quota exceeded");
      }),
    };

    const outcome = await translateFieldsToEnPt(
      [{ key: "name", es: "Loft Botánico", current: {} }],
      { provider },
    );

    expect(outcome.status).toBe("error");
    expect(outcome.errorCode).toBe("PROVIDER_ERROR");
    expect(outcome.errorMessage).toContain("Quota exceeded");
    expect(outcome.translations).toEqual({});
  });
});

import { GeminiTranslationProvider } from "./providers/gemini";
import {
  TranslationServiceError,
  type TranslateBatchOutcome,
  type TranslationFieldInput,
  type TranslationPair,
  type TranslationProvider,
} from "./types";

export interface ExistingTranslationEntry {
  es?: string | null | undefined;
  en?: string | null | undefined;
  pt?: string | null | undefined;
}

export interface SmartTranslationRequestField extends TranslationFieldInput {
  current?: ExistingTranslationEntry | undefined;
  /** Previous Spanish text stored in DB to detect changes */
  previousEs?: string | null | undefined;
  /** True when user explicitly asked to overwrite existing/manual translations */
  force?: boolean | undefined;
}

export function getTranslationProvider(
  override?: TranslationProvider,
): TranslationProvider {
  if (override) {
    return override;
  }

  const configured = (process.env["TRANSLATION_PROVIDER"] ?? "gemini").toLowerCase();
  switch (configured) {
    case "gemini":
    default:
      return new GeminiTranslationProvider();
  }
}

function normalize(val: string | null | undefined): string {
  return (val ?? "").trim();
}

/**
 * Translates Spanish fields into English and Portuguese in a single batch call.
 * Cost-optimization rules:
 * - Skips empty Spanish inputs.
 * - Skips fields where EN & PT already exist AND Spanish did not change (unless force=true).
 * - Never throws: returns error details so callers can still save Spanish content.
 */
export async function translateFieldsToEnPt(
  fields: SmartTranslationRequestField[],
  options?: { provider?: TranslationProvider | undefined },
): Promise<TranslateBatchOutcome> {
  const toTranslate: TranslationFieldInput[] = [];
  const skippedKeys: string[] = [];

  for (const field of fields) {
    const es = normalize(field.es);
    if (!es) {
      skippedKeys.push(field.key);
      continue;
    }

    const currentEn = normalize(field.current?.en);
    const currentPt = normalize(field.current?.pt);
    const previousEs = normalize(field.previousEs);
    const hasBothTargets = currentEn.length > 0 && currentPt.length > 0;
    const esChanged = field.previousEs !== undefined && es !== previousEs;

    if (field.force || !hasBothTargets || esChanged) {
      toTranslate.push({
        key: field.key,
        es,
        context: field.context,
      });
    } else {
      skippedKeys.push(field.key);
    }
  }

  if (toTranslate.length === 0) {
    return {
      status: "skipped",
      translations: {},
      translatedKeys: [],
      skippedKeys,
    };
  }

  const provider = getTranslationProvider(options?.provider);

  try {
    const result = await provider.translateBatch(toTranslate);
    const cleanTranslations: Record<string, TranslationPair> = {};
    const translatedKeys: string[] = [];

    for (const field of toTranslate) {
      const pair = result.translations[field.key];
      if (pair) {
        cleanTranslations[field.key] = pair;
        translatedKeys.push(field.key);
      }
    }

    return {
      status: "translated",
      translations: cleanTranslations,
      translatedKeys,
      skippedKeys,
      provider: result.provider,
      model: result.model,
    };
  } catch (err) {
    if (err instanceof TranslationServiceError) {
      return {
        status: "error",
        translations: {},
        translatedKeys: [],
        skippedKeys,
        provider: provider.name,
        errorCode: err.code,
        errorMessage: err.message,
      };
    }

    return {
      status: "error",
      translations: {},
      translatedKeys: [],
      skippedKeys,
      provider: provider.name,
      errorCode: "PROVIDER_ERROR",
      errorMessage:
        err instanceof Error
          ? err.message
          : "Error inesperado al generar traducciones automáticas.",
    };
  }
}

import { z } from "zod";

export type TranslationStatus = "pending" | "translating" | "translated" | "error";

export interface TranslationPair {
  en: string;
  pt: string;
}

export interface TranslationFieldInput {
  key: string;
  es: string;
  /** Context hint for the model, e.g. "property title", "neighborhood description" */
  context?: string | undefined;
}

export interface TranslationProviderResult {
  translations: Record<string, TranslationPair>;
  model: string;
  provider: string;
}

export interface TranslationProvider {
  readonly name: string;
  translateBatch(fields: TranslationFieldInput[]): Promise<TranslationProviderResult>;
}

export const translationPairSchema = z.object({
  en: z.string().trim().min(1, "La traducción al inglés no puede estar vacía."),
  pt: z.string().trim().min(1, "La traducción al portugués no puede estar vacía."),
});

export class TranslationServiceError extends Error {
  constructor(
    public readonly code: "MISSING_API_KEY" | "PROVIDER_ERROR" | "INVALID_RESPONSE",
    message: string,
  ) {
    super(message);
    this.name = "TranslationServiceError";
  }
}

export interface TranslateBatchOutcome {
  status: "translated" | "skipped" | "error";
  translations: Record<string, TranslationPair>;
  translatedKeys: string[];
  skippedKeys: string[];
  provider?: string | undefined;
  model?: string | undefined;
  errorCode?: "MISSING_API_KEY" | "PROVIDER_ERROR" | "INVALID_RESPONSE" | undefined;
  errorMessage?: string | undefined;
}

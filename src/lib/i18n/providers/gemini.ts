import {
  TranslationServiceError,
  translationPairSchema,
  type TranslationFieldInput,
  type TranslationProvider,
  type TranslationProviderResult,
} from "../types";

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash-lite";
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

const SYSTEM_INSTRUCTIONS = `You are a professional hospitality translator for tourist rentals and boutique accommodations.
Translate the provided Spanish (es) texts into English (en) and Brazilian/neutral Portuguese (pt) in a single JSON response.

Mandatory rules:
1. Preserve the exact original meaning.
2. Use natural, warm, commercial language suitable for tourist accommodations.
3. Never invent or add amenities, features, or claims that are not in the Spanish source text.
4. Keep proper nouns, street names, neighborhoods, addresses, and commercial/brand names intact.
5. Preserve all numbers, prices, times, measurements, and concrete facts accurately.
6. Avoid literal or awkward word-for-word translations.
7. Preserve paragraph breaks (double newlines "\\n\\n") if present in the source text.
8. Return ONLY a valid JSON object matching this exact structure:
{
  "<field_key>": { "en": "...", "pt": "..." }
}`;

interface GeminiResponsePayload {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
  };
}

function buildUserPrompt(fields: TranslationFieldInput[]): string {
  const payload: Record<string, { es: string; context?: string }> = {};
  for (const field of fields) {
    payload[field.key] = field.context ? { es: field.es, context: field.context } : { es: field.es };
  }
  return `Translate every field key below from Spanish ("es") to English ("en") and Portuguese ("pt"):\n${JSON.stringify(payload, null, 2)}`;
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

export class GeminiTranslationProvider implements TranslationProvider {
  public readonly name = "gemini";
  private readonly apiKey: string | undefined;
  private readonly model: string;

  constructor(options?: { apiKey?: string | undefined; model?: string | undefined }) {
    this.apiKey = options?.apiKey ?? process.env["GEMINI_API_KEY"];
    this.model = options?.model ?? process.env["GEMINI_MODEL"] ?? DEFAULT_GEMINI_MODEL;
  }

  public async translateBatch(fields: TranslationFieldInput[]): Promise<TranslationProviderResult> {
    if (!this.apiKey || this.apiKey.trim().length === 0) {
      throw new TranslationServiceError(
        "MISSING_API_KEY",
        "Falta configurar la variable de entorno GEMINI_API_KEY en el servidor.",
      );
    }

    const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: SYSTEM_INSTRUCTIONS }],
          },
          contents: [
            {
              role: "user",
              parts: [{ text: buildUserPrompt(fields) }],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(25_000),
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Error de red con Gemini.";
      throw new TranslationServiceError(
        "PROVIDER_ERROR",
        `No se pudo contactar al proveedor de traducción: ${detail}`,
      );
    }

    let payload: GeminiResponsePayload | null = null;
    try {
      payload = (await response.json()) as GeminiResponsePayload;
    } catch {
      throw new TranslationServiceError(
        "INVALID_RESPONSE",
        "La respuesta del proveedor de traducción no es JSON válido.",
      );
    }

    if (!response.ok) {
      const providerMsg = payload?.error?.message ?? `HTTP ${response.status}`;
      throw new TranslationServiceError(
        "PROVIDER_ERROR",
        `Error del proveedor de traducción (${this.model}): ${providerMsg}`,
      );
    }

    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new TranslationServiceError(
        "INVALID_RESPONSE",
        "El proveedor de traducción devolvió una respuesta vacía.",
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(stripJsonFences(rawText));
    } catch {
      throw new TranslationServiceError(
        "INVALID_RESPONSE",
        "No se pudo interpretar el JSON de traducciones devuelto por la IA.",
      );
    }

    if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson)) {
      throw new TranslationServiceError(
        "INVALID_RESPONSE",
        "El formato de traducciones devuelto por la IA no es un objeto válido.",
      );
    }

    const record = parsedJson as Record<string, unknown>;
    const translations: Record<string, { en: string; pt: string }> = {};

    for (const field of fields) {
      const candidate = record[field.key];
      const validated = translationPairSchema.safeParse(candidate);
      if (!validated.success) {
        throw new TranslationServiceError(
          "INVALID_RESPONSE",
          `La traducción recibida para "${field.key}" está incompleta o inválida.`,
        );
      }
      translations[field.key] = validated.data;
    }

    return {
      translations,
      model: this.model,
      provider: this.name,
    };
  }
}

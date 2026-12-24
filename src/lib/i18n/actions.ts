"use server";

import { z } from "zod";

import { getAuthContext } from "@/lib/auth/session";
import { canManageProperties } from "@/lib/properties/validation";

import { translateFieldsToEnPt } from "./translator";
import type { TranslationPair } from "./types";

const requestSchema = z.object({
  fields: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(64),
        es: z.string().trim().min(1).max(8000),
        context: z.string().trim().max(120).optional(),
      }),
    )
    .min(1)
    .max(20),
});

export interface TranslateFieldsActionResult {
  status: "translated" | "error";
  translations: Record<string, TranslationPair>;
  model?: string | undefined;
  errorMessage?: string | undefined;
}

export async function translateFieldsAction(input: {
  fields: Array<{ key: string; es: string; context?: string | undefined }>;
}): Promise<TranslateFieldsActionResult> {
  const context = await getAuthContext();
  if (!context || !context.activeMembership) {
    return {
      status: "error",
      translations: {},
      errorMessage: "Debés iniciar sesión para generar traducciones.",
    };
  }

  if (!canManageProperties(context.activeMembership.role)) {
    return {
      status: "error",
      translations: {},
      errorMessage: "No tenés permisos para traducir contenido de esta organización.",
    };
  }

  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "error",
      translations: {},
      errorMessage: "Ingresá texto en español antes de solicitar la traducción.",
    };
  }

  const outcome = await translateFieldsToEnPt(
    parsed.data.fields.map((field) => ({
      ...field,
      force: true,
    })),
  );

  if (outcome.status === "error") {
    return {
      status: "error",
      translations: {},
      errorMessage: outcome.errorMessage ?? "No se pudo completar la traducción.",
    };
  }

  return {
    status: "translated",
    translations: outcome.translations,
    model: outcome.model,
  };
}

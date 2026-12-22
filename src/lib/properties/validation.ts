import { z } from "zod";

import { slugifyOrganizationName } from "@/lib/auth/validation";

import type { LocalizedText, SupportedLanguage } from "./types";

export const PROPERTY_STATUS_OPTIONS = ["draft", "published"] as const;
export const LANGUAGE_OPTIONS = ["es", "en", "pt"] as const;
export const UNIT_TYPE_OPTIONS = ["entire_place", "apartment", "room", "studio", "cabin"] as const;
export const RULE_ICON_OPTIONS = [
  "checkin",
  "checkout",
  "smoking",
  "parties",
  "pets",
  "info",
] as const;

export const MANAGEMENT_ROLES = new Set(["owner", "admin", "manager"]);

export function canManageProperties(role: string | undefined | null): boolean {
  return Boolean(role && MANAGEMENT_ROLES.has(role));
}

export function slugifyCode(value: string): string {
  return slugifyOrganizationName(value);
}

export function buildLocalizedText(
  es?: string | null,
  en?: string | null,
  pt?: string | null,
): LocalizedText {
  const result: LocalizedText = {};
  const trimmedEs = es?.trim();
  const trimmedEn = en?.trim();
  const trimmedPt = pt?.trim();

  if (trimmedEs) result.es = trimmedEs;
  if (trimmedEn) result.en = trimmedEn;
  if (trimmedPt) result.pt = trimmedPt;
  return result;
}

export function getLocalizedText(
  value: LocalizedText | null | undefined,
  preferred: SupportedLanguage = "es",
): string {
  if (!value) return "";
  return value[preferred] ?? value.es ?? value.en ?? value.pt ?? "";
}

export function buildLocalizedParagraphs(
  esText?: string | null,
  enText?: string | null,
  ptText?: string | null,
): LocalizedText[] {
  const splitLines = (raw?: string | null): string[] =>
    (raw ?? "")
      .split(/\r?\n\s*\r?\n/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

  const es = splitLines(esText);
  const en = splitLines(enText);
  const pt = splitLines(ptText);
  const count = Math.max(es.length, en.length, pt.length);

  const items: LocalizedText[] = [];
  for (let i = 0; i < count; i += 1) {
    const obj = buildLocalizedText(es[i], en[i], pt[i]);
    if (Object.keys(obj).length > 0) {
      items.push(obj);
    }
  }
  return items;
}

export function localizedParagraphsToText(
  paragraphs: LocalizedText[] | null | undefined,
  lang: SupportedLanguage,
): string {
  if (!paragraphs || paragraphs.length === 0) return "";
  return paragraphs
    .map((item) => item[lang] ?? "")
    .filter((line) => line.length > 0)
    .join("\n\n");
}

const mapEmbedUrlRegex = /^https:\/\/(www\.)?(google\.com\/maps|maps\.google\.com|openstreetmap\.org)\//;

export const propertyFormSchema = z.object({
  shortName: z.string().trim().min(2, "Ingresá un nombre corto.").max(80),
  slug: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? slugifyCode(v) : "")),
  defaultLanguage: z.enum(LANGUAGE_OPTIONS).default("es"),
  status: z.enum(PROPERTY_STATUS_OPTIONS).default("draft"),
  nameEs: z.string().trim().optional(),
  nameEn: z.string().trim().optional(),
  namePt: z.string().trim().optional(),
  taglineEs: z.string().trim().optional(),
  taglineEn: z.string().trim().optional(),
  taglinePt: z.string().trim().optional(),
  descriptionSpaceEs: z.string().trim().optional(),
  descriptionSpaceEn: z.string().trim().optional(),
  descriptionSpacePt: z.string().trim().optional(),
  descriptionNeighborhoodEs: z.string().trim().optional(),
  descriptionNeighborhoodEn: z.string().trim().optional(),
  descriptionNeighborhoodPt: z.string().trim().optional(),
  locationLabelEs: z.string().trim().optional(),
  locationLabelEn: z.string().trim().optional(),
  locationLabelPt: z.string().trim().optional(),
  areaLabelEs: z.string().trim().optional(),
  areaLabelEn: z.string().trim().optional(),
  areaLabelPt: z.string().trim().optional(),
  addressPrivate: z.string().trim().max(250).optional(),
  mapEmbedUrl: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || mapEmbedUrlRegex.test(val),
      "La URL de mapa debe ser de Google Maps u OpenStreetMap (HTTPS).",
    ),
  checkInFrom: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Horario de check-in inválido."),
  checkOutUntil: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Horario de check-out inválido."),
  whatsappNumber: z.string().trim().max(40).optional(),
  instagramHandle: z.string().trim().max(80).optional(),
});

export const unitFormSchema = z
  .object({
    code: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v && v.length > 0 ? slugifyCode(v) : "")),
    nameEs: z.string().trim().optional(),
    nameEn: z.string().trim().optional(),
    namePt: z.string().trim().optional(),
    unitType: z.enum(UNIT_TYPE_OPTIONS).default("entire_place"),
    maxGuests: z.coerce.number().int().min(1, "Mínimo 1 huésped.").max(50),
    bedrooms: z.coerce.number().int().min(0).max(30),
    bathrooms: z.coerce.number().min(0).max(30),
    bedsSummaryEs: z.string().trim().optional(),
    bedsSummaryEn: z.string().trim().optional(),
    bedsSummaryPt: z.string().trim().optional(),
    baseNightlyRate: z.coerce.number().min(0, "La tarifa no puede ser negativa."),
    cleaningFee: z.coerce.number().min(0, "El cargo de limpieza no puede ser negativo.").default(0),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, "Moneda ISO inválida (3 letras)."),
    minNights: z.coerce.number().int().min(1).max(365).default(1),
    maxNights: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val ? Number(val) : null))
      .refine((val) => val === null || (Number.isInteger(val) && val >= 1), {
        message: "Noches máximas inválidas.",
      }),
    sortOrder: z.coerce.number().int().min(0).default(0),
  })
  .refine((data) => data.maxNights === null || data.maxNights >= data.minNights, {
    path: ["maxNights"],
    message: "Las noches máximas no pueden ser menores que las mínimas.",
  });

export const ruleFormSchema = z.object({
  iconKey: z.enum(RULE_ICON_OPTIONS).default("info"),
  titleEs: z.string().trim().optional(),
  titleEn: z.string().trim().optional(),
  titlePt: z.string().trim().optional(),
  detailEs: z.string().trim().optional(),
  detailEn: z.string().trim().optional(),
  detailPt: z.string().trim().optional(),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

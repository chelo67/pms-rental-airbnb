import { z } from "zod";

export const DEFAULT_TIMEZONES = [
  "America/Argentina/Buenos_Aires",
  "America/Sao_Paulo",
  "America/Santiago",
  "America/Montevideo",
  "America/Bogota",
  "America/Lima",
  "America/Mexico_City",
  "America/New_York",
  "Europe/Madrid",
  "UTC",
] as const;

export const DEFAULT_CURRENCIES = ["USD", "ARS", "BRL", "EUR", "CLP", "UYU", "MXN"] as const;

export function slugifyOrganizationName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function safeRedirectPath(
  rawNext: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (!rawNext || typeof rawNext !== "string") {
    return fallback;
  }
  if (!rawNext.startsWith("/") || rawNext.startsWith("//") || rawNext.includes("\\")) {
    return fallback;
  }
  return rawNext;
}

export const loginSchema = z.object({
  email: z.string().trim().email("Ingresá un email válido."),
  password: z.string().min(1, "Ingresá tu contraseña."),
});

export const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Ingresá tu nombre completo (mínimo 2 caracteres).")
    .max(120, "El nombre es demasiado largo."),
  email: z.string().trim().email("Ingresá un email válido."),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres.")
    .max(72, "La contraseña no puede superar los 72 caracteres."),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Ingresá un email válido."),
});

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "La contraseña debe tener al menos 8 caracteres.")
      .max(72, "La contraseña no puede superar los 72 caracteres."),
    confirmPassword: z.string().min(1, "Confirmá tu nueva contraseña."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Las contraseñas no coinciden.",
  });

export const createOrganizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Ingresá el nombre de tu organización.")
    .max(120, "El nombre es demasiado largo."),
  slug: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val && val.length > 0 ? slugifyOrganizationName(val) : "")),
  defaultCurrency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Seleccioná una moneda ISO válida (3 letras)."),
  timezone: z.string().trim().min(1, "Seleccioná una zona horaria."),
  contactEmail: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || z.string().email().safeParse(val).success,
      "Ingresá un email de contacto válido.",
    ),
  contactPhone: z.string().trim().max(40, "Teléfono demasiado largo.").optional(),
});

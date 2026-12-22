import { describe, expect, it } from "vitest";

import {
  createOrganizationSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  safeRedirectPath,
  slugifyOrganizationName,
} from "@/lib/auth/validation";

describe("auth validation helpers", () => {
  it("slugifies organization names cleanly", () => {
    expect(slugifyOrganizationName("Loft Botánico — Palermo")).toBe("loft-botanico-palermo");
    expect(slugifyOrganizationName("  Cabañas del Sur 2026! ")).toBe("cabanas-del-sur-2026");
  });

  it("prevents open redirects", () => {
    expect(safeRedirectPath("/dashboard")).toBe("/dashboard");
    expect(safeRedirectPath("/onboarding")).toBe("/onboarding");
    expect(safeRedirectPath("https://evil.com")).toBe("/dashboard");
    expect(safeRedirectPath("//evil.com")).toBe("/dashboard");
    expect(safeRedirectPath("/\\evil")).toBe("/dashboard");
    expect(safeRedirectPath(null, "/onboarding")).toBe("/onboarding");
  });

  it("validates login, register, forgot password, and reset password schemas", () => {
    expect(loginSchema.safeParse({ email: "ana@example.com", password: "secret" }).success).toBe(
      true,
    );
    expect(loginSchema.safeParse({ email: "not-an-email", password: "secret" }).success).toBe(
      false,
    );

    expect(
      registerSchema.safeParse({
        fullName: "Ana Gómez",
        email: "ana@example.com",
        password: "password123",
      }).success,
    ).toBe(true);
    expect(
      registerSchema.safeParse({
        fullName: "Ana",
        email: "ana@example.com",
        password: "short",
      }).success,
    ).toBe(false);

    expect(forgotPasswordSchema.safeParse({ email: "ana@example.com" }).success).toBe(true);
    expect(
      resetPasswordSchema.safeParse({ password: "password123", confirmPassword: "different" })
        .success,
    ).toBe(false);
    expect(
      resetPasswordSchema.safeParse({ password: "password123", confirmPassword: "password123" })
        .success,
    ).toBe(true);
  });

  it("validates createOrganizationSchema", () => {
    const valid = createOrganizationSchema.safeParse({
      name: "Alojamientos Palermo",
      slug: "",
      defaultCurrency: "usd",
      timezone: "America/Argentina/Buenos_Aires",
      contactEmail: "hola@palermo.com",
      contactPhone: "",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.defaultCurrency).toBe("USD");
      expect(valid.data.slug).toBe("");
    }
  });
});

"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/server";

import { getAuthContext } from "./session";
import {
  createOrganizationSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  safeRedirectPath,
  slugifyOrganizationName,
} from "./validation";

export interface AuthActionState {
  status: "idle" | "error" | "success";
  message?: string;
}

async function getRequestOrigin(): Promise<string> {
  const headerStore = await headers();
  const origin = headerStore.get("origin");
  if (origin) {
    return origin;
  }
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") ?? "http";
  if (host) {
    return `${proto}://${host}`;
  }
  return "http://localhost:3000";
}

function getFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function loginAction(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = loginSchema.safeParse({
    email: getFormString(formData, "email"),
    password: getFormString(formData, "password"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Datos inválidos.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    return {
      status: "error",
      message: "Email o contraseña incorrectos.",
    };
  }

  const context = await getAuthContext();
  const rawNext = getFormString(formData, "next");
  if (!context?.activeMembership) {
    redirect("/onboarding");
  }

  redirect(safeRedirectPath(rawNext, "/dashboard"));
}

export async function registerAction(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = registerSchema.safeParse({
    fullName: getFormString(formData, "fullName"),
    email: getFormString(formData, "email"),
    password: getFormString(formData, "password"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Datos inválidos.",
    };
  }

  const origin = await getRequestOrigin();
  const supabase = await createSupabaseServerClient();

  // El perfil en public.user_profiles se crea automáticamente mediante el trigger
  // handle_new_auth_user en auth.users. No se inserta manualmente desde Next.js.
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.fullName,
      },
      emailRedirectTo: `${origin}/auth/callback?next=/onboarding`,
    },
  });

  if (error) {
    if (error.message.toLowerCase().includes("already registered")) {
      return {
        status: "error",
        message: "Ya existe una cuenta registrada con ese email.",
      };
    }
    return {
      status: "error",
      message: error.message || "No se pudo completar el registro.",
    };
  }

  if (data.session) {
    redirect("/onboarding");
  }

  return {
    status: "success",
    message:
      "Cuenta creada. Revisá tu correo electrónico para confirmar tu dirección y continuar con el onboarding.",
  };
}

export async function forgotPasswordAction(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = forgotPasswordSchema.safeParse({
    email: getFormString(formData, "email"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Ingresá un email válido.",
    };
  }

  const origin = await getRequestOrigin();
  const supabase = await createSupabaseServerClient();

  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });

  // Mensaje neutro para evitar enumeración de correos registrados.
  return {
    status: "success",
    message:
      "Si el email está registrado, vas a recibir un enlace para restablecer tu contraseña en los próximos minutos.",
  };
}

export async function resetPasswordAction(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = resetPasswordSchema.safeParse({
    password: getFormString(formData, "password"),
    confirmPassword: getFormString(formData, "confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Datos inválidos.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      status: "error",
      message: "Tu sesión de recuperación expiró. Solicitá un nuevo enlace.",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    return {
      status: "error",
      message: error.message || "No se pudo actualizar la contraseña.",
    };
  }

  const context = await getAuthContext();
  redirect(context?.activeMembership ? "/dashboard" : "/onboarding");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function createOrganizationAction(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = createOrganizationSchema.safeParse({
    name: getFormString(formData, "name"),
    slug: getFormString(formData, "slug"),
    defaultCurrency: getFormString(formData, "defaultCurrency") || "USD",
    timezone: getFormString(formData, "timezone") || "America/Argentina/Buenos_Aires",
    contactEmail: getFormString(formData, "contactEmail"),
    contactPhone: getFormString(formData, "contactPhone"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Datos inválidos.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/login");
  }

  const slug = parsed.data.slug || slugifyOrganizationName(parsed.data.name);
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return {
      status: "error",
      message: "El identificador (slug) debe contener solo letras minúsculas, números y guiones.",
    };
  }

  // Operación atómica: crea la organización y asigna el rol owner mediante la RPC aprobada.
  const { error } = await supabase.rpc("create_organization_with_owner", {
    p_name: parsed.data.name,
    p_slug: slug,
    p_default_currency: parsed.data.defaultCurrency,
    p_timezone: parsed.data.timezone,
    p_contact_email: parsed.data.contactEmail ? parsed.data.contactEmail : null,
    p_contact_phone: parsed.data.contactPhone ? parsed.data.contactPhone : null,
  });

  if (error) {
    if (error.code === "23505") {
      return {
        status: "error",
        message: "Ese identificador (slug) ya está en uso. Probá con otro.",
      };
    }
    return {
      status: "error",
      message: error.message || "No se pudo crear la organización.",
    };
  }

  redirect("/dashboard");
}

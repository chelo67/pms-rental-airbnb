"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthContext } from "@/lib/auth/session";
import { translateFieldsToEnPt, type SmartTranslationRequestField } from "@/lib/i18n/translator";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import type { PropertyRecord } from "./types";
import {
  buildLocalizedParagraphs,
  buildLocalizedText,
  canManageProperties,
  localizedParagraphsToText,
  propertyFormSchema,
  ruleFormSchema,
  slugifyCode,
  unitFormSchema,
} from "./validation";

export interface ActionState {
  status: "idle" | "error" | "success";
  message?: string;
}

function getStr(formData: FormData, key: string): string {
  const val = formData.get(key);
  return typeof val === "string" ? val : "";
}

async function requireManagerContext() {
  const context = await getAuthContext();
  if (!context) {
    redirect("/login");
  }
  if (!context.activeMembership) {
    redirect("/onboarding");
  }
  if (!canManageProperties(context.activeMembership.role)) {
    throw new Error("No tenés permisos para modificar propiedades o unidades.");
  }
  return {
    organizationId: context.activeMembership.organization_id,
    role: context.activeMembership.role,
  };
}

export async function createPropertyAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let orgId: string;
  try {
    ({ organizationId: orgId } = await requireManagerContext());
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const parsed = propertyFormSchema.safeParse({
    shortName: getStr(formData, "shortName"),
    slug: getStr(formData, "slug"),
    defaultLanguage: getStr(formData, "defaultLanguage") || "es",
    status: "draft",
    nameEs: getStr(formData, "nameEs"),
    nameEn: getStr(formData, "nameEn"),
    namePt: getStr(formData, "namePt"),
    taglineEs: getStr(formData, "taglineEs"),
    taglineEn: getStr(formData, "taglineEn"),
    taglinePt: getStr(formData, "taglinePt"),
    descriptionSpaceEs: getStr(formData, "descriptionSpaceEs"),
    descriptionSpaceEn: getStr(formData, "descriptionSpaceEn"),
    descriptionSpacePt: getStr(formData, "descriptionSpacePt"),
    descriptionNeighborhoodEs: getStr(formData, "descriptionNeighborhoodEs"),
    descriptionNeighborhoodEn: getStr(formData, "descriptionNeighborhoodEn"),
    descriptionNeighborhoodPt: getStr(formData, "descriptionNeighborhoodPt"),
    locationLabelEs: getStr(formData, "locationLabelEs"),
    locationLabelEn: getStr(formData, "locationLabelEn"),
    locationLabelPt: getStr(formData, "locationLabelPt"),
    areaLabelEs: getStr(formData, "areaLabelEs"),
    areaLabelEn: getStr(formData, "areaLabelEn"),
    areaLabelPt: getStr(formData, "areaLabelPt"),
    addressPrivate: getStr(formData, "addressPrivate"),
    mapEmbedUrl: getStr(formData, "mapEmbedUrl"),
    checkInFrom: getStr(formData, "checkInFrom") || "15:00",
    checkOutUntil: getStr(formData, "checkOutUntil") || "11:00",
    whatsappNumber: getStr(formData, "whatsappNumber"),
    instagramHandle: getStr(formData, "instagramHandle"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Revisá los datos ingresados.",
    };
  }

  const name = buildLocalizedText(parsed.data.nameEs, parsed.data.nameEn, parsed.data.namePt);
  if (Object.keys(name).length === 0) {
    return {
      status: "error",
      message: "Ingresá el nombre de la propiedad en al menos un idioma (ES, EN o PT).",
    };
  }

  const slug = parsed.data.slug || slugifyCode(parsed.data.shortName);
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return { status: "error", message: "El slug no tiene un formato válido." };
  }

  // Auto-traduce al inglés y portugués en una única solicitud por lote.
  // Si el proveedor no está disponible, se conserva el contenido en español.
  const translationInputs: SmartTranslationRequestField[] = [
    {
      key: "name",
      es: parsed.data.nameEs ?? "",
      context: "property title",
      current: { en: parsed.data.nameEn, pt: parsed.data.namePt },
    },
    {
      key: "tagline",
      es: parsed.data.taglineEs ?? "",
      context: "property subtitle / short commercial tagline",
      current: { en: parsed.data.taglineEn, pt: parsed.data.taglinePt },
    },
    {
      key: "descriptionSpace",
      es: parsed.data.descriptionSpaceEs ?? "",
      context: "accommodation space description (preserve blank-line paragraph breaks)",
      current: { en: parsed.data.descriptionSpaceEn, pt: parsed.data.descriptionSpacePt },
    },
    {
      key: "descriptionNeighborhood",
      es: parsed.data.descriptionNeighborhoodEs ?? "",
      context: "neighborhood description (preserve blank-line paragraph breaks)",
      current: {
        en: parsed.data.descriptionNeighborhoodEn,
        pt: parsed.data.descriptionNeighborhoodPt,
      },
    },
    {
      key: "locationLabel",
      es: parsed.data.locationLabelEs ?? "",
      context: "short public location label, keep proper nouns intact",
      current: { en: parsed.data.locationLabelEn, pt: parsed.data.locationLabelPt },
    },
    {
      key: "areaLabel",
      es: parsed.data.areaLabelEs ?? "",
      context: "short neighborhood or area label, keep proper nouns intact",
      current: { en: parsed.data.areaLabelEn, pt: parsed.data.areaLabelPt },
    },
  ];

  const txOutcome = await translateFieldsToEnPt(translationInputs);
  const pickEn = (key: string, fallback?: string) =>
    txOutcome.translations[key]?.en ?? fallback;
  const pickPt = (key: string, fallback?: string) =>
    txOutcome.translations[key]?.pt ?? fallback;

  const finalName = buildLocalizedText(
    parsed.data.nameEs,
    pickEn("name", parsed.data.nameEn),
    pickPt("name", parsed.data.namePt),
  );

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("properties")
    .insert({
      organization_id: orgId,
      slug,
      short_name: parsed.data.shortName,
      name: finalName,
      tagline: buildLocalizedText(
        parsed.data.taglineEs,
        pickEn("tagline", parsed.data.taglineEn),
        pickPt("tagline", parsed.data.taglinePt),
      ),
      description_space: buildLocalizedParagraphs(
        parsed.data.descriptionSpaceEs,
        pickEn("descriptionSpace", parsed.data.descriptionSpaceEn),
        pickPt("descriptionSpace", parsed.data.descriptionSpacePt),
      ),
      description_neighborhood: buildLocalizedParagraphs(
        parsed.data.descriptionNeighborhoodEs,
        pickEn("descriptionNeighborhood", parsed.data.descriptionNeighborhoodEn),
        pickPt("descriptionNeighborhood", parsed.data.descriptionNeighborhoodPt),
      ),
      location_label: buildLocalizedText(
        parsed.data.locationLabelEs,
        pickEn("locationLabel", parsed.data.locationLabelEn),
        pickPt("locationLabel", parsed.data.locationLabelPt),
      ),
      area_label: buildLocalizedText(
        parsed.data.areaLabelEs,
        pickEn("areaLabel", parsed.data.areaLabelEn),
        pickPt("areaLabel", parsed.data.areaLabelPt),
      ),
      address_private: parsed.data.addressPrivate || null,
      map_embed_url: parsed.data.mapEmbedUrl || null,
      check_in_from: parsed.data.checkInFrom,
      check_out_until: parsed.data.checkOutUntil,
      whatsapp_number: parsed.data.whatsappNumber || null,
      instagram_handle: parsed.data.instagramHandle || null,
      default_language: parsed.data.defaultLanguage,
      status: "draft",
      deleted_at: null,
    })
    .select("id")
    .single();

  if (error || !data) {
    if (error?.code === "23505") {
      return { status: "error", message: "Ese slug ya está en uso. Elegí otro." };
    }
    return { status: "error", message: error?.message ?? "No se pudo crear la propiedad." };
  }

  revalidatePath("/dashboard/properties");
  redirect(`/dashboard/properties/${data.id}`);
}

export async function updatePropertyAction(
  propertyId: string,
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let orgId: string;
  try {
    ({ organizationId: orgId } = await requireManagerContext());
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const parsed = propertyFormSchema.safeParse({
    shortName: getStr(formData, "shortName"),
    slug: getStr(formData, "slug"),
    defaultLanguage: getStr(formData, "defaultLanguage") || "es",
    status: getStr(formData, "status") === "published" ? "published" : "draft",
    nameEs: getStr(formData, "nameEs"),
    nameEn: getStr(formData, "nameEn"),
    namePt: getStr(formData, "namePt"),
    taglineEs: getStr(formData, "taglineEs"),
    taglineEn: getStr(formData, "taglineEn"),
    taglinePt: getStr(formData, "taglinePt"),
    descriptionSpaceEs: getStr(formData, "descriptionSpaceEs"),
    descriptionSpaceEn: getStr(formData, "descriptionSpaceEn"),
    descriptionSpacePt: getStr(formData, "descriptionSpacePt"),
    descriptionNeighborhoodEs: getStr(formData, "descriptionNeighborhoodEs"),
    descriptionNeighborhoodEn: getStr(formData, "descriptionNeighborhoodEn"),
    descriptionNeighborhoodPt: getStr(formData, "descriptionNeighborhoodPt"),
    locationLabelEs: getStr(formData, "locationLabelEs"),
    locationLabelEn: getStr(formData, "locationLabelEn"),
    locationLabelPt: getStr(formData, "locationLabelPt"),
    areaLabelEs: getStr(formData, "areaLabelEs"),
    areaLabelEn: getStr(formData, "areaLabelEn"),
    areaLabelPt: getStr(formData, "areaLabelPt"),
    addressPrivate: getStr(formData, "addressPrivate"),
    mapEmbedUrl: getStr(formData, "mapEmbedUrl"),
    checkInFrom: getStr(formData, "checkInFrom") || "15:00",
    checkOutUntil: getStr(formData, "checkOutUntil") || "11:00",
    whatsappNumber: getStr(formData, "whatsappNumber"),
    instagramHandle: getStr(formData, "instagramHandle"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Revisá los datos ingresados.",
    };
  }

  const name = buildLocalizedText(parsed.data.nameEs, parsed.data.nameEn, parsed.data.namePt);
  if (Object.keys(name).length === 0) {
    return {
      status: "error",
      message: "Ingresá el nombre de la propiedad en al menos un idioma (ES, EN o PT).",
    };
  }

  const slug = parsed.data.slug || slugifyCode(parsed.data.shortName);
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return { status: "error", message: "El slug no tiene un formato válido." };
  }

  const supabase = await createSupabaseServerClient();

  // Obtenemos valores previos para traducir únicamente cuando cambie el español
  // o falte alguna traducción, respetando siempre las correcciones manuales.
  const { data: existingRow } = await supabase
    .from("properties")
    .select("name, tagline, description_space, description_neighborhood, location_label, area_label")
    .eq("id", propertyId)
    .eq("organization_id", orgId)
    .maybeSingle();

  const existing = existingRow as Pick<
    PropertyRecord,
    | "name"
    | "tagline"
    | "description_space"
    | "description_neighborhood"
    | "location_label"
    | "area_label"
  > | null;

  const isManual = (baseKey: string) => getStr(formData, `${baseKey}Manual`) === "1";

  const candidateFields: SmartTranslationRequestField[] = [
    {
      key: "name",
      es: parsed.data.nameEs ?? "",
      context: "property title",
      current: { en: parsed.data.nameEn, pt: parsed.data.namePt },
      previousEs: existing?.name?.es ?? "",
    },
    {
      key: "tagline",
      es: parsed.data.taglineEs ?? "",
      context: "property subtitle / short commercial tagline",
      current: { en: parsed.data.taglineEn, pt: parsed.data.taglinePt },
      previousEs: existing?.tagline?.es ?? "",
    },
    {
      key: "descriptionSpace",
      es: parsed.data.descriptionSpaceEs ?? "",
      context: "accommodation space description (preserve blank-line paragraph breaks)",
      current: { en: parsed.data.descriptionSpaceEn, pt: parsed.data.descriptionSpacePt },
      previousEs: localizedParagraphsToText(existing?.description_space, "es"),
    },
    {
      key: "descriptionNeighborhood",
      es: parsed.data.descriptionNeighborhoodEs ?? "",
      context: "neighborhood description (preserve blank-line paragraph breaks)",
      current: {
        en: parsed.data.descriptionNeighborhoodEn,
        pt: parsed.data.descriptionNeighborhoodPt,
      },
      previousEs: localizedParagraphsToText(existing?.description_neighborhood, "es"),
    },
    {
      key: "locationLabel",
      es: parsed.data.locationLabelEs ?? "",
      context: "short public location label, keep proper nouns intact",
      current: { en: parsed.data.locationLabelEn, pt: parsed.data.locationLabelPt },
      previousEs: existing?.location_label?.es ?? "",
    },
    {
      key: "areaLabel",
      es: parsed.data.areaLabelEs ?? "",
      context: "short neighborhood or area label, keep proper nouns intact",
      current: { en: parsed.data.areaLabelEn, pt: parsed.data.areaLabelPt },
      previousEs: existing?.area_label?.es ?? "",
    },
  ];

  // Nunca sobrescribimos correcciones manuales al guardar si el usuario no regeneró explícitamente.
  const fieldsToAutoTranslate = candidateFields.filter((field) => !isManual(field.key));
  const txOutcome = await translateFieldsToEnPt(fieldsToAutoTranslate);

  const pickEn = (key: string, fallback?: string) =>
    isManual(key) ? fallback : (txOutcome.translations[key]?.en ?? fallback);
  const pickPt = (key: string, fallback?: string) =>
    isManual(key) ? fallback : (txOutcome.translations[key]?.pt ?? fallback);

  const finalName = buildLocalizedText(
    parsed.data.nameEs,
    pickEn("name", parsed.data.nameEn),
    pickPt("name", parsed.data.namePt),
  );

  const { error } = await supabase
    .from("properties")
    .update({
      slug,
      short_name: parsed.data.shortName,
      name: finalName,
      tagline: buildLocalizedText(
        parsed.data.taglineEs,
        pickEn("tagline", parsed.data.taglineEn),
        pickPt("tagline", parsed.data.taglinePt),
      ),
      description_space: buildLocalizedParagraphs(
        parsed.data.descriptionSpaceEs,
        pickEn("descriptionSpace", parsed.data.descriptionSpaceEn),
        pickPt("descriptionSpace", parsed.data.descriptionSpacePt),
      ),
      description_neighborhood: buildLocalizedParagraphs(
        parsed.data.descriptionNeighborhoodEs,
        pickEn("descriptionNeighborhood", parsed.data.descriptionNeighborhoodEn),
        pickPt("descriptionNeighborhood", parsed.data.descriptionNeighborhoodPt),
      ),
      location_label: buildLocalizedText(
        parsed.data.locationLabelEs,
        pickEn("locationLabel", parsed.data.locationLabelEn),
        pickPt("locationLabel", parsed.data.locationLabelPt),
      ),
      area_label: buildLocalizedText(
        parsed.data.areaLabelEs,
        pickEn("areaLabel", parsed.data.areaLabelEn),
        pickPt("areaLabel", parsed.data.areaLabelPt),
      ),
      address_private: parsed.data.addressPrivate || null,
      map_embed_url: parsed.data.mapEmbedUrl || null,
      check_in_from: parsed.data.checkInFrom,
      check_out_until: parsed.data.checkOutUntil,
      whatsapp_number: parsed.data.whatsappNumber || null,
      instagram_handle: parsed.data.instagramHandle || null,
      default_language: parsed.data.defaultLanguage,
      status: parsed.data.status,
      deleted_at: null,
    })
    .eq("id", propertyId)
    .eq("organization_id", orgId);

  if (error) {
    if (error.code === "23505") {
      return { status: "error", message: "Ese slug ya está en uso. Elegí otro." };
    }
    return { status: "error", message: error.message };
  }

  revalidatePath("/dashboard/properties");
  revalidatePath(`/dashboard/properties/${propertyId}`);

  if (txOutcome.status === "error") {
    return {
      status: "success",
      message: `Propiedad guardada en español. No se pudieron generar las traducciones automáticas: ${txOutcome.errorMessage ?? "proveedor no disponible"}.`,
    };
  }

  if (txOutcome.translatedKeys.length > 0) {
    return {
      status: "success",
      message: `Propiedad actualizada y traducida automáticamente (${txOutcome.translatedKeys.length} campo(s) en EN/PT).`,
    };
  }

  return { status: "success", message: "Propiedad actualizada correctamente." };
}

export async function archivePropertyAction(propertyId: string): Promise<ActionState> {
  let orgId: string;
  try {
    ({ organizationId: orgId } = await requireManagerContext());
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("properties")
    .update({ status: "archived", deleted_at: new Date().toISOString() })
    .eq("id", propertyId)
    .eq("organization_id", orgId);

  if (error) {
    return { status: "error", message: error.message };
  }

  revalidatePath("/dashboard/properties");
  revalidatePath(`/dashboard/properties/${propertyId}`);
  return { status: "success", message: "Propiedad desactivada (archivada)." };
}

export async function restorePropertyAction(propertyId: string): Promise<ActionState> {
  let orgId: string;
  try {
    ({ organizationId: orgId } = await requireManagerContext());
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("properties")
    .update({ status: "draft", deleted_at: null })
    .eq("id", propertyId)
    .eq("organization_id", orgId);

  if (error) {
    return { status: "error", message: error.message };
  }

  revalidatePath("/dashboard/properties");
  revalidatePath(`/dashboard/properties/${propertyId}`);
  return { status: "success", message: "Propiedad restaurada en borrador." };
}

export async function createUnitAction(
  propertyId: string,
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let orgId: string;
  try {
    ({ organizationId: orgId } = await requireManagerContext());
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const parsed = unitFormSchema.safeParse({
    code: getStr(formData, "code"),
    nameEs: getStr(formData, "nameEs"),
    nameEn: getStr(formData, "nameEn"),
    namePt: getStr(formData, "namePt"),
    unitType: getStr(formData, "unitType") || "entire_place",
    maxGuests: getStr(formData, "maxGuests") || "2",
    bedrooms: getStr(formData, "bedrooms") || "1",
    bathrooms: getStr(formData, "bathrooms") || "1",
    bedsSummaryEs: getStr(formData, "bedsSummaryEs"),
    bedsSummaryEn: getStr(formData, "bedsSummaryEn"),
    bedsSummaryPt: getStr(formData, "bedsSummaryPt"),
    baseNightlyRate: getStr(formData, "baseNightlyRate") || "0",
    cleaningFee: getStr(formData, "cleaningFee") || "0",
    currency: getStr(formData, "currency") || "USD",
    minNights: getStr(formData, "minNights") || "1",
    maxNights: getStr(formData, "maxNights"),
    sortOrder: getStr(formData, "sortOrder") || "0",
  });

  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const name = buildLocalizedText(parsed.data.nameEs, parsed.data.nameEn, parsed.data.namePt);
  if (Object.keys(name).length === 0) {
    return {
      status: "error",
      message: "Ingresá el nombre de la unidad en al menos un idioma.",
    };
  }

  const code = parsed.data.code || slugifyCode(name.es ?? name.en ?? name.pt ?? "unidad");
  if (!code || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code)) {
    return { status: "error", message: "El código de unidad no tiene un formato válido." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("units").insert({
    organization_id: orgId,
    property_id: propertyId,
    code,
    name,
    unit_type: parsed.data.unitType,
    max_guests: parsed.data.maxGuests,
    bedrooms: parsed.data.bedrooms,
    bathrooms: parsed.data.bathrooms,
    beds_summary: buildLocalizedText(
      parsed.data.bedsSummaryEs,
      parsed.data.bedsSummaryEn,
      parsed.data.bedsSummaryPt,
    ),
    base_nightly_rate: parsed.data.baseNightlyRate,
    cleaning_fee: parsed.data.cleaningFee,
    currency: parsed.data.currency,
    min_nights: parsed.data.minNights,
    max_nights: parsed.data.maxNights,
    sort_order: parsed.data.sortOrder,
    status: "active",
    deleted_at: null,
  });

  if (error) {
    if (error.code === "23505") {
      return { status: "error", message: "Ya existe una unidad con ese código en la propiedad." };
    }
    return { status: "error", message: error.message };
  }

  revalidatePath(`/dashboard/properties/${propertyId}`);
  return { status: "success", message: "Unidad creada correctamente." };
}

export async function updateUnitAction(
  propertyId: string,
  unitId: string,
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let orgId: string;
  try {
    ({ organizationId: orgId } = await requireManagerContext());
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const parsed = unitFormSchema.safeParse({
    code: getStr(formData, "code"),
    nameEs: getStr(formData, "nameEs"),
    nameEn: getStr(formData, "nameEn"),
    namePt: getStr(formData, "namePt"),
    unitType: getStr(formData, "unitType") || "entire_place",
    maxGuests: getStr(formData, "maxGuests") || "2",
    bedrooms: getStr(formData, "bedrooms") || "1",
    bathrooms: getStr(formData, "bathrooms") || "1",
    bedsSummaryEs: getStr(formData, "bedsSummaryEs"),
    bedsSummaryEn: getStr(formData, "bedsSummaryEn"),
    bedsSummaryPt: getStr(formData, "bedsSummaryPt"),
    baseNightlyRate: getStr(formData, "baseNightlyRate") || "0",
    cleaningFee: getStr(formData, "cleaningFee") || "0",
    currency: getStr(formData, "currency") || "USD",
    minNights: getStr(formData, "minNights") || "1",
    maxNights: getStr(formData, "maxNights"),
    sortOrder: getStr(formData, "sortOrder") || "0",
  });

  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const name = buildLocalizedText(parsed.data.nameEs, parsed.data.nameEn, parsed.data.namePt);
  if (Object.keys(name).length === 0) {
    return {
      status: "error",
      message: "Ingresá el nombre de la unidad en al menos un idioma.",
    };
  }

  const code = parsed.data.code || slugifyCode(name.es ?? name.en ?? name.pt ?? "unidad");
  if (!code || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code)) {
    return { status: "error", message: "El código de unidad no tiene un formato válido." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("units")
    .update({
      code,
      name,
      unit_type: parsed.data.unitType,
      max_guests: parsed.data.maxGuests,
      bedrooms: parsed.data.bedrooms,
      bathrooms: parsed.data.bathrooms,
      beds_summary: buildLocalizedText(
        parsed.data.bedsSummaryEs,
        parsed.data.bedsSummaryEn,
        parsed.data.bedsSummaryPt,
      ),
      base_nightly_rate: parsed.data.baseNightlyRate,
      cleaning_fee: parsed.data.cleaningFee,
      currency: parsed.data.currency,
      min_nights: parsed.data.minNights,
      max_nights: parsed.data.maxNights,
      sort_order: parsed.data.sortOrder,
    })
    .eq("id", unitId)
    .eq("property_id", propertyId)
    .eq("organization_id", orgId);

  if (error) {
    if (error.code === "23505") {
      return { status: "error", message: "Ya existe una unidad con ese código en la propiedad." };
    }
    return { status: "error", message: error.message };
  }

  revalidatePath(`/dashboard/properties/${propertyId}`);
  return { status: "success", message: "Unidad actualizada." };
}

export async function toggleUnitStatusAction(
  propertyId: string,
  unitId: string,
  nextStatus: "active" | "inactive",
): Promise<ActionState> {
  let orgId: string;
  try {
    ({ organizationId: orgId } = await requireManagerContext());
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("units")
    .update({ status: nextStatus, deleted_at: null })
    .eq("id", unitId)
    .eq("property_id", propertyId)
    .eq("organization_id", orgId);

  if (error) {
    return { status: "error", message: error.message };
  }

  revalidatePath(`/dashboard/properties/${propertyId}`);
  return {
    status: "success",
    message: nextStatus === "active" ? "Unidad activada." : "Unidad desactivada.",
  };
}

export async function togglePropertyAmenityAction(
  propertyId: string,
  amenityId: string,
  enabled: boolean,
  customDetailEs?: string,
  customDetailEn?: string,
  customDetailPt?: string,
): Promise<ActionState> {
  try {
    await requireManagerContext();
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const supabase = await createSupabaseServerClient();
  if (!enabled) {
    const { error } = await supabase
      .from("property_amenities")
      .delete()
      .eq("property_id", propertyId)
      .eq("amenity_id", amenityId);
    if (error) return { status: "error", message: error.message };
  } else {
    const detail = buildLocalizedText(customDetailEs, customDetailEn, customDetailPt);
    const { error } = await supabase.from("property_amenities").upsert(
      {
        property_id: propertyId,
        amenity_id: amenityId,
        custom_detail: Object.keys(detail).length > 0 ? detail : null,
      },
      { onConflict: "property_id,amenity_id" },
    );
    if (error) return { status: "error", message: error.message };
  }

  revalidatePath(`/dashboard/properties/${propertyId}`);
  return { status: "success" };
}

export async function createPropertyRuleAction(
  propertyId: string,
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireManagerContext();
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const parsed = ruleFormSchema.safeParse({
    iconKey: getStr(formData, "iconKey") || "info",
    titleEs: getStr(formData, "titleEs"),
    titleEn: getStr(formData, "titleEn"),
    titlePt: getStr(formData, "titlePt"),
    detailEs: getStr(formData, "detailEs"),
    detailEn: getStr(formData, "detailEn"),
    detailPt: getStr(formData, "detailPt"),
    sortOrder: getStr(formData, "sortOrder") || "0",
    isActive: true,
  });

  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const title = buildLocalizedText(parsed.data.titleEs, parsed.data.titleEn, parsed.data.titlePt);
  const detail = buildLocalizedText(
    parsed.data.detailEs,
    parsed.data.detailEn,
    parsed.data.detailPt,
  );
  if (Object.keys(title).length === 0 || Object.keys(detail).length === 0) {
    return {
      status: "error",
      message: "Ingresá el título y detalle de la regla en al menos un idioma.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("property_rules").insert({
    property_id: propertyId,
    icon_key: parsed.data.iconKey,
    title,
    detail,
    sort_order: parsed.data.sortOrder,
    is_active: true,
  });

  if (error) return { status: "error", message: error.message };

  revalidatePath(`/dashboard/properties/${propertyId}`);
  return { status: "success", message: "Regla agregada." };
}

export async function deletePropertyRuleAction(
  propertyId: string,
  ruleId: string,
): Promise<ActionState> {
  try {
    await requireManagerContext();
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("property_rules")
    .delete()
    .eq("id", ruleId)
    .eq("property_id", propertyId);

  if (error) return { status: "error", message: error.message };

  revalidatePath(`/dashboard/properties/${propertyId}`);
  return { status: "success", message: "Regla eliminada." };
}

export async function registerPropertyMediaAction(
  propertyId: string,
  storagePath: string,
  altTextEs?: string,
  altTextEn?: string,
  altTextPt?: string,
  isCover?: boolean,
): Promise<ActionState> {
  let orgId: string;
  try {
    ({ organizationId: orgId } = await requireManagerContext());
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const expectedPrefix = `${orgId}/${propertyId}/`;
  if (!storagePath.startsWith(expectedPrefix)) {
    return { status: "error", message: "Ruta de archivo inválida para esta organización." };
  }

  const supabase = await createSupabaseServerClient();

  const { data: existing } = await supabase
    .from("property_media")
    .select("sort_order")
    .eq("property_id", propertyId)
    .order("sort_order", { ascending: false })
    .limit(1);

  const nextOrder = (existing?.[0]?.sort_order ?? -1) + 1;

  if (isCover) {
    await supabase
      .from("property_media")
      .update({ is_cover: false })
      .eq("property_id", propertyId)
      .is("unit_id", null)
      .eq("is_cover", true);
  }

  const { error } = await supabase.from("property_media").insert({
    property_id: propertyId,
    unit_id: null,
    media_type: "image",
    storage_bucket: "property-media",
    storage_path: storagePath,
    alt_text: buildLocalizedText(altTextEs, altTextEn, altTextPt),
    is_cover: Boolean(isCover),
    sort_order: nextOrder,
  });

  if (error) return { status: "error", message: error.message };

  revalidatePath(`/dashboard/properties/${propertyId}`);
  return { status: "success", message: "Fotografía registrada." };
}

export async function setCoverMediaAction(
  propertyId: string,
  mediaId: string,
): Promise<ActionState> {
  try {
    await requireManagerContext();
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const supabase = await createSupabaseServerClient();
  await supabase
    .from("property_media")
    .update({ is_cover: false })
    .eq("property_id", propertyId)
    .is("unit_id", null)
    .eq("is_cover", true);

  const { error } = await supabase
    .from("property_media")
    .update({ is_cover: true })
    .eq("id", mediaId)
    .eq("property_id", propertyId)
    .eq("media_type", "image");

  if (error) return { status: "error", message: error.message };

  revalidatePath(`/dashboard/properties/${propertyId}`);
  return { status: "success", message: "Portada actualizada." };
}

export async function swapMediaOrderAction(
  propertyId: string,
  firstId: string,
  firstOrder: number,
  secondId: string,
  secondOrder: number,
): Promise<ActionState> {
  try {
    await requireManagerContext();
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const supabase = await createSupabaseServerClient();
  const [resA, resB] = await Promise.all([
    supabase
      .from("property_media")
      .update({ sort_order: secondOrder })
      .eq("id", firstId)
      .eq("property_id", propertyId),
    supabase
      .from("property_media")
      .update({ sort_order: firstOrder })
      .eq("id", secondId)
      .eq("property_id", propertyId),
  ]);

  if (resA.error || resB.error) {
    return { status: "error", message: resA.error?.message ?? resB.error?.message ?? "Error." };
  }

  revalidatePath(`/dashboard/properties/${propertyId}`);
  return { status: "success" };
}

export async function deletePropertyMediaAction(
  propertyId: string,
  mediaId: string,
): Promise<ActionState> {
  let orgId: string;
  try {
    ({ organizationId: orgId } = await requireManagerContext());
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "No autorizado." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: row } = await supabase
    .from("property_media")
    .select("storage_bucket, storage_path")
    .eq("id", mediaId)
    .eq("property_id", propertyId)
    .maybeSingle();

  if (!row) return { status: "error", message: "Fotografía no encontrada." };

  const expectedPrefix = `${orgId}/${propertyId}/`;
  if (row.storage_path.startsWith(expectedPrefix)) {
    await supabase.storage.from(row.storage_bucket).remove([row.storage_path]);
  }

  const { error } = await supabase
    .from("property_media")
    .delete()
    .eq("id", mediaId)
    .eq("property_id", propertyId);

  if (error) return { status: "error", message: error.message };

  revalidatePath(`/dashboard/properties/${propertyId}`);
  return { status: "success", message: "Fotografía eliminada." };
}

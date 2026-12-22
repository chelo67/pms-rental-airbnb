import { createSupabaseServerClient } from "@/lib/supabase/server";

import type {
  AmenityRecord,
  PropertyAmenityRecord,
  PropertyListItem,
  PropertyMediaRecord,
  PropertyRecord,
  PropertyRuleRecord,
  UnitRecord,
} from "./types";

export async function listOrganizationProperties(organizationId: string): Promise<PropertyListItem[]> {
  const supabase = await createSupabaseServerClient();

  const [{ data: properties }, { data: units }] = await Promise.all([
    supabase
      .from("properties")
      .select("*")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false }),
    supabase
      .from("units")
      .select("property_id, status, deleted_at")
      .eq("organization_id", organizationId),
  ]);

  const counts = new Map<string, { total: number; active: number }>();
  for (const unit of units ?? []) {
    if (unit.deleted_at) continue;
    const prev = counts.get(unit.property_id) ?? { total: 0, active: 0 };
    prev.total += 1;
    if (unit.status === "active") prev.active += 1;
    counts.set(unit.property_id, prev);
  }

  return ((properties ?? []) as PropertyRecord[]).map((prop) => {
    const stat = counts.get(prop.id) ?? { total: 0, active: 0 };
    return {
      ...prop,
      units_count: stat.total,
      active_units_count: stat.active,
    };
  });
}

export interface PropertyDetailBundle {
  property: PropertyRecord;
  units: UnitRecord[];
  media: PropertyMediaRecord[];
  amenities: AmenityRecord[];
  propertyAmenities: PropertyAmenityRecord[];
  rules: PropertyRuleRecord[];
}

export async function getOrganizationPropertyDetail(
  organizationId: string,
  propertyId: string,
): Promise<PropertyDetailBundle | null> {
  const supabase = await createSupabaseServerClient();

  const { data: propertyData, error: propertyError } = await supabase
    .from("properties")
    .select("*")
    .eq("id", propertyId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (propertyError || !propertyData) {
    return null;
  }

  const [unitsRes, mediaRes, amenitiesRes, propAmenitiesRes, rulesRes] = await Promise.all([
    supabase
      .from("units")
      .select("*")
      .eq("property_id", propertyId)
      .eq("organization_id", organizationId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("property_media")
      .select("*")
      .eq("property_id", propertyId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("amenities")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("code", { ascending: true }),
    supabase
      .from("property_amenities")
      .select("*")
      .eq("property_id", propertyId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("property_rules")
      .select("*")
      .eq("property_id", propertyId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  const media: PropertyMediaRecord[] = ((mediaRes.data ?? []) as PropertyMediaRecord[]).map(
    (item) => {
      const { data } = supabase.storage
        .from(item.storage_bucket)
        .getPublicUrl(item.storage_path);
      return {
        ...item,
        public_url: data.publicUrl,
      };
    },
  );

  return {
    property: propertyData as PropertyRecord,
    units: (unitsRes.data ?? []) as UnitRecord[],
    media,
    amenities: (amenitiesRes.data ?? []) as AmenityRecord[],
    propertyAmenities: (propAmenitiesRes.data ?? []) as PropertyAmenityRecord[],
    rules: (rulesRes.data ?? []) as PropertyRuleRecord[],
  };
}

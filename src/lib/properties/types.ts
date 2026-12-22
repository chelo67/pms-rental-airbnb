export type SupportedLanguage = "es" | "en" | "pt";

export type LocalizedText = Partial<Record<SupportedLanguage, string>>;

export type PropertyStatus = "draft" | "published" | "archived";
export type UnitStatus = "active" | "inactive" | "archived";
export type UnitType = "entire_place" | "apartment" | "room" | "studio" | "cabin";
export type RuleIconKey = "checkin" | "checkout" | "smoking" | "parties" | "pets" | "info";

export interface PropertyRecord {
  id: string;
  organization_id: string;
  slug: string;
  short_name: string;
  name: LocalizedText;
  tagline: LocalizedText;
  description_space: LocalizedText[];
  description_neighborhood: LocalizedText[];
  location_label: LocalizedText;
  area_label: LocalizedText;
  address_private: string | null;
  map_embed_url: string | null;
  check_in_from: string;
  check_out_until: string;
  whatsapp_number: string | null;
  instagram_handle: string | null;
  instagram_url: string | null;
  default_language: SupportedLanguage;
  status: PropertyStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface PropertyListItem extends PropertyRecord {
  units_count: number;
  active_units_count: number;
}

export interface UnitRecord {
  id: string;
  organization_id: string;
  property_id: string;
  code: string;
  name: LocalizedText;
  unit_type: UnitType;
  max_guests: number;
  bedrooms: number;
  beds_summary: LocalizedText;
  bathrooms: number;
  base_nightly_rate: number;
  cleaning_fee: number;
  currency: string;
  min_nights: number;
  max_nights: number | null;
  sort_order: number;
  status: UnitStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface PropertyMediaRecord {
  id: string;
  property_id: string;
  unit_id: string | null;
  media_type: "image" | "video";
  storage_bucket: string;
  storage_path: string;
  poster_storage_path: string | null;
  alt_text: LocalizedText;
  is_cover: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  public_url?: string;
}

export interface AmenityRecord {
  id: string;
  code: string;
  icon_key: string;
  category: string;
  label: LocalizedText;
  sort_order: number;
  is_active: boolean;
}

export interface PropertyAmenityRecord {
  id: string;
  property_id: string;
  amenity_id: string;
  custom_detail: LocalizedText | null;
  sort_order: number;
}

export interface PropertyRuleRecord {
  id: string;
  property_id: string;
  icon_key: RuleIconKey;
  title: LocalizedText;
  detail: LocalizedText;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

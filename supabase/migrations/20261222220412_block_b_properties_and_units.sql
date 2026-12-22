-- ============================================================================
-- FASE 2.3.2 — BLOQUE B: Propiedades y Unidades
-- Tablas: properties, units, property_media, amenities, property_amenities,
--         property_rules, property_reviews
-- Referencia: docs/PHASE_2_3_2_DATABASE_SCHEMA.md (Bloque B aprobado)
-- Dependencias: Bloque A (app_private, organizations, is_active_org_member,
--               has_active_org_role, set_updated_at)
-- ============================================================================

-- Habilita USAGE sobre app_private para que las políticas RLS y CHECK puedan
-- resolver funciones auxiliares (EXECUTE se controla por función).
GRANT USAGE ON SCHEMA app_private TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. Funciones IMMUTABLE de validación JSONB multilingüe (ES / EN / PT)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.is_valid_localized_text(
  p_val jsonb,
  p_require_non_empty boolean DEFAULT true
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_key text;
  v_elem jsonb;
  v_count integer := 0;
BEGIN
  IF p_val IS NULL OR pg_catalog.jsonb_typeof(p_val) <> 'object' THEN
    RETURN false;
  END IF;

  IF (p_val - ARRAY['es', 'en', 'pt']) <> '{}'::jsonb THEN
    RETURN false;
  END IF;

  FOR v_key, v_elem IN SELECT * FROM pg_catalog.jsonb_each(p_val)
  LOOP
    IF pg_catalog.jsonb_typeof(v_elem) <> 'string' THEN
      RETURN false;
    END IF;
    IF pg_catalog.char_length(pg_catalog.btrim(v_elem #>> '{}')) = 0 THEN
      RETURN false;
    END IF;
    v_count := v_count + 1;
  END LOOP;

  IF p_require_non_empty AND v_count = 0 THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION app_private.is_valid_localized_text_array(
  p_val jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_elem jsonb;
BEGIN
  IF p_val IS NULL OR pg_catalog.jsonb_typeof(p_val) <> 'array' THEN
    RETURN false;
  END IF;

  FOR v_elem IN SELECT * FROM pg_catalog.jsonb_array_elements(p_val)
  LOOP
    IF NOT app_private.is_valid_localized_text(v_elem, true) THEN
      RETURN false;
    END IF;
  END LOOP;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION app_private.is_valid_nearby_places(
  p_val jsonb
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_elem jsonb;
  v_icon jsonb;
  v_place jsonb;
  v_walk jsonb;
BEGIN
  IF p_val IS NULL OR pg_catalog.jsonb_typeof(p_val) <> 'array' THEN
    RETURN false;
  END IF;

  FOR v_elem IN SELECT * FROM pg_catalog.jsonb_array_elements(p_val)
  LOOP
    IF pg_catalog.jsonb_typeof(v_elem) <> 'object' THEN
      RETURN false;
    END IF;

    -- Exige exactamente las tres claves: icon, place y walk_minutes
    IF (v_elem - ARRAY['icon', 'place', 'walk_minutes']) <> '{}'::jsonb THEN
      RETURN false;
    END IF;
    IF NOT (v_elem ? 'icon' AND v_elem ? 'place' AND v_elem ? 'walk_minutes') THEN
      RETURN false;
    END IF;

    v_icon := v_elem -> 'icon';
    v_place := v_elem -> 'place';
    v_walk := v_elem -> 'walk_minutes';

    IF pg_catalog.jsonb_typeof(v_icon) <> 'string'
       OR (v_icon #>> '{}') NOT IN ('subway', 'market', 'cafe', 'bar', 'park') THEN
      RETURN false;
    END IF;

    IF NOT app_private.is_valid_localized_text(v_place, true) THEN
      RETURN false;
    END IF;

    IF pg_catalog.jsonb_typeof(v_walk) <> 'number'
       OR (v_walk #>> '{}')::numeric < 0 THEN
      RETURN false;
    END IF;
  END LOOP;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION app_private.is_valid_localized_text(jsonb, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.is_valid_localized_text_array(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.is_valid_nearby_places(jsonb) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION app_private.is_valid_localized_text(jsonb, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_valid_localized_text_array(jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_valid_nearby_places(jsonb) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Tabla: public.properties
-- ----------------------------------------------------------------------------
CREATE TABLE public.properties (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  slug text NOT NULL,
  short_name text NOT NULL,
  name jsonb NOT NULL,
  tagline jsonb NOT NULL DEFAULT '{}'::jsonb,
  description_space jsonb NOT NULL DEFAULT '[]'::jsonb,
  description_neighborhood jsonb NOT NULL DEFAULT '[]'::jsonb,
  location_label jsonb NOT NULL DEFAULT '{}'::jsonb,
  area_label jsonb NOT NULL DEFAULT '{}'::jsonb,
  address_private text NULL,
  map_embed_url text NULL,
  nearby_places jsonb NOT NULL DEFAULT '[]'::jsonb,
  check_in_from time NOT NULL DEFAULT '15:00',
  check_out_until time NOT NULL DEFAULT '11:00',
  whatsapp_number text NULL,
  instagram_handle text NULL,
  instagram_url text NULL,
  default_language text NOT NULL DEFAULT 'es',
  status text NOT NULL DEFAULT 'draft',
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,

  CONSTRAINT pk_properties PRIMARY KEY (id),
  CONSTRAINT fk_properties_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_properties_slug UNIQUE (slug),
  CONSTRAINT uq_properties_id_org UNIQUE (id, organization_id),
  CONSTRAINT chk_properties_slug_format
    CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  CONSTRAINT chk_properties_short_name_not_blank
    CHECK (char_length(trim(short_name)) > 0),
  CONSTRAINT chk_properties_default_language
    CHECK (default_language IN ('es', 'en', 'pt')),
  CONSTRAINT chk_properties_status
    CHECK (status IN ('draft', 'published', 'archived')),
  CONSTRAINT chk_properties_status_deleted_coherence
    CHECK (
      (status = 'archived' AND deleted_at IS NOT NULL)
      OR (status IN ('draft', 'published') AND deleted_at IS NULL)
    ),
  CONSTRAINT chk_properties_jsonb_validation
    CHECK (
      app_private.is_valid_localized_text(name, true)
      AND app_private.is_valid_localized_text(tagline, false)
      AND app_private.is_valid_localized_text(location_label, false)
      AND app_private.is_valid_localized_text(area_label, false)
      AND app_private.is_valid_localized_text_array(description_space)
      AND app_private.is_valid_localized_text_array(description_neighborhood)
      AND app_private.is_valid_nearby_places(nearby_places)
    ),
  CONSTRAINT chk_properties_map_embed_url
    CHECK (
      map_embed_url IS NULL
      OR map_embed_url ~ '^https://(www\.)?(google\.com/maps|maps\.google\.com|openstreetmap\.org)/'
    ),
  CONSTRAINT chk_properties_contact_non_empty
    CHECK (
      (whatsapp_number IS NULL OR char_length(trim(whatsapp_number)) > 0)
      AND (instagram_handle IS NULL OR char_length(trim(instagram_handle)) > 0)
    )
);

CREATE INDEX idx_properties_org_status
  ON public.properties (organization_id, status)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_properties_set_updated_at
  BEFORE UPDATE ON public.properties
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Tabla: public.units
-- ----------------------------------------------------------------------------
CREATE TABLE public.units (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  code text NOT NULL,
  name jsonb NOT NULL,
  unit_type text NOT NULL DEFAULT 'entire_place',
  max_guests smallint NOT NULL DEFAULT 2,
  bedrooms smallint NOT NULL DEFAULT 1,
  beds_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  bathrooms numeric(3,1) NOT NULL DEFAULT 1.0,
  base_nightly_rate numeric(10,2) NOT NULL,
  cleaning_fee numeric(10,2) NOT NULL DEFAULT 0.00,
  currency text NOT NULL DEFAULT 'USD',
  min_nights smallint NOT NULL DEFAULT 1,
  max_nights smallint NULL,
  sort_order integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,

  CONSTRAINT pk_units PRIMARY KEY (id),
  CONSTRAINT fk_units_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_units_property_org
    FOREIGN KEY (property_id, organization_id)
    REFERENCES public.properties(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_units_property_code UNIQUE (property_id, code),
  CONSTRAINT uq_units_id_org UNIQUE (id, organization_id),
  CONSTRAINT uq_units_id_property UNIQUE (id, property_id),
  CONSTRAINT chk_units_code_format
    CHECK (code ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  CONSTRAINT chk_units_type
    CHECK (unit_type IN ('entire_place', 'apartment', 'room', 'studio', 'cabin')),
  CONSTRAINT chk_units_capacity
    CHECK (max_guests >= 1 AND bedrooms >= 0 AND bathrooms >= 0),
  CONSTRAINT chk_units_rates
    CHECK (base_nightly_rate >= 0 AND cleaning_fee >= 0),
  CONSTRAINT chk_units_currency_iso
    CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT chk_units_nights
    CHECK (min_nights >= 1 AND (max_nights IS NULL OR max_nights >= min_nights)),
  CONSTRAINT chk_units_sort_order
    CHECK (sort_order >= 0),
  CONSTRAINT chk_units_status
    CHECK (status IN ('active', 'inactive', 'archived')),
  CONSTRAINT chk_units_status_deleted_coherence
    CHECK (
      (status = 'archived' AND deleted_at IS NOT NULL)
      OR (status IN ('active', 'inactive') AND deleted_at IS NULL)
    ),
  CONSTRAINT chk_units_jsonb_validation
    CHECK (
      app_private.is_valid_localized_text(name, true)
      AND app_private.is_valid_localized_text(beds_summary, false)
    )
);

CREATE INDEX idx_units_property_active
  ON public.units (property_id, sort_order)
  WHERE status = 'active' AND deleted_at IS NULL;

CREATE INDEX idx_units_org_active
  ON public.units (organization_id)
  WHERE status = 'active' AND deleted_at IS NULL;

CREATE TRIGGER trg_units_set_updated_at
  BEFORE UPDATE ON public.units
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Tabla: public.property_media
-- ----------------------------------------------------------------------------
CREATE TABLE public.property_media (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL,
  unit_id uuid NULL,
  media_type text NOT NULL DEFAULT 'image',
  storage_bucket text NOT NULL DEFAULT 'property-media',
  storage_path text NOT NULL,
  poster_storage_path text NULL,
  alt_text jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_cover boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_property_media PRIMARY KEY (id),
  CONSTRAINT fk_property_media_property
    FOREIGN KEY (property_id)
    REFERENCES public.properties(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_property_media_unit_property
    FOREIGN KEY (unit_id, property_id)
    REFERENCES public.units(id, property_id)
    ON DELETE SET NULL (unit_id),
  CONSTRAINT chk_property_media_type
    CHECK (media_type IN ('image', 'video')),
  CONSTRAINT chk_property_media_cover_image_only
    CHECK (NOT is_cover OR media_type = 'image'),
  CONSTRAINT chk_property_media_poster_video_only
    CHECK (poster_storage_path IS NULL OR media_type = 'video'),
  CONSTRAINT chk_property_media_paths_non_empty
    CHECK (
      char_length(trim(storage_bucket)) > 0
      AND char_length(trim(storage_path)) > 0
      AND (poster_storage_path IS NULL OR char_length(trim(poster_storage_path)) > 0)
    ),
  CONSTRAINT chk_property_media_sort_order
    CHECK (sort_order >= 0),
  CONSTRAINT chk_property_media_alt_jsonb
    CHECK (app_private.is_valid_localized_text(alt_text, false))
);

CREATE UNIQUE INDEX uq_property_media_cover_property
  ON public.property_media (property_id)
  WHERE is_cover = true AND unit_id IS NULL AND media_type = 'image';

CREATE UNIQUE INDEX uq_property_media_cover_unit
  ON public.property_media (unit_id)
  WHERE is_cover = true AND unit_id IS NOT NULL AND media_type = 'image';

CREATE INDEX idx_property_media_gallery
  ON public.property_media (property_id, unit_id, sort_order);

CREATE INDEX idx_property_media_unit_id
  ON public.property_media (unit_id)
  WHERE unit_id IS NOT NULL;

CREATE TRIGGER trg_property_media_set_updated_at
  BEFORE UPDATE ON public.property_media
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Tabla: public.amenities (catálogo global)
-- ----------------------------------------------------------------------------
CREATE TABLE public.amenities (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  code text NOT NULL,
  icon_key text NOT NULL,
  category text NOT NULL DEFAULT 'general',
  label jsonb NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_amenities PRIMARY KEY (id),
  CONSTRAINT uq_amenities_code UNIQUE (code),
  CONSTRAINT chk_amenities_code_format
    CHECK (code ~ '^[a-z0-9]+(?:_[a-z0-9]+)*$'),
  CONSTRAINT chk_amenities_icon_non_empty
    CHECK (char_length(trim(icon_key)) > 0),
  CONSTRAINT chk_amenities_category
    CHECK (
      category IN (
        'connectivity',
        'climate',
        'kitchen',
        'access',
        'outdoor',
        'entertainment',
        'general'
      )
    ),
  CONSTRAINT chk_amenities_sort_order
    CHECK (sort_order >= 0),
  CONSTRAINT chk_amenities_label_jsonb
    CHECK (app_private.is_valid_localized_text(label, true))
);

-- ----------------------------------------------------------------------------
-- 6. Tabla: public.property_amenities
-- ----------------------------------------------------------------------------
CREATE TABLE public.property_amenities (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL,
  amenity_id uuid NOT NULL,
  custom_detail jsonb NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_property_amenities PRIMARY KEY (id),
  CONSTRAINT fk_property_amenities_property
    FOREIGN KEY (property_id)
    REFERENCES public.properties(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_property_amenities_amenity
    FOREIGN KEY (amenity_id)
    REFERENCES public.amenities(id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_property_amenities_prop_amenity UNIQUE (property_id, amenity_id),
  CONSTRAINT chk_property_amenities_sort_order
    CHECK (sort_order >= 0),
  CONSTRAINT chk_property_amenities_detail_jsonb
    CHECK (custom_detail IS NULL OR app_private.is_valid_localized_text(custom_detail, true))
);

CREATE INDEX idx_property_amenities_prop_order
  ON public.property_amenities (property_id, sort_order);

CREATE INDEX idx_property_amenities_amenity_id
  ON public.property_amenities (amenity_id);

-- ----------------------------------------------------------------------------
-- 7. Tabla: public.property_rules
-- ----------------------------------------------------------------------------
CREATE TABLE public.property_rules (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL,
  icon_key text NOT NULL DEFAULT 'info',
  title jsonb NOT NULL,
  detail jsonb NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_property_rules PRIMARY KEY (id),
  CONSTRAINT fk_property_rules_property
    FOREIGN KEY (property_id)
    REFERENCES public.properties(id)
    ON DELETE CASCADE,
  CONSTRAINT chk_property_rules_icon_key
    CHECK (icon_key IN ('checkin', 'checkout', 'smoking', 'parties', 'pets', 'info')),
  CONSTRAINT chk_property_rules_sort_order
    CHECK (sort_order >= 0),
  CONSTRAINT chk_property_rules_jsonb
    CHECK (
      app_private.is_valid_localized_text(title, true)
      AND app_private.is_valid_localized_text(detail, true)
    )
);

CREATE INDEX idx_property_rules_prop_order
  ON public.property_rules (property_id, sort_order);

CREATE TRIGGER trg_property_rules_set_updated_at
  BEFORE UPDATE ON public.property_rules
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. Tabla: public.property_reviews
--    NOTA: La FK compuesta (booking_id, property_id) -> public.bookings(id, property_id)
--          se agregará en la migración del Bloque C una vez creada public.bookings.
-- ----------------------------------------------------------------------------
CREATE TABLE public.property_reviews (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL,
  booking_id uuid NULL,
  author_name text NOT NULL,
  author_origin jsonb NULL,
  stay_date_label jsonb NULL,
  rating smallint NOT NULL,
  source text NOT NULL DEFAULT 'direct',
  comment jsonb NOT NULL,
  is_verified boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT false,
  reviewed_at timestamptz NULL,
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_property_reviews PRIMARY KEY (id),
  CONSTRAINT fk_property_reviews_property
    FOREIGN KEY (property_id)
    REFERENCES public.properties(id)
    ON DELETE CASCADE,
  CONSTRAINT chk_property_reviews_author_non_empty
    CHECK (char_length(trim(author_name)) > 0),
  CONSTRAINT chk_property_reviews_rating
    CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT chk_property_reviews_source
    CHECK (source IN ('direct', 'airbnb', 'google', 'booking')),
  CONSTRAINT chk_property_reviews_booking_verified
    CHECK (booking_id IS NULL OR is_verified = true),
  CONSTRAINT chk_property_reviews_verified_source
    CHECK (
      NOT is_verified
      OR booking_id IS NOT NULL
      OR source IN ('airbnb', 'google', 'booking')
    ),
  CONSTRAINT chk_property_reviews_published_coherence
    CHECK (
      (is_published = true AND published_at IS NOT NULL)
      OR (is_published = false)
    ),
  CONSTRAINT chk_property_reviews_jsonb
    CHECK (
      app_private.is_valid_localized_text(comment, true)
      AND (author_origin IS NULL OR app_private.is_valid_localized_text(author_origin, true))
      AND (stay_date_label IS NULL OR app_private.is_valid_localized_text(stay_date_label, true))
    )
);

CREATE UNIQUE INDEX uq_property_reviews_booking
  ON public.property_reviews (booking_id)
  WHERE booking_id IS NOT NULL;

CREATE INDEX idx_property_reviews_public
  ON public.property_reviews (property_id, published_at DESC)
  WHERE is_published = true;

CREATE INDEX idx_property_reviews_prop_created
  ON public.property_reviews (property_id, created_at DESC);

CREATE TRIGGER trg_property_reviews_set_updated_at
  BEFORE UPDATE ON public.property_reviews
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. Validación pre-publicación y actualización de published_at en properties
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.validate_property_before_publish()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_lang text;
  v_has_space_paragraph boolean := false;
  v_para jsonb;
  v_has_active_unit boolean := false;
  v_has_image boolean := false;
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status <> 'published') THEN
    v_lang := NEW.default_language;

    IF pg_catalog.char_length(pg_catalog.btrim(COALESCE(NEW.name ->> v_lang, ''))) = 0 THEN
      RAISE EXCEPTION 'Cannot publish property: name is required in default language (%)', v_lang
        USING ERRCODE = '22023';
    END IF;

    IF pg_catalog.char_length(pg_catalog.btrim(COALESCE(NEW.tagline ->> v_lang, ''))) = 0 THEN
      RAISE EXCEPTION 'Cannot publish property: tagline is required in default language (%)', v_lang
        USING ERRCODE = '22023';
    END IF;

    IF pg_catalog.char_length(pg_catalog.btrim(COALESCE(NEW.location_label ->> v_lang, ''))) = 0 THEN
      RAISE EXCEPTION 'Cannot publish property: location_label is required in default language (%)', v_lang
        USING ERRCODE = '22023';
    END IF;

    FOR v_para IN SELECT * FROM pg_catalog.jsonb_array_elements(NEW.description_space)
    LOOP
      IF pg_catalog.char_length(pg_catalog.btrim(COALESCE(v_para ->> v_lang, ''))) > 0 THEN
        v_has_space_paragraph := true;
        EXIT;
      END IF;
    END LOOP;

    IF NOT v_has_space_paragraph THEN
      RAISE EXCEPTION 'Cannot publish property: at least one description_space paragraph is required in default language (%)', v_lang
        USING ERRCODE = '22023';
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.units AS u
      WHERE u.property_id = NEW.id
        AND u.status = 'active'
        AND u.deleted_at IS NULL
    ) INTO v_has_active_unit;

    IF NOT v_has_active_unit THEN
      RAISE EXCEPTION 'Cannot publish property: at least one active unit is required'
        USING ERRCODE = '22023';
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.property_media AS pm
      WHERE pm.property_id = NEW.id
        AND pm.media_type = 'image'
    ) INTO v_has_image;

    IF NOT v_has_image THEN
      RAISE EXCEPTION 'Cannot publish property: at least one image is required in property_media'
        USING ERRCODE = '22023';
    END IF;

    NEW.published_at := now();
    NEW.deleted_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.validate_property_before_publish() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_properties_validate_before_publish
  BEFORE INSERT OR UPDATE OF status, default_language, name, tagline, location_label, description_space
  ON public.properties
  FOR EACH ROW
  EXECUTE FUNCTION app_private.validate_property_before_publish();

-- ----------------------------------------------------------------------------
-- 10. Funciones auxiliares SECURITY DEFINER para RLS (sin SELECT directo a anon)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.is_published_property(
  p_property_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.properties AS p
    WHERE p.id = p_property_id
      AND p.status = 'published'
      AND p.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION app_private.is_public_active_unit(
  p_unit_id uuid,
  p_property_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.units AS u
    JOIN public.properties AS p
      ON p.id = u.property_id
    WHERE u.id = p_unit_id
      AND u.property_id = p_property_id
      AND u.status = 'active'
      AND u.deleted_at IS NULL
      AND p.status = 'published'
      AND p.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION app_private.is_property_org_member(
  p_property_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_org_id uuid;
BEGIN
  SELECT p.organization_id
  INTO v_org_id
  FROM public.properties AS p
  WHERE p.id = p_property_id;

  IF v_org_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN app_private.is_active_org_member(v_org_id);
END;
$$;

CREATE OR REPLACE FUNCTION app_private.has_property_org_role(
  p_property_id uuid,
  p_allowed_roles text[]
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_org_id uuid;
BEGIN
  SELECT p.organization_id
  INTO v_org_id
  FROM public.properties AS p
  WHERE p.id = p_property_id;

  IF v_org_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN app_private.has_active_org_role(v_org_id, p_allowed_roles);
END;
$$;

REVOKE ALL ON FUNCTION app_private.is_published_property(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.is_public_active_unit(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.is_property_org_member(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.has_property_org_role(uuid, text[]) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION app_private.is_published_property(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_public_active_unit(uuid, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_property_org_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.has_property_org_role(uuid, text[]) TO authenticated;

-- ----------------------------------------------------------------------------
-- 11. RPCs públicas controladas para /p/[slug] (sin address_private)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_property_by_slug(
  p_slug text
)
RETURNS TABLE (
  id uuid,
  slug text,
  short_name text,
  name jsonb,
  tagline jsonb,
  description_space jsonb,
  description_neighborhood jsonb,
  location_label jsonb,
  area_label jsonb,
  map_embed_url text,
  nearby_places jsonb,
  check_in_from time,
  check_out_until time,
  whatsapp_number text,
  instagram_handle text,
  instagram_url text,
  default_language text,
  published_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p.id,
    p.slug,
    p.short_name,
    p.name,
    p.tagline,
    p.description_space,
    p.description_neighborhood,
    p.location_label,
    p.area_label,
    p.map_embed_url,
    p.nearby_places,
    p.check_in_from,
    p.check_out_until,
    p.whatsapp_number,
    p.instagram_handle,
    p.instagram_url,
    p.default_language,
    p.published_at
  FROM public.properties AS p
  WHERE p.slug = p_slug
    AND p.status = 'published'
    AND p.deleted_at IS NULL
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_property_by_slug(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_property_by_slug(text)
  TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_property_bundle(
  p_slug text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_property_id uuid;
  v_property jsonb;
  v_units jsonb;
  v_media jsonb;
  v_amenities jsonb;
  v_rules jsonb;
  v_reviews jsonb;
BEGIN
  SELECT
    p.id,
    pg_catalog.jsonb_build_object(
      'id', p.id,
      'slug', p.slug,
      'short_name', p.short_name,
      'name', p.name,
      'tagline', p.tagline,
      'description_space', p.description_space,
      'description_neighborhood', p.description_neighborhood,
      'location_label', p.location_label,
      'area_label', p.area_label,
      'map_embed_url', p.map_embed_url,
      'nearby_places', p.nearby_places,
      'check_in_from', p.check_in_from,
      'check_out_until', p.check_out_until,
      'whatsapp_number', p.whatsapp_number,
      'instagram_handle', p.instagram_handle,
      'instagram_url', p.instagram_url,
      'default_language', p.default_language,
      'published_at', p.published_at
    )
  INTO v_property_id, v_property
  FROM public.properties AS p
  WHERE p.slug = p_slug
    AND p.status = 'published'
    AND p.deleted_at IS NULL
  LIMIT 1;

  IF v_property_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', u.id,
        'code', u.code,
        'name', u.name,
        'unit_type', u.unit_type,
        'max_guests', u.max_guests,
        'bedrooms', u.bedrooms,
        'beds_summary', u.beds_summary,
        'bathrooms', u.bathrooms,
        'base_nightly_rate', u.base_nightly_rate,
        'cleaning_fee', u.cleaning_fee,
        'currency', u.currency,
        'min_nights', u.min_nights,
        'max_nights', u.max_nights,
        'sort_order', u.sort_order
      )
      ORDER BY u.sort_order ASC, u.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_units
  FROM public.units AS u
  WHERE u.property_id = v_property_id
    AND u.status = 'active'
    AND u.deleted_at IS NULL;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', pm.id,
        'unit_id', pm.unit_id,
        'media_type', pm.media_type,
        'storage_bucket', pm.storage_bucket,
        'storage_path', pm.storage_path,
        'poster_storage_path', pm.poster_storage_path,
        'alt_text', pm.alt_text,
        'is_cover', pm.is_cover,
        'sort_order', pm.sort_order
      )
      ORDER BY pm.sort_order ASC, pm.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_media
  FROM public.property_media AS pm
  WHERE pm.property_id = v_property_id
    AND (
      pm.unit_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.units AS u
        WHERE u.id = pm.unit_id
          AND u.property_id = v_property_id
          AND u.status = 'active'
          AND u.deleted_at IS NULL
      )
    );

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', pa.id,
        'code', a.code,
        'icon_key', a.icon_key,
        'category', a.category,
        'label', a.label,
        'custom_detail', pa.custom_detail,
        'sort_order', pa.sort_order
      )
      ORDER BY pa.sort_order ASC, a.sort_order ASC
    ),
    '[]'::jsonb
  )
  INTO v_amenities
  FROM public.property_amenities AS pa
  JOIN public.amenities AS a
    ON a.id = pa.amenity_id
  WHERE pa.property_id = v_property_id
    AND a.is_active = true;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', pr.id,
        'icon_key', pr.icon_key,
        'title', pr.title,
        'detail', pr.detail,
        'sort_order', pr.sort_order
      )
      ORDER BY pr.sort_order ASC, pr.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_rules
  FROM public.property_rules AS pr
  WHERE pr.property_id = v_property_id
    AND pr.is_active = true;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', rv.id,
        'author_name', rv.author_name,
        'author_origin', rv.author_origin,
        'stay_date_label', rv.stay_date_label,
        'rating', rv.rating,
        'source', rv.source,
        'comment', rv.comment,
        'is_verified', rv.is_verified,
        'published_at', rv.published_at
      )
      ORDER BY rv.published_at DESC, rv.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_reviews
  FROM public.property_reviews AS rv
  WHERE rv.property_id = v_property_id
    AND rv.is_published = true;

  RETURN pg_catalog.jsonb_build_object(
    'property', v_property,
    'units', v_units,
    'media', v_media,
    'amenities', v_amenities,
    'rules', v_rules,
    'reviews', v_reviews
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_property_bundle(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_property_bundle(text)
  TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 12. Permisos de tabla y Row Level Security (RLS)
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.properties FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.units FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.property_media FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.amenities FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.property_amenities FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.property_rules FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.property_reviews FROM PUBLIC, anon, authenticated;

-- anon SIN SELECT directo sobre public.properties (protege address_private)
GRANT SELECT, INSERT, UPDATE ON TABLE public.properties TO authenticated;

GRANT SELECT ON TABLE public.units TO anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.units TO authenticated;

GRANT SELECT ON TABLE public.property_media TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.property_media TO authenticated;

GRANT SELECT ON TABLE public.amenities TO anon, authenticated;

GRANT SELECT ON TABLE public.property_amenities TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.property_amenities TO authenticated;

GRANT SELECT ON TABLE public.property_rules TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.property_rules TO authenticated;

GRANT SELECT ON TABLE public.property_reviews TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.property_reviews TO authenticated;

ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_amenities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_reviews ENABLE ROW LEVEL SECURITY;

-- Políticas: public.properties (solo authenticated; anon usa RPCs públicas)
CREATE POLICY properties_select_org_member
  ON public.properties
  FOR SELECT
  TO authenticated
  USING (
    app_private.is_active_org_member(organization_id)
  );

CREATE POLICY properties_insert_managers
  ON public.properties
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY properties_update_managers
  ON public.properties
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
    AND (
      status <> 'archived'
      OR app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin'])
    )
  )
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.units
CREATE POLICY units_select_public
  ON public.units
  FOR SELECT
  TO anon
  USING (
    status = 'active'
    AND deleted_at IS NULL
    AND app_private.is_published_property(property_id)
  );

CREATE POLICY units_select_org_member
  ON public.units
  FOR SELECT
  TO authenticated
  USING (
    app_private.is_active_org_member(organization_id)
  );

CREATE POLICY units_insert_managers
  ON public.units
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY units_update_managers
  ON public.units
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  )
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.property_media
CREATE POLICY property_media_select_public
  ON public.property_media
  FOR SELECT
  TO anon
  USING (
    app_private.is_published_property(property_id)
    AND (
      unit_id IS NULL
      OR app_private.is_public_active_unit(unit_id, property_id)
    )
  );

CREATE POLICY property_media_select_org_member
  ON public.property_media
  FOR SELECT
  TO authenticated
  USING (
    app_private.is_property_org_member(property_id)
  );

CREATE POLICY property_media_insert_managers
  ON public.property_media
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY property_media_update_managers
  ON public.property_media
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  )
  WITH CHECK (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY property_media_delete_managers
  ON public.property_media
  FOR DELETE
  TO authenticated
  USING (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.amenities (catálogo global solo lectura para clientes)
CREATE POLICY amenities_select_active
  ON public.amenities
  FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
  );

-- Políticas: public.property_amenities
CREATE POLICY property_amenities_select_public
  ON public.property_amenities
  FOR SELECT
  TO anon
  USING (
    app_private.is_published_property(property_id)
  );

CREATE POLICY property_amenities_select_org_member
  ON public.property_amenities
  FOR SELECT
  TO authenticated
  USING (
    app_private.is_property_org_member(property_id)
  );

CREATE POLICY property_amenities_insert_managers
  ON public.property_amenities
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY property_amenities_update_managers
  ON public.property_amenities
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  )
  WITH CHECK (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY property_amenities_delete_managers
  ON public.property_amenities
  FOR DELETE
  TO authenticated
  USING (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.property_rules
CREATE POLICY property_rules_select_public
  ON public.property_rules
  FOR SELECT
  TO anon
  USING (
    is_active = true
    AND app_private.is_published_property(property_id)
  );

CREATE POLICY property_rules_select_org_member
  ON public.property_rules
  FOR SELECT
  TO authenticated
  USING (
    app_private.is_property_org_member(property_id)
  );

CREATE POLICY property_rules_insert_managers
  ON public.property_rules
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY property_rules_update_managers
  ON public.property_rules
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  )
  WITH CHECK (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY property_rules_delete_managers
  ON public.property_rules
  FOR DELETE
  TO authenticated
  USING (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.property_reviews
CREATE POLICY property_reviews_select_public
  ON public.property_reviews
  FOR SELECT
  TO anon
  USING (
    is_published = true
    AND app_private.is_published_property(property_id)
  );

CREATE POLICY property_reviews_select_org_member
  ON public.property_reviews
  FOR SELECT
  TO authenticated
  USING (
    app_private.is_property_org_member(property_id)
  );

CREATE POLICY property_reviews_insert_managers
  ON public.property_reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY property_reviews_update_managers
  ON public.property_reviews
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  )
  WITH CHECK (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY property_reviews_delete_managers
  ON public.property_reviews
  FOR DELETE
  TO authenticated
  USING (
    app_private.has_property_org_role(property_id, ARRAY['owner', 'admin', 'manager'])
  );

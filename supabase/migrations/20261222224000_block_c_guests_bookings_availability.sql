-- ============================================================================
-- FASE 2.3.2 — BLOQUE C: Huéspedes, Reservas, Disponibilidad y Acceso
-- Tablas: guests, bookings, booking_guests, availability_blocks,
--         guest_access_tokens
-- Referencia: docs/PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_C_PRD.md
-- Dependencias: Bloque A (app_private, organizations, organization_memberships,
--               set_updated_at, current_user_profile_id, has_active_org_role)
--               Bloque B (properties, units, property_reviews)
-- ============================================================================

-- Extensión requerida para restricciones EXCLUDE USING gist con uuid + daterange
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ----------------------------------------------------------------------------
-- 1. Tabla: public.guests
-- ----------------------------------------------------------------------------
CREATE TABLE public.guests (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  full_name text NOT NULL,
  email text NULL,
  phone text NULL,
  phone_normalized text NULL,
  document_type text NULL,
  document_number text NULL,
  country_code text NULL,
  preferred_language text NOT NULL DEFAULT 'es',
  notes text NULL,
  status text NOT NULL DEFAULT 'active',
  anonymized_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,

  CONSTRAINT pk_guests PRIMARY KEY (id),
  CONSTRAINT fk_guests_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_guests_id_org UNIQUE (id, organization_id),
  CONSTRAINT chk_guests_full_name_non_blank
    CHECK (char_length(trim(full_name)) > 0),
  CONSTRAINT chk_guests_email_normalized
    CHECK (
      email IS NULL
      OR (
        email = lower(trim(email))
        AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
      )
    ),
  CONSTRAINT chk_guests_phone_e164
    CHECK (phone_normalized IS NULL OR phone_normalized ~ '^\+[1-9][0-9]{6,14}$'),
  CONSTRAINT chk_guests_document_type
    CHECK (document_type IS NULL OR document_type IN ('dni', 'passport', 'cuit', 'id_card', 'other')),
  CONSTRAINT chk_guests_country_code
    CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
  CONSTRAINT chk_guests_language
    CHECK (preferred_language IN ('es', 'en', 'pt')),
  CONSTRAINT chk_guests_status
    CHECK (status IN ('active', 'archived', 'anonymized')),
  CONSTRAINT chk_guests_status_coherence
    CHECK (
      (status = 'active' AND deleted_at IS NULL AND anonymized_at IS NULL)
      OR (status = 'archived' AND deleted_at IS NOT NULL AND anonymized_at IS NULL)
      OR (
        status = 'anonymized'
        AND anonymized_at IS NOT NULL
        AND email IS NULL
        AND phone IS NULL
        AND phone_normalized IS NULL
        AND document_type IS NULL
        AND document_number IS NULL
        AND notes IS NULL
      )
    )
);

-- Índices no únicos de búsqueda y detección de posibles duplicados
CREATE INDEX idx_guests_org_email
  ON public.guests (organization_id, lower(email))
  WHERE email IS NOT NULL AND status = 'active';

CREATE INDEX idx_guests_org_phone
  ON public.guests (organization_id, phone_normalized)
  WHERE phone_normalized IS NOT NULL AND status = 'active';

CREATE INDEX idx_guests_org_name
  ON public.guests (organization_id, full_name)
  WHERE status = 'active';

CREATE TRIGGER trg_guests_set_updated_at
  BEFORE UPDATE ON public.guests
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Tabla: public.bookings
-- ----------------------------------------------------------------------------
CREATE TABLE public.bookings (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  source text NOT NULL DEFAULT 'direct',
  external_reference text NULL,
  status text NOT NULL DEFAULT 'pending',
  check_in_date date NOT NULL,
  check_out_date date NOT NULL,
  nights_count integer NOT NULL,
  guests_count smallint NOT NULL DEFAULT 1,
  currency text NOT NULL DEFAULT 'USD',
  nightly_rate_snapshot numeric(10,2) NULL,
  subtotal_amount numeric(10,2) NULL,
  cleaning_fee_snapshot numeric(10,2) NOT NULL DEFAULT 0.00,
  total_amount numeric(10,2) NULL,
  payment_status text NOT NULL DEFAULT 'unpaid',
  payment_method_note text NULL,
  contact_name text NOT NULL,
  contact_email text NULL,
  contact_phone text NULL,
  guest_notes text NULL,
  internal_notes text NULL,
  expires_at timestamptz NULL,
  confirmed_at timestamptz NULL,
  confirmed_by_membership_id uuid NULL,
  checked_in_at timestamptz NULL,
  checked_out_at timestamptz NULL,
  cancelled_at timestamptz NULL,
  cancellation_reason text NULL,
  expired_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_bookings PRIMARY KEY (id),
  CONSTRAINT fk_bookings_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_property_org
    FOREIGN KEY (property_id, organization_id)
    REFERENCES public.properties(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_unit_org
    FOREIGN KEY (unit_id, organization_id)
    REFERENCES public.units(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_unit_property
    FOREIGN KEY (unit_id, property_id)
    REFERENCES public.units(id, property_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_confirmed_by
    FOREIGN KEY (confirmed_by_membership_id, organization_id)
    REFERENCES public.organization_memberships(id, organization_id)
    ON DELETE SET NULL (confirmed_by_membership_id),
  CONSTRAINT uq_bookings_id_org UNIQUE (id, organization_id),
  CONSTRAINT uq_bookings_id_property UNIQUE (id, property_id),
  CONSTRAINT uq_bookings_id_unit UNIQUE (id, unit_id),
  CONSTRAINT chk_bookings_source
    CHECK (source IN ('direct', 'airbnb', 'booking', 'manual', 'other')),
  CONSTRAINT chk_bookings_status
    CHECK (status IN ('pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'expired')),
  CONSTRAINT chk_bookings_dates
    CHECK (check_out_date > check_in_date AND nights_count = (check_out_date - check_in_date)),
  CONSTRAINT chk_bookings_guests_count
    CHECK (guests_count >= 1),
  CONSTRAINT chk_bookings_currency
    CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT chk_bookings_amounts
    CHECK (
      (nightly_rate_snapshot IS NULL OR nightly_rate_snapshot >= 0)
      AND (subtotal_amount IS NULL OR subtotal_amount >= 0)
      AND cleaning_fee_snapshot >= 0
      AND (total_amount IS NULL OR total_amount >= 0)
    ),
  CONSTRAINT chk_bookings_payment_status
    CHECK (payment_status IN ('unpaid', 'partial', 'paid', 'refunded', 'not_applicable')),
  CONSTRAINT chk_bookings_contact_name
    CHECK (char_length(trim(contact_name)) > 0),
  CONSTRAINT chk_bookings_pending_expiration
    CHECK (
      (source = 'direct' AND status = 'pending' AND expires_at IS NOT NULL)
      OR (source <> 'direct' OR status <> 'pending')
    ),
  CONSTRAINT chk_bookings_status_timestamps
    CHECK (
      (
        status = 'pending'
        AND confirmed_at IS NULL
        AND checked_in_at IS NULL
        AND checked_out_at IS NULL
        AND cancelled_at IS NULL
        AND expired_at IS NULL
      )
      OR (
        status = 'confirmed'
        AND confirmed_at IS NOT NULL
        AND checked_in_at IS NULL
        AND checked_out_at IS NULL
        AND cancelled_at IS NULL
        AND expired_at IS NULL
      )
      OR (
        status = 'checked_in'
        AND confirmed_at IS NOT NULL
        AND checked_in_at IS NOT NULL
        AND checked_out_at IS NULL
        AND cancelled_at IS NULL
        AND expired_at IS NULL
      )
      OR (
        status = 'checked_out'
        AND confirmed_at IS NOT NULL
        AND checked_in_at IS NOT NULL
        AND checked_out_at IS NOT NULL
        AND cancelled_at IS NULL
        AND expired_at IS NULL
      )
      OR (
        status = 'cancelled'
        AND cancelled_at IS NOT NULL
        AND expired_at IS NULL
      )
      OR (
        status = 'expired'
        AND expired_at IS NOT NULL
        AND confirmed_at IS NULL
        AND checked_in_at IS NULL
        AND checked_out_at IS NULL
        AND cancelled_at IS NULL
      )
    ),
  CONSTRAINT excl_bookings_no_overlap
    EXCLUDE USING gist (
      unit_id WITH =,
      daterange(check_in_date, check_out_date, '[)') WITH &&
    )
    WHERE (status IN ('confirmed', 'checked_in'))
);

CREATE UNIQUE INDEX idx_bookings_external_ref_unique
  ON public.bookings (organization_id, source, external_reference)
  WHERE external_reference IS NOT NULL;

CREATE INDEX idx_bookings_org_dates
  ON public.bookings (organization_id, check_in_date, check_out_date)
  WHERE status IN ('pending', 'confirmed', 'checked_in');

CREATE INDEX idx_bookings_pending_expires
  ON public.bookings (expires_at)
  WHERE status = 'pending';

CREATE INDEX idx_bookings_unit_status
  ON public.bookings (unit_id, status, check_in_date);

CREATE INDEX idx_bookings_confirmed_by
  ON public.bookings (confirmed_by_membership_id)
  WHERE confirmed_by_membership_id IS NOT NULL;

CREATE TRIGGER trg_bookings_set_updated_at
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- Conecta la FK compuesta diferida de Bloque B (property_reviews -> bookings)
ALTER TABLE public.property_reviews
  ADD CONSTRAINT fk_property_reviews_booking_property
  FOREIGN KEY (booking_id, property_id)
  REFERENCES public.bookings(id, property_id)
  ON DELETE RESTRICT;

-- ----------------------------------------------------------------------------
-- 3. Tabla: public.booking_guests
-- ----------------------------------------------------------------------------
CREATE TABLE public.booking_guests (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  booking_id uuid NOT NULL,
  guest_id uuid NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_booking_guests PRIMARY KEY (id),
  CONSTRAINT fk_booking_guests_booking_org
    FOREIGN KEY (booking_id, organization_id)
    REFERENCES public.bookings(id, organization_id)
    ON DELETE CASCADE,
  CONSTRAINT fk_booking_guests_guest_org
    FOREIGN KEY (guest_id, organization_id)
    REFERENCES public.guests(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_booking_guests_pair UNIQUE (booking_id, guest_id)
);

-- Garantiza como máximo 1 huésped principal por reserva
CREATE UNIQUE INDEX idx_booking_guests_one_primary
  ON public.booking_guests (booking_id)
  WHERE is_primary = true;

CREATE INDEX idx_booking_guests_guest
  ON public.booking_guests (guest_id);

-- ----------------------------------------------------------------------------
-- 4. Tabla: public.availability_blocks
--    NOTA: Las FKs compuestas hacia public.calendar_connections
--          ((calendar_connection_id, organization_id) y (calendar_connection_id, unit_id))
--          se agregarán en la migración del Bloque D una vez creada esa tabla.
-- ----------------------------------------------------------------------------
CREATE TABLE public.availability_blocks (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  block_type text NOT NULL DEFAULT 'manual',
  source text NOT NULL DEFAULT 'manual',
  status text NOT NULL DEFAULT 'active',
  start_date date NOT NULL,
  end_date date NOT NULL,
  calendar_connection_id uuid NULL,
  external_uid text NULL,
  summary text NULL,
  created_by_membership_id uuid NULL,
  released_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_availability_blocks PRIMARY KEY (id),
  CONSTRAINT fk_avail_blocks_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_avail_blocks_property_org
    FOREIGN KEY (property_id, organization_id)
    REFERENCES public.properties(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_avail_blocks_unit_org
    FOREIGN KEY (unit_id, organization_id)
    REFERENCES public.units(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_avail_blocks_unit_property
    FOREIGN KEY (unit_id, property_id)
    REFERENCES public.units(id, property_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_avail_blocks_created_by
    FOREIGN KEY (created_by_membership_id, organization_id)
    REFERENCES public.organization_memberships(id, organization_id)
    ON DELETE SET NULL (created_by_membership_id),
  -- Claves candidatas requeridas por Bloque E (incidents.availability_block_id)
  CONSTRAINT uq_availability_blocks_id_org UNIQUE (id, organization_id),
  CONSTRAINT uq_availability_blocks_id_unit UNIQUE (id, unit_id),
  CONSTRAINT chk_avail_blocks_type
    CHECK (block_type IN ('manual', 'maintenance', 'ical', 'other')),
  CONSTRAINT chk_avail_blocks_source
    CHECK (source IN ('manual', 'airbnb_ical', 'booking_ical', 'other_ical')),
  CONSTRAINT chk_avail_blocks_status
    CHECK (status IN ('active', 'released')),
  CONSTRAINT chk_avail_blocks_dates
    CHECK (end_date > start_date),
  CONSTRAINT chk_avail_blocks_status_released
    CHECK (
      (status = 'released' AND released_at IS NOT NULL)
      OR (status = 'active' AND released_at IS NULL)
    ),
  CONSTRAINT chk_avail_blocks_type_source_coherence
    CHECK (
      (block_type = 'manual' AND source = 'manual' AND calendar_connection_id IS NULL)
      OR (block_type = 'maintenance' AND source = 'manual' AND calendar_connection_id IS NULL)
      OR (
        block_type = 'ical'
        AND source IN ('airbnb_ical', 'booking_ical', 'other_ical')
        AND calendar_connection_id IS NOT NULL
      )
      OR (
        block_type = 'other'
        AND (
          (source = 'manual' AND calendar_connection_id IS NULL)
          OR (source = 'other_ical' AND calendar_connection_id IS NOT NULL)
        )
      )
    ),
  CONSTRAINT excl_avail_blocks_no_overlap
    EXCLUDE USING gist (
      unit_id WITH =,
      daterange(start_date, end_date, '[)') WITH &&
    )
    WHERE (status = 'active' AND block_type IN ('manual', 'maintenance'))
);

CREATE UNIQUE INDEX idx_avail_blocks_ical_uid
  ON public.availability_blocks (calendar_connection_id, external_uid)
  WHERE calendar_connection_id IS NOT NULL
    AND external_uid IS NOT NULL
    AND status = 'active';

CREATE INDEX idx_avail_blocks_unit_active
  ON public.availability_blocks (unit_id, start_date, end_date)
  WHERE status = 'active';

CREATE INDEX idx_avail_blocks_created_by
  ON public.availability_blocks (created_by_membership_id)
  WHERE created_by_membership_id IS NOT NULL;

CREATE TRIGGER trg_availability_blocks_set_updated_at
  BEFORE UPDATE ON public.availability_blocks
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Tabla: public.guest_access_tokens
-- ----------------------------------------------------------------------------
CREATE TABLE public.guest_access_tokens (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  booking_id uuid NOT NULL,
  token_hash text NOT NULL,
  token_prefix text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  expires_at timestamptz NOT NULL,
  expired_at timestamptz NULL,
  revoked_at timestamptz NULL,
  revoked_by_membership_id uuid NULL,
  last_used_at timestamptz NULL,
  use_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_guest_access_tokens PRIMARY KEY (id),
  CONSTRAINT fk_guest_tokens_booking_org
    FOREIGN KEY (booking_id, organization_id)
    REFERENCES public.bookings(id, organization_id)
    ON DELETE CASCADE,
  CONSTRAINT fk_guest_tokens_revoked_by
    FOREIGN KEY (revoked_by_membership_id, organization_id)
    REFERENCES public.organization_memberships(id, organization_id)
    ON DELETE SET NULL (revoked_by_membership_id),
  CONSTRAINT uq_guest_access_tokens_hash UNIQUE (token_hash),
  -- Clave candidata requerida por la FK compuesta de concierge_conversations (Bloque F)
  CONSTRAINT uq_guest_access_tokens_id_org_booking UNIQUE (id, organization_id, booking_id),
  CONSTRAINT chk_guest_tokens_status
    CHECK (status IN ('active', 'revoked', 'expired')),
  CONSTRAINT chk_guest_tokens_hash_format
    CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  CONSTRAINT chk_guest_tokens_prefix_non_blank
    CHECK (char_length(trim(token_prefix)) > 0),
  CONSTRAINT chk_guest_tokens_status_timestamps
    CHECK (
      (status = 'active' AND revoked_at IS NULL AND expired_at IS NULL)
      OR (status = 'revoked' AND revoked_at IS NOT NULL AND expired_at IS NULL)
      OR (status = 'expired' AND expired_at IS NOT NULL AND revoked_at IS NULL)
    ),
  CONSTRAINT chk_guest_tokens_use_count
    CHECK (use_count >= 0)
);

CREATE UNIQUE INDEX idx_guest_tokens_one_active_per_booking
  ON public.guest_access_tokens (booking_id)
  WHERE status = 'active';

CREATE INDEX idx_guest_tokens_booking
  ON public.guest_access_tokens (booking_id, created_at DESC);

CREATE INDEX idx_guest_tokens_expires
  ON public.guest_access_tokens (expires_at)
  WHERE status = 'active';

-- ----------------------------------------------------------------------------
-- 6. Triggers de integridad transaccional y ciclo de vida
-- ----------------------------------------------------------------------------

-- 6.1 Garantiza exactamente 1 huésped principal al finalizar la transacción
CREATE OR REPLACE FUNCTION app_private.assert_booking_has_primary_guest()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_booking_id uuid;
  v_primary_count bigint;
BEGIN
  IF TG_TABLE_NAME = 'bookings' THEN
    v_booking_id := NEW.id;
  ELSE
    v_booking_id := COALESCE(NEW.booking_id, OLD.booking_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.bookings WHERE id = v_booking_id) THEN
    RETURN NULL;
  END IF;

  SELECT count(*)
  INTO v_primary_count
  FROM public.booking_guests AS bg
  WHERE bg.booking_id = v_booking_id
    AND bg.is_primary = true;

  IF v_primary_count <> 1 THEN
    RAISE EXCEPTION 'Booking % must have exactly one primary guest (found %)', v_booking_id, v_primary_count
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION app_private.assert_booking_has_primary_guest() FROM PUBLIC, anon, authenticated;

CREATE CONSTRAINT TRIGGER trg_bookings_require_primary_guest
  AFTER INSERT ON public.bookings
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION app_private.assert_booking_has_primary_guest();

CREATE CONSTRAINT TRIGGER trg_booking_guests_keep_primary_guest
  AFTER UPDATE OR DELETE ON public.booking_guests
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION app_private.assert_booking_has_primary_guest();

-- 6.2 Valida transiciones de estado de bookings
CREATE OR REPLACE FUNCTION app_private.enforce_booking_status_transitions()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'pending' AND NEW.status IN ('confirmed', 'cancelled', 'expired') THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'confirmed' AND NEW.status IN ('checked_in', 'cancelled') THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'checked_in' AND NEW.status = 'checked_out' THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid booking status transition: % -> %', OLD.status, NEW.status
    USING ERRCODE = '22023';
END;
$$;

REVOKE ALL ON FUNCTION app_private.enforce_booking_status_transitions() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_bookings_enforce_status_transitions
  BEFORE UPDATE OF status ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION app_private.enforce_booking_status_transitions();

-- 6.3 Revoca automáticamente tokens activos al cancelar o expirar una reserva
CREATE OR REPLACE FUNCTION app_private.revoke_tokens_on_booking_invalidation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status IN ('cancelled', 'expired') AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE public.guest_access_tokens
    SET status = 'revoked',
        revoked_at = now(),
        revoked_by_membership_id = NULL
    WHERE booking_id = NEW.id
      AND status = 'active';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.revoke_tokens_on_booking_invalidation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_bookings_revoke_tokens_on_invalidation
  AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION app_private.revoke_tokens_on_booking_invalidation();

-- ----------------------------------------------------------------------------
-- 7. RPCs controladas de disponibilidad, confirmación, titular y expiración
-- ----------------------------------------------------------------------------

-- 7.1 Consulta pública de fechas ocupadas (sin PII)
CREATE OR REPLACE FUNCTION public.get_public_unit_unavailable_dates(
  p_property_slug text,
  p_unit_id uuid DEFAULT NULL
)
RETURNS TABLE (
  unit_id uuid,
  start_date date,
  end_date date
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    u.id AS unit_id,
    b.check_in_date AS start_date,
    b.check_out_date AS end_date
  FROM public.properties AS p
  JOIN public.units AS u
    ON u.property_id = p.id
  JOIN public.bookings AS b
    ON b.unit_id = u.id
  WHERE p.slug = p_property_slug
    AND p.status = 'published'
    AND p.deleted_at IS NULL
    AND u.status = 'active'
    AND u.deleted_at IS NULL
    AND (p_unit_id IS NULL OR u.id = p_unit_id)
    AND b.status IN ('confirmed', 'checked_in')
    AND b.check_out_date >= CURRENT_DATE

  UNION ALL

  SELECT
    u.id AS unit_id,
    ab.start_date,
    ab.end_date
  FROM public.properties AS p
  JOIN public.units AS u
    ON u.property_id = p.id
  JOIN public.availability_blocks AS ab
    ON ab.unit_id = u.id
  WHERE p.slug = p_property_slug
    AND p.status = 'published'
    AND p.deleted_at IS NULL
    AND u.status = 'active'
    AND u.deleted_at IS NULL
    AND (p_unit_id IS NULL OR u.id = p_unit_id)
    AND ab.status = 'active'
    AND ab.end_date >= CURRENT_DATE
  ORDER BY unit_id, start_date;
$$;

REVOKE ALL ON FUNCTION public.get_public_unit_unavailable_dates(text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_unit_unavailable_dates(text, uuid)
  TO anon, authenticated;

-- 7.2 Confirmación atómica pending -> confirmed (FOR UPDATE sobre units)
CREATE OR REPLACE FUNCTION public.confirm_booking(
  p_booking_id uuid
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile_id uuid;
  v_booking public.bookings;
  v_membership_id uuid;
  v_has_primary boolean;
  v_has_overlap boolean;
BEGIN
  v_profile_id := app_private.current_user_profile_id();
  IF v_profile_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id;

  IF v_booking.id IS NULL THEN
    RAISE EXCEPTION 'Booking % not found', p_booking_id USING ERRCODE = 'P0002';
  END IF;

  SELECT m.id
  INTO v_membership_id
  FROM public.organization_memberships AS m
  WHERE m.organization_id = v_booking.organization_id
    AND m.user_id = v_profile_id
    AND m.status = 'active'
    AND m.role IN ('owner', 'admin', 'manager')
  LIMIT 1;

  IF v_membership_id IS NULL THEN
    RAISE EXCEPTION 'Not authorized to confirm booking' USING ERRCODE = '42501';
  END IF;

  -- Serializa toda operación de disponibilidad sobre la unidad
  PERFORM 1
  FROM public.units AS u
  WHERE u.id = v_booking.unit_id
  FOR UPDATE;

  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF v_booking.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending bookings can be confirmed (current status: %)', v_booking.status
      USING ERRCODE = '22023';
  END IF;

  IF v_booking.expires_at IS NOT NULL AND v_booking.expires_at <= now() THEN
    UPDATE public.bookings
    SET status = 'expired',
        expired_at = now()
    WHERE id = v_booking.id;

    RAISE EXCEPTION 'Booking % has expired and cannot be confirmed', v_booking.id
      USING ERRCODE = '22023';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.booking_guests AS bg
    WHERE bg.booking_id = v_booking.id
      AND bg.is_primary = true
  ) INTO v_has_primary;

  IF NOT v_has_primary THEN
    RAISE EXCEPTION 'Booking % must have a primary guest before confirmation', v_booking.id
      USING ERRCODE = '23514';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.bookings AS b
    WHERE b.unit_id = v_booking.unit_id
      AND b.id <> v_booking.id
      AND b.status IN ('confirmed', 'checked_in')
      AND daterange(b.check_in_date, b.check_out_date, '[)')
          && daterange(v_booking.check_in_date, v_booking.check_out_date, '[)')
  ) OR EXISTS (
    SELECT 1
    FROM public.availability_blocks AS ab
    WHERE ab.unit_id = v_booking.unit_id
      AND ab.status = 'active'
      AND daterange(ab.start_date, ab.end_date, '[)')
          && daterange(v_booking.check_in_date, v_booking.check_out_date, '[)')
  ) INTO v_has_overlap;

  IF v_has_overlap THEN
    RAISE EXCEPTION 'Selected dates overlap an existing confirmed booking or active block'
      USING ERRCODE = '23P01';
  END IF;

  UPDATE public.bookings
  SET status = 'confirmed',
      confirmed_at = now(),
      confirmed_by_membership_id = v_membership_id,
      expires_at = NULL
  WHERE id = v_booking.id
  RETURNING * INTO v_booking;

  RETURN v_booking;
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_booking(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_booking(uuid)
  TO authenticated;

-- 7.3 Cambio transaccional de huésped principal
CREATE OR REPLACE FUNCTION public.change_primary_booking_guest(
  p_booking_id uuid,
  p_new_guest_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking public.bookings;
BEGIN
  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF v_booking.id IS NULL THEN
    RAISE EXCEPTION 'Booking % not found', p_booking_id USING ERRCODE = 'P0002';
  END IF;

  IF NOT app_private.has_active_org_role(v_booking.organization_id, ARRAY['owner', 'admin', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.guests AS g
    WHERE g.id = p_new_guest_id
      AND g.organization_id = v_booking.organization_id
  ) THEN
    RAISE EXCEPTION 'Guest does not belong to booking organization' USING ERRCODE = '23503';
  END IF;

  UPDATE public.booking_guests
  SET is_primary = false
  WHERE booking_id = p_booking_id
    AND is_primary = true
    AND guest_id <> p_new_guest_id;

  INSERT INTO public.booking_guests (organization_id, booking_id, guest_id, is_primary)
  VALUES (v_booking.organization_id, p_booking_id, p_new_guest_id, true)
  ON CONFLICT (booking_id, guest_id)
  DO UPDATE SET is_primary = true;
END;
$$;

REVOKE ALL ON FUNCTION public.change_primary_booking_guest(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.change_primary_booking_guest(uuid, uuid)
  TO authenticated;

-- 7.4 Expiración periódica de solicitudes pending (48h) y tokens vencidos
CREATE OR REPLACE FUNCTION app_private.expire_pending_bookings_and_tokens()
RETURNS TABLE (
  expired_bookings bigint,
  expired_tokens bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_bookings_count bigint;
  v_tokens_count bigint;
BEGIN
  UPDATE public.bookings
  SET status = 'expired',
      expired_at = now()
  WHERE source = 'direct'
    AND status = 'pending'
    AND expires_at <= now();
  GET DIAGNOSTICS v_bookings_count = ROW_COUNT;

  UPDATE public.guest_access_tokens
  SET status = 'expired',
      expired_at = now()
  WHERE status = 'active'
    AND expires_at <= now();
  GET DIAGNOSTICS v_tokens_count = ROW_COUNT;

  RETURN QUERY SELECT v_bookings_count, v_tokens_count;
END;
$$;

REVOKE ALL ON FUNCTION app_private.expire_pending_bookings_and_tokens()
  FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 8. Permisos de tabla y Row Level Security (RLS)
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.guests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.bookings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.booking_guests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.availability_blocks FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.guest_access_tokens FROM PUBLIC, anon, authenticated;

-- guests: CRM accesible solo a owner/admin/manager
GRANT SELECT, INSERT, UPDATE ON TABLE public.guests TO authenticated;

-- Escrituras directas revocadas en bookings, booking_guests, availability_blocks y tokens
GRANT SELECT ON TABLE public.bookings TO authenticated;
GRANT SELECT ON TABLE public.booking_guests TO authenticated;
GRANT SELECT ON TABLE public.availability_blocks TO authenticated;
GRANT SELECT (
  id,
  organization_id,
  booking_id,
  token_prefix,
  status,
  expires_at,
  expired_at,
  revoked_at,
  revoked_by_membership_id,
  last_used_at,
  use_count,
  created_at
) ON TABLE public.guest_access_tokens TO authenticated;

ALTER TABLE public.guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.availability_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_access_tokens ENABLE ROW LEVEL SECURITY;

-- Políticas: public.guests
CREATE POLICY guests_select_managers
  ON public.guests
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY guests_insert_managers
  ON public.guests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY guests_update_managers
  ON public.guests
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  )
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.bookings
CREATE POLICY bookings_select_managers
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.booking_guests
CREATE POLICY booking_guests_select_managers
  ON public.booking_guests
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.availability_blocks
CREATE POLICY avail_blocks_select_managers
  ON public.availability_blocks
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.guest_access_tokens
CREATE POLICY guest_tokens_select_managers
  ON public.guest_access_tokens
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- ============================================================================
-- FASE 2.3.2 — BLOQUE F: FAQs, Conserje IA, Integraciones, Auditoría y
-- Suscripciones
-- Tablas: property_faqs, concierge_conversations, concierge_messages,
--         integration_events, audit_logs, plans, subscriptions
-- Referencia: docs/PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_F.md
-- Dependencias: Bloque A (app_private, organizations, user_profiles,
--                         organization_memberships, set_updated_at,
--                         has_active_org_role)
--               Bloque B (properties, is_valid_localized_text,
--                         is_published_property)
--               Bloque C (guests, bookings, booking_guests,
--                         guest_access_tokens con uq_guest_access_tokens_id_org_booking)
--               Bloques D/E (sin FKs directas; audit_logs/integration_events
--                            referencian por entity_type/entity_id)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tabla: public.property_faqs
-- ----------------------------------------------------------------------------
CREATE TABLE public.property_faqs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  question jsonb NOT NULL,
  answer jsonb NOT NULL,
  category text NOT NULL DEFAULT 'general',
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,

  CONSTRAINT pk_property_faqs PRIMARY KEY (id),
  CONSTRAINT fk_property_faqs_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_property_faqs_property_org
    FOREIGN KEY (property_id, organization_id)
    REFERENCES public.properties(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_property_faqs_question_jsonb
    CHECK (app_private.is_valid_localized_text(question, true)),
  CONSTRAINT chk_property_faqs_answer_jsonb
    CHECK (app_private.is_valid_localized_text(answer, true)),
  CONSTRAINT chk_property_faqs_category
    CHECK (category IN (
      'general', 'checkin', 'checkout', 'amenities', 'rules',
      'location', 'transport', 'payment', 'other'
    )),
  CONSTRAINT chk_property_faqs_display_order
    CHECK (display_order >= 0),
  CONSTRAINT chk_property_faqs_deleted_active
    CHECK (deleted_at IS NULL OR is_active = false)
);

-- Índices únicos parciales anti-duplicado por idioma normalizado
CREATE UNIQUE INDEX uq_property_faqs_q_es
  ON public.property_faqs (property_id, lower(trim(question ->> 'es')))
  WHERE is_active = true AND deleted_at IS NULL AND question ? 'es';

CREATE UNIQUE INDEX uq_property_faqs_q_en
  ON public.property_faqs (property_id, lower(trim(question ->> 'en')))
  WHERE is_active = true AND deleted_at IS NULL AND question ? 'en';

CREATE UNIQUE INDEX uq_property_faqs_q_pt
  ON public.property_faqs (property_id, lower(trim(question ->> 'pt')))
  WHERE is_active = true AND deleted_at IS NULL AND question ? 'pt';

CREATE INDEX idx_property_faqs_org_prop_order
  ON public.property_faqs (organization_id, property_id, is_active, display_order);

CREATE INDEX idx_property_faqs_public_active
  ON public.property_faqs (property_id, display_order)
  WHERE is_active = true AND deleted_at IS NULL;

CREATE TRIGGER trg_property_faqs_set_updated_at
  BEFORE UPDATE ON public.property_faqs
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- RPC pública controlada para consultar FAQs activas de una propiedad publicada
CREATE OR REPLACE FUNCTION public.get_public_property_faqs(
  p_property_id uuid
)
RETURNS TABLE (
  id uuid,
  question jsonb,
  answer jsonb,
  category text,
  display_order integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    f.id,
    f.question,
    f.answer,
    f.category,
    f.display_order
  FROM public.property_faqs AS f
  WHERE f.property_id = p_property_id
    AND f.is_active = true
    AND f.deleted_at IS NULL
    AND app_private.is_published_property(p_property_id)
  ORDER BY f.display_order ASC, f.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.get_public_property_faqs(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_property_faqs(uuid)
  TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Tabla: public.concierge_conversations
-- ----------------------------------------------------------------------------
CREATE TABLE public.concierge_conversations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  booking_id uuid NULL,
  guest_id uuid NULL,
  guest_access_token_id uuid NULL,
  conversation_token_hash text NULL,
  status text NOT NULL DEFAULT 'active',
  language text NOT NULL DEFAULT 'es',
  started_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NULL,
  closed_at timestamptz NULL,
  expires_at timestamptz NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_concierge_conversations PRIMARY KEY (id),
  CONSTRAINT fk_concierge_conv_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_concierge_conv_property_org
    FOREIGN KEY (property_id, organization_id)
    REFERENCES public.properties(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_concierge_conv_booking_org
    FOREIGN KEY (booking_id, organization_id)
    REFERENCES public.bookings(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_concierge_conv_guest_org
    FOREIGN KEY (guest_id, organization_id)
    REFERENCES public.guests(id, organization_id)
    ON DELETE RESTRICT,
  -- FK compuesta aprobada usando la clave candidata del Bloque C
  CONSTRAINT fk_concierge_conv_guest_token
    FOREIGN KEY (guest_access_token_id, organization_id, booking_id)
    REFERENCES public.guest_access_tokens(id, organization_id, booking_id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_concierge_conv_id_org UNIQUE (id, organization_id),
  CONSTRAINT chk_concierge_conv_status
    CHECK (status IN ('active', 'closed', 'expired', 'revoked')),
  CONSTRAINT chk_concierge_conv_language
    CHECK (language IN ('es', 'en', 'pt')),
  CONSTRAINT chk_concierge_conv_token_hash
    CHECK (conversation_token_hash IS NULL OR conversation_token_hash ~ '^[a-f0-9]{64}$'),
  CONSTRAINT chk_concierge_conv_token_requires_booking
    CHECK (guest_access_token_id IS NULL OR booking_id IS NOT NULL),
  CONSTRAINT chk_concierge_conv_dates
    CHECK (
      (last_message_at IS NULL OR last_message_at >= started_at)
      AND (closed_at IS NULL OR closed_at >= started_at)
      AND (expires_at IS NULL OR expires_at >= started_at)
    ),
  CONSTRAINT chk_concierge_conv_closed_status
    CHECK (status <> 'closed' OR closed_at IS NOT NULL),
  CONSTRAINT chk_concierge_conv_metadata_obj
    CHECK (jsonb_typeof(metadata) = 'object')
);

CREATE UNIQUE INDEX uq_concierge_conv_token_hash
  ON public.concierge_conversations (conversation_token_hash)
  WHERE conversation_token_hash IS NOT NULL;

CREATE INDEX idx_concierge_conv_org_prop
  ON public.concierge_conversations (organization_id, property_id, started_at DESC);

CREATE INDEX idx_concierge_conv_booking
  ON public.concierge_conversations (booking_id)
  WHERE booking_id IS NOT NULL;

CREATE INDEX idx_concierge_conv_guest
  ON public.concierge_conversations (guest_id)
  WHERE guest_id IS NOT NULL;

CREATE INDEX idx_concierge_conv_status_expires
  ON public.concierge_conversations (status, expires_at)
  WHERE status = 'active';

CREATE TRIGGER trg_concierge_conversations_set_updated_at
  BEFORE UPDATE ON public.concierge_conversations
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- Valida coherencia entre booking_id, property_id y guest_id
CREATE OR REPLACE FUNCTION app_private.validate_concierge_conversation_refs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_booking_property_id uuid;
BEGIN
  IF NEW.booking_id IS NOT NULL THEN
    SELECT b.property_id
    INTO v_booking_property_id
    FROM public.bookings AS b
    WHERE b.id = NEW.booking_id
      AND b.organization_id = NEW.organization_id;

    IF v_booking_property_id IS NULL THEN
      RAISE EXCEPTION 'Booking % not found in organization %', NEW.booking_id, NEW.organization_id
        USING ERRCODE = '23503';
    END IF;

    IF v_booking_property_id <> NEW.property_id THEN
      RAISE EXCEPTION 'Conversation property % does not match booking property %', NEW.property_id, v_booking_property_id
        USING ERRCODE = '22023';
    END IF;

    IF NEW.guest_id IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.booking_guests AS bg
        WHERE bg.booking_id = NEW.booking_id
          AND bg.guest_id = NEW.guest_id
      ) THEN
        RAISE EXCEPTION 'Guest % is not linked to booking %', NEW.guest_id, NEW.booking_id
          USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.validate_concierge_conversation_refs() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_concierge_conv_validate_refs
  BEFORE INSERT OR UPDATE OF organization_id, property_id, booking_id, guest_id ON public.concierge_conversations
  FOR EACH ROW
  EXECUTE FUNCTION app_private.validate_concierge_conversation_refs();

-- Revoca en cascada las conversaciones activas cuando un guest_access_token pasa a revoked/expired
CREATE OR REPLACE FUNCTION app_private.revoke_conversations_on_token_invalidation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status IN ('revoked', 'expired') AND OLD.status = 'active' THEN
    UPDATE public.concierge_conversations AS c
    SET status = 'revoked',
        closed_at = COALESCE(c.closed_at, now())
    WHERE c.guest_access_token_id = NEW.id
      AND c.organization_id = NEW.organization_id
      AND c.status = 'active';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.revoke_conversations_on_token_invalidation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_guest_access_tokens_revoke_conversations
  AFTER UPDATE OF status ON public.guest_access_tokens
  FOR EACH ROW
  EXECUTE FUNCTION app_private.revoke_conversations_on_token_invalidation();

-- ----------------------------------------------------------------------------
-- 3. Tabla: public.concierge_messages (inmutable / append-only)
-- ----------------------------------------------------------------------------
CREATE TABLE public.concierge_messages (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  role text NOT NULL,
  content text NOT NULL,
  content_type text NOT NULL DEFAULT 'text',
  language text NULL,
  model text NULL,
  prompt_tokens integer NULL,
  completion_tokens integer NULL,
  total_tokens integer NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_concierge_messages PRIMARY KEY (id),
  CONSTRAINT fk_concierge_msg_conv_org
    FOREIGN KEY (conversation_id, organization_id)
    REFERENCES public.concierge_conversations(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_concierge_msg_role
    CHECK (role IN ('user', 'assistant', 'system', 'tool')),
  CONSTRAINT chk_concierge_msg_content_type
    CHECK (content_type IN ('text', 'tool_call', 'tool_result', 'handoff')),
  CONSTRAINT chk_concierge_msg_language
    CHECK (language IS NULL OR language IN ('es', 'en', 'pt')),
  CONSTRAINT chk_concierge_msg_content_non_empty
    CHECK (char_length(trim(content)) > 0),
  CONSTRAINT chk_concierge_msg_tokens_non_negative
    CHECK (
      (prompt_tokens IS NULL OR prompt_tokens >= 0)
      AND (completion_tokens IS NULL OR completion_tokens >= 0)
      AND (total_tokens IS NULL OR total_tokens >= 0)
    ),
  CONSTRAINT chk_concierge_msg_total_tokens
    CHECK (
      prompt_tokens IS NULL
      OR completion_tokens IS NULL
      OR total_tokens IS NULL
      OR total_tokens = (prompt_tokens + completion_tokens)
    ),
  CONSTRAINT chk_concierge_msg_metadata_obj
    CHECK (jsonb_typeof(metadata) = 'object')
);

CREATE INDEX idx_concierge_msg_conv_created
  ON public.concierge_messages (conversation_id, created_at ASC, id ASC);

CREATE INDEX idx_concierge_msg_org_created
  ON public.concierge_messages (organization_id, created_at DESC);

-- Bloquea inserción en conversaciones cerradas/expiradas/revocadas y actualiza last_message_at
CREATE OR REPLACE FUNCTION app_private.guard_concierge_message_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_conv_status text;
BEGIN
  SELECT c.status
  INTO v_conv_status
  FROM public.concierge_conversations AS c
  WHERE c.id = NEW.conversation_id
    AND c.organization_id = NEW.organization_id
  FOR UPDATE;

  IF v_conv_status IS NULL THEN
    RAISE EXCEPTION 'Conversation % not found in organization %', NEW.conversation_id, NEW.organization_id
      USING ERRCODE = '23503';
  END IF;

  IF v_conv_status <> 'active' THEN
    RAISE EXCEPTION 'Cannot append message to conversation % with status %', NEW.conversation_id, v_conv_status
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.concierge_conversations AS c
  SET last_message_at = GREATEST(COALESCE(c.last_message_at, NEW.created_at), NEW.created_at)
  WHERE c.id = NEW.conversation_id;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.guard_concierge_message_insert() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_concierge_messages_guard_insert
  BEFORE INSERT ON public.concierge_messages
  FOR EACH ROW
  EXECUTE FUNCTION app_private.guard_concierge_message_insert();

-- Impide mutación o borrado de mensajes del conserje
CREATE OR REPLACE FUNCTION app_private.prevent_concierge_message_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'public.concierge_messages is append-only and immutable'
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION app_private.prevent_concierge_message_mutation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_concierge_messages_immutable
  BEFORE UPDATE OR DELETE ON public.concierge_messages
  FOR EACH ROW
  EXECUTE FUNCTION app_private.prevent_concierge_message_mutation();

-- ----------------------------------------------------------------------------
-- 4. Tabla: public.integration_events (outbox transaccional / n8n)
-- ----------------------------------------------------------------------------
CREATE TABLE public.integration_events (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NULL,
  event_type text NOT NULL,
  source text NOT NULL,
  destination text NULL,
  entity_type text NULL,
  entity_id uuid NULL,
  idempotency_key text NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  next_retry_at timestamptz NULL,
  locked_until timestamptz NULL,
  processed_at timestamptz NULL,
  last_error text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_integration_events PRIMARY KEY (id),
  CONSTRAINT fk_integration_events_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_int_events_status
    CHECK (status IN ('pending', 'processing', 'success', 'failed', 'retrying', 'cancelled')),
  CONSTRAINT chk_int_events_source
    CHECK (source IN ('nextjs', 'n8n', 'supabase', 'external')),
  CONSTRAINT chk_int_events_attempts
    CHECK (attempts >= 0 AND max_attempts >= 1 AND attempts <= max_attempts),
  CONSTRAINT chk_int_events_payload_obj
    CHECK (jsonb_typeof(payload) = 'object'),
  CONSTRAINT chk_int_events_type_non_blank
    CHECK (char_length(trim(event_type)) > 0)
);

-- Idempotencia por origen y clave
CREATE UNIQUE INDEX uq_integration_events_idempotency
  ON public.integration_events (source, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX idx_int_events_pending_retry
  ON public.integration_events (status, next_retry_at)
  WHERE status IN ('pending', 'retrying');

CREATE INDEX idx_int_events_processing_lease
  ON public.integration_events (locked_until)
  WHERE status = 'processing';

CREATE INDEX idx_int_events_org_created
  ON public.integration_events (organization_id, created_at DESC)
  WHERE organization_id IS NOT NULL;

CREATE INDEX idx_int_events_type_created
  ON public.integration_events (event_type, created_at DESC);

CREATE TRIGGER trg_integration_events_set_updated_at
  BEFORE UPDATE ON public.integration_events
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Tabla: public.audit_logs (inmutable / append-only)
-- ----------------------------------------------------------------------------
CREATE TABLE public.audit_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NULL,
  actor_type text NOT NULL,
  actor_user_id uuid NULL,
  actor_membership_id uuid NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid NULL,
  description text NULL,
  old_values jsonb NULL,
  new_values jsonb NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address inet NULL,
  user_agent text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_audit_logs PRIMARY KEY (id),
  CONSTRAINT fk_audit_logs_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_audit_logs_actor_user
    FOREIGN KEY (actor_user_id)
    REFERENCES public.user_profiles(id)
    ON DELETE SET NULL,
  CONSTRAINT fk_audit_logs_actor_membership_org
    FOREIGN KEY (actor_membership_id, organization_id)
    REFERENCES public.organization_memberships(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_audit_actor_type
    CHECK (actor_type IN ('user', 'system', 'integration')),
  CONSTRAINT chk_audit_actor_coherence
    CHECK (
      (actor_type = 'user' AND actor_user_id IS NOT NULL)
      OR (actor_type IN ('system', 'integration') AND actor_user_id IS NULL AND actor_membership_id IS NULL)
    ),
  CONSTRAINT chk_audit_membership_requires_org
    CHECK (actor_membership_id IS NULL OR organization_id IS NOT NULL),
  CONSTRAINT chk_audit_action_non_blank
    CHECK (char_length(trim(action)) > 0 AND char_length(trim(entity_type)) > 0),
  CONSTRAINT chk_audit_jsonb_objects
    CHECK (
      (old_values IS NULL OR jsonb_typeof(old_values) = 'object')
      AND (new_values IS NULL OR jsonb_typeof(new_values) = 'object')
      AND jsonb_typeof(metadata) = 'object'
    )
);

CREATE INDEX idx_audit_org_created
  ON public.audit_logs (organization_id, created_at DESC)
  WHERE organization_id IS NOT NULL;

CREATE INDEX idx_audit_entity_created
  ON public.audit_logs (entity_type, entity_id, created_at DESC);

CREATE INDEX idx_audit_actor_created
  ON public.audit_logs (actor_user_id, created_at DESC)
  WHERE actor_user_id IS NOT NULL;

-- Valida correspondencia actor_user_id <-> actor_membership_id <-> organization_id
CREATE OR REPLACE FUNCTION app_private.validate_audit_log_actor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_membership_user_id uuid;
BEGIN
  IF NEW.actor_type = 'user' AND NEW.actor_membership_id IS NOT NULL THEN
    SELECT m.user_id
    INTO v_membership_user_id
    FROM public.organization_memberships AS m
    WHERE m.id = NEW.actor_membership_id
      AND m.organization_id = NEW.organization_id;

    IF v_membership_user_id IS NULL OR v_membership_user_id <> NEW.actor_user_id THEN
      RAISE EXCEPTION 'Audit log actor_membership_id % does not belong to actor_user_id % in organization %',
        NEW.actor_membership_id, NEW.actor_user_id, NEW.organization_id
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.validate_audit_log_actor() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_audit_logs_validate_actor
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION app_private.validate_audit_log_actor();

-- Impide mutación o borrado de registros de auditoría
CREATE OR REPLACE FUNCTION app_private.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'public.audit_logs is append-only and immutable'
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION app_private.prevent_audit_log_mutation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION app_private.prevent_audit_log_mutation();

-- ----------------------------------------------------------------------------
-- 6. Tabla: public.plans (catálogo global SaaS)
-- ----------------------------------------------------------------------------
CREATE TABLE public.plans (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  code text NOT NULL,
  name jsonb NOT NULL,
  description jsonb NULL,
  price_monthly numeric(12,2) NOT NULL DEFAULT 0.00,
  price_yearly numeric(12,2) NULL,
  currency text NOT NULL DEFAULT 'USD',
  max_properties integer NULL,
  max_units integer NULL,
  max_users integer NULL,
  max_bookings_per_month integer NULL,
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  is_public boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_plans PRIMARY KEY (id),
  CONSTRAINT uq_plans_code UNIQUE (code),
  CONSTRAINT chk_plans_code_format
    CHECK (code ~ '^[a-z0-9]+(?:_[a-z0-9]+)*$'),
  CONSTRAINT chk_plans_prices
    CHECK (price_monthly >= 0 AND (price_yearly IS NULL OR price_yearly >= 0)),
  CONSTRAINT chk_plans_currency
    CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT chk_plans_limits
    CHECK (
      (max_properties IS NULL OR max_properties >= 1)
      AND (max_units IS NULL OR max_units >= 1)
      AND (max_users IS NULL OR max_users >= 1)
      AND (max_bookings_per_month IS NULL OR max_bookings_per_month >= 1)
    ),
  CONSTRAINT chk_plans_jsonb
    CHECK (
      app_private.is_valid_localized_text(name, true)
      AND (description IS NULL OR app_private.is_valid_localized_text(description, true))
      AND jsonb_typeof(features) = 'object'
    ),
  CONSTRAINT chk_plans_display_order
    CHECK (display_order >= 0)
);

CREATE INDEX idx_plans_active_public
  ON public.plans (is_active, is_public, display_order);

CREATE TRIGGER trg_plans_set_updated_at
  BEFORE UPDATE ON public.plans
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- RPC pública controlada para mostrar planes en la landing comercial /
CREATE OR REPLACE FUNCTION public.get_public_plans()
RETURNS TABLE (
  id uuid,
  code text,
  name jsonb,
  description jsonb,
  price_monthly numeric(12,2),
  price_yearly numeric(12,2),
  currency text,
  max_properties integer,
  max_units integer,
  max_users integer,
  max_bookings_per_month integer,
  features jsonb,
  display_order integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p.id,
    p.code,
    p.name,
    p.description,
    p.price_monthly,
    p.price_yearly,
    p.currency,
    p.max_properties,
    p.max_units,
    p.max_users,
    p.max_bookings_per_month,
    p.features,
    p.display_order
  FROM public.plans AS p
  WHERE p.is_active = true
    AND p.is_public = true
  ORDER BY p.display_order ASC, p.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.get_public_plans()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_plans()
  TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. Tabla: public.subscriptions (con snapshot comercial inmutable)
-- ----------------------------------------------------------------------------
CREATE TABLE public.subscriptions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'trialing',
  billing_period text NOT NULL DEFAULT 'monthly',
  currency text NOT NULL DEFAULT 'USD',
  amount numeric(12,2) NOT NULL DEFAULT 0.00,
  plan_snapshot jsonb NOT NULL,
  trial_starts_at timestamptz NULL,
  trial_ends_at timestamptz NULL,
  current_period_starts_at timestamptz NULL,
  current_period_ends_at timestamptz NULL,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  cancelled_at timestamptz NULL,
  ended_at timestamptz NULL,
  external_provider text NULL,
  external_customer_id text NULL,
  external_subscription_id text NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_subscriptions PRIMARY KEY (id),
  CONSTRAINT fk_subscriptions_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_subscriptions_plan
    FOREIGN KEY (plan_id)
    REFERENCES public.plans(id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_subscriptions_status
    CHECK (status IN ('trialing', 'active', 'past_due', 'cancelled', 'expired', 'suspended')),
  CONSTRAINT chk_subscriptions_period
    CHECK (billing_period IN ('monthly', 'yearly', 'custom')),
  CONSTRAINT chk_subscriptions_currency
    CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT chk_subscriptions_amount
    CHECK (amount >= 0),
  CONSTRAINT chk_subscriptions_trial_dates
    CHECK (trial_starts_at IS NULL OR trial_ends_at IS NULL OR trial_ends_at >= trial_starts_at),
  CONSTRAINT chk_subscriptions_period_dates
    CHECK (current_period_starts_at IS NULL OR current_period_ends_at IS NULL OR current_period_ends_at >= current_period_starts_at),
  CONSTRAINT chk_subscriptions_cancelled_coherence
    CHECK (
      (status = 'cancelled' AND cancelled_at IS NOT NULL)
      OR (status <> 'cancelled' AND (cancel_at_period_end = true OR cancelled_at IS NULL))
    ),
  CONSTRAINT chk_subscriptions_plan_snapshot_obj
    CHECK (jsonb_typeof(plan_snapshot) = 'object'),
  CONSTRAINT chk_subscriptions_metadata_obj
    CHECK (jsonb_typeof(metadata) = 'object')
);

-- Una sola suscripción vigente por organización en el MVP
CREATE UNIQUE INDEX uq_subscriptions_one_current
  ON public.subscriptions (organization_id)
  WHERE status IN ('trialing', 'active', 'past_due', 'suspended');

CREATE UNIQUE INDEX uq_subscriptions_external
  ON public.subscriptions (external_provider, external_subscription_id)
  WHERE external_provider IS NOT NULL AND external_subscription_id IS NOT NULL;

CREATE INDEX idx_subscriptions_org_status
  ON public.subscriptions (organization_id, status);

CREATE INDEX idx_subscriptions_period_ends
  ON public.subscriptions (current_period_ends_at)
  WHERE status IN ('trialing', 'active', 'past_due');

CREATE INDEX idx_subscriptions_external_ref
  ON public.subscriptions (external_provider, external_subscription_id)
  WHERE external_subscription_id IS NOT NULL;

CREATE TRIGGER trg_subscriptions_set_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- Impide sobrescribir el snapshot histórico comercial después de crear la suscripción
CREATE OR REPLACE FUNCTION app_private.prevent_subscription_snapshot_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.plan_snapshot IS DISTINCT FROM OLD.plan_snapshot THEN
    RAISE EXCEPTION 'subscriptions.plan_snapshot is immutable after creation'
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.prevent_subscription_snapshot_mutation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_subscriptions_immutable_snapshot
  BEFORE UPDATE OF plan_snapshot ON public.subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION app_private.prevent_subscription_snapshot_mutation();

-- ----------------------------------------------------------------------------
-- 8. Permisos de tabla y Row Level Security (RLS)
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.property_faqs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.concierge_conversations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.concierge_messages FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.integration_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.plans FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.subscriptions FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE public.property_faqs TO authenticated;
GRANT SELECT ON TABLE public.concierge_conversations TO authenticated;
GRANT SELECT ON TABLE public.concierge_messages TO authenticated;
-- integration_events: solo owner/admin mediante lectura controlada; sin escrituras directas
GRANT SELECT ON TABLE public.audit_logs TO authenticated;
GRANT SELECT ON TABLE public.plans TO authenticated;
GRANT SELECT ON TABLE public.subscriptions TO authenticated;

ALTER TABLE public.property_faqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concierge_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concierge_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- Políticas: public.property_faqs
CREATE POLICY property_faqs_select_managers
  ON public.property_faqs
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY property_faqs_insert_managers
  ON public.property_faqs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY property_faqs_update_managers
  ON public.property_faqs
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  )
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.concierge_conversations (anon denegado; escrituras solo server-side)
CREATE POLICY concierge_conversations_select_managers
  ON public.concierge_conversations
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.concierge_messages (anon denegado; inmutable; escrituras solo server-side)
CREATE POLICY concierge_messages_select_managers
  ON public.concierge_messages
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.integration_events (sin acceso directo para anon/authenticated;
-- consumo exclusivo por backend / service_role)

-- Políticas: public.audit_logs (solo lectura para owner/admin/manager en su organización)
CREATE POLICY audit_logs_select_managers
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (
    organization_id IS NOT NULL
    AND app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.plans (solo planes activos y públicos para authenticated;
-- anon usa get_public_plans())
CREATE POLICY plans_select_public_active
  ON public.plans
  FOR SELECT
  TO authenticated
  USING (
    is_active = true
    AND is_public = true
  );

-- Políticas: public.subscriptions (solo lectura financiera para owner/admin)
CREATE POLICY subscriptions_select_owners_admins
  ON public.subscriptions
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin'])
  );

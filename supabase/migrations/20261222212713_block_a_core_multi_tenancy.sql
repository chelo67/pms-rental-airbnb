-- ============================================================================
-- FASE 2.3.2 — BLOQUE A: Núcleo SaaS, Usuarios y Multi-Tenancy
-- Tablas: user_profiles, organizations, organization_memberships
-- Referencia: docs/PHASE_2_3_2_DATABASE_SCHEMA.md (Bloque A aprobado)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Esquema privado para funciones auxiliares SECURITY DEFINER
--    (Excluido de la Data API de Supabase)
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS app_private;

REVOKE ALL ON SCHEMA app_private FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Funciones de utilidad para triggers
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION app_private.validate_iana_timezone()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_timezone_names
    WHERE name = NEW.timezone
  ) THEN
    RAISE EXCEPTION 'Invalid IANA timezone: %', NEW.timezone
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Tabla: public.user_profiles
--    Creada antes de organizations para resolver created_by -> user_profiles(id)
-- ----------------------------------------------------------------------------
CREATE TABLE public.user_profiles (
  id uuid NOT NULL,
  auth_user_id uuid NULL,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  avatar_url text NULL,
  phone text NULL,
  preferred_language text NOT NULL DEFAULT 'es',
  status text NOT NULL DEFAULT 'active',
  deactivated_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_user_profiles PRIMARY KEY (id),
  CONSTRAINT fk_user_profiles_auth_user
    FOREIGN KEY (auth_user_id)
    REFERENCES auth.users(id)
    ON DELETE SET NULL,
  CONSTRAINT uq_user_profiles_auth_user_id UNIQUE (auth_user_id),
  CONSTRAINT chk_user_profiles_language
    CHECK (preferred_language IN ('es', 'en', 'pt')),
  CONSTRAINT chk_user_profiles_email_normalized
    CHECK (email = lower(trim(email))),
  CONSTRAINT chk_user_profiles_status
    CHECK (status IN ('active', 'deactivated', 'anonymized')),
  CONSTRAINT chk_user_profiles_status_deactivated_coherence
    CHECK (
      (status = 'active' AND deactivated_at IS NULL)
      OR (status IN ('deactivated', 'anonymized') AND deactivated_at IS NOT NULL)
    )
);

CREATE UNIQUE INDEX idx_user_profiles_email_lower
  ON public.user_profiles (lower(email))
  WHERE status <> 'anonymized';

CREATE TRIGGER trg_user_profiles_set_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- Sincronización automática al crear una cuenta en auth.users
CREATE OR REPLACE FUNCTION app_private.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
  v_full_name text;
BEGIN
  v_email := lower(trim(COALESCE(NEW.email, NEW.id::text || '@pending.local')));
  v_full_name := trim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''));

  INSERT INTO public.user_profiles (
    id,
    auth_user_id,
    email,
    full_name
  )
  VALUES (
    NEW.id,
    NEW.id,
    v_email,
    v_full_name
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_auth_users_create_profile ON auth.users;
CREATE TRIGGER trg_auth_users_create_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION app_private.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- 4. Tabla: public.organizations
-- ----------------------------------------------------------------------------
CREATE TABLE public.organizations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL,
  default_currency text NOT NULL DEFAULT 'USD',
  timezone text NOT NULL DEFAULT 'America/Argentina/Buenos_Aires',
  contact_email text NULL,
  contact_phone text NULL,
  status text NOT NULL DEFAULT 'active',
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,

  CONSTRAINT pk_organizations PRIMARY KEY (id),
  CONSTRAINT fk_organizations_created_by
    FOREIGN KEY (created_by)
    REFERENCES public.user_profiles(id)
    ON DELETE SET NULL,
  CONSTRAINT uq_organizations_slug UNIQUE (slug),
  CONSTRAINT chk_organizations_name_not_blank
    CHECK (char_length(trim(name)) > 0),
  CONSTRAINT chk_organizations_slug_format
    CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  CONSTRAINT chk_organizations_currency_iso
    CHECK (default_currency ~ '^[A-Z]{3}$'),
  CONSTRAINT chk_organizations_status
    CHECK (status IN ('active', 'suspended', 'archived')),
  CONSTRAINT chk_organizations_status_deleted_coherence
    CHECK (
      (status = 'archived' AND deleted_at IS NOT NULL)
      OR (status IN ('active', 'suspended') AND deleted_at IS NULL)
    )
);

CREATE INDEX idx_organizations_active
  ON public.organizations (id)
  WHERE deleted_at IS NULL AND status = 'active';

CREATE INDEX idx_organizations_created_by
  ON public.organizations (created_by)
  WHERE created_by IS NOT NULL;

CREATE TRIGGER trg_organizations_validate_timezone
  BEFORE INSERT OR UPDATE OF timezone ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION app_private.validate_iana_timezone();

CREATE TRIGGER trg_organizations_set_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Tabla: public.organization_memberships
-- ----------------------------------------------------------------------------
CREATE TABLE public.organization_memberships (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  user_id uuid NULL,
  role text NOT NULL,
  status text NOT NULL DEFAULT 'invited',
  invited_email text NULL,
  invited_by_membership_id uuid NULL,
  invitation_token_hash text NULL,
  invited_at timestamptz NULL,
  invitation_expires_at timestamptz NULL,
  joined_at timestamptz NULL,
  cancelled_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_organization_memberships PRIMARY KEY (id),
  CONSTRAINT fk_org_memberships_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_org_memberships_user
    FOREIGN KEY (user_id)
    REFERENCES public.user_profiles(id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_org_memberships_org_user UNIQUE (organization_id, user_id),
  CONSTRAINT uq_org_memberships_id_org UNIQUE (id, organization_id),
  CONSTRAINT fk_org_memberships_invited_by
    FOREIGN KEY (invited_by_membership_id, organization_id)
    REFERENCES public.organization_memberships(id, organization_id)
    ON DELETE SET NULL (invited_by_membership_id),
  CONSTRAINT chk_org_memberships_role
    CHECK (role IN ('owner', 'admin', 'manager', 'housekeeping', 'maintenance')),
  CONSTRAINT chk_org_memberships_status
    CHECK (status IN ('invited', 'active', 'suspended', 'cancelled', 'expired')),
  CONSTRAINT chk_org_memberships_user_presence
    CHECK (
      (status = 'invited' AND user_id IS NULL AND joined_at IS NULL AND cancelled_at IS NULL)
      OR (status IN ('active', 'suspended') AND user_id IS NOT NULL AND joined_at IS NOT NULL AND cancelled_at IS NULL)
      OR (status = 'cancelled' AND user_id IS NULL AND joined_at IS NULL AND cancelled_at IS NOT NULL)
      OR (status = 'expired' AND user_id IS NULL AND joined_at IS NULL AND cancelled_at IS NULL)
    ),
  CONSTRAINT chk_org_memberships_invite_fields
    CHECK (
      (
        status = 'invited'
        AND invited_email IS NOT NULL
        AND invitation_token_hash IS NOT NULL
        AND invitation_expires_at IS NOT NULL
      )
      OR (status <> 'invited' AND invitation_token_hash IS NULL)
    ),
  CONSTRAINT chk_org_memberships_invited_email_lower
    CHECK (invited_email IS NULL OR invited_email = lower(trim(invited_email)))
);

CREATE INDEX idx_org_memberships_user_active
  ON public.organization_memberships (user_id, organization_id, role)
  WHERE status = 'active';

CREATE INDEX idx_org_memberships_org_role
  ON public.organization_memberships (organization_id, role)
  WHERE status = 'active';

CREATE UNIQUE INDEX idx_org_memberships_active_invite_email
  ON public.organization_memberships (organization_id, lower(invited_email))
  WHERE status = 'invited';

CREATE INDEX idx_org_memberships_invite_token_hash
  ON public.organization_memberships (invitation_token_hash)
  WHERE status = 'invited';

CREATE TRIGGER trg_org_memberships_set_updated_at
  BEFORE UPDATE ON public.organization_memberships
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Protección transaccional del último owner activo (con SELECT ... FOR UPDATE)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.protect_last_active_owner()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_org_status text;
  v_remaining_owners bigint;
BEGIN
  IF OLD.role = 'owner' AND OLD.status = 'active' THEN
    IF TG_OP = 'DELETE' OR NEW.role <> 'owner' OR NEW.status <> 'active' THEN
      -- Bloquea primero la fila de la organización para serializar transacciones concurrentes
      SELECT o.status
      INTO v_org_status
      FROM public.organizations AS o
      WHERE o.id = OLD.organization_id
      FOR UPDATE;

      IF v_org_status IS NULL THEN
        RAISE EXCEPTION 'Organization % not found', OLD.organization_id;
      END IF;

      -- Permite el cierre controlado cuando la organización está archivada
      IF v_org_status = 'archived' THEN
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NEW;
      END IF;

      SELECT count(*)
      INTO v_remaining_owners
      FROM public.organization_memberships AS m
      WHERE m.organization_id = OLD.organization_id
        AND m.role = 'owner'
        AND m.status = 'active'
        AND m.id <> OLD.id;

      IF v_remaining_owners = 0 THEN
        RAISE EXCEPTION 'Cannot remove, suspend, or demote the last active owner of organization %', OLD.organization_id
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.protect_last_active_owner() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_org_memberships_protect_last_owner
  BEFORE UPDATE OR DELETE ON public.organization_memberships
  FOR EACH ROW
  EXECUTE FUNCTION app_private.protect_last_active_owner();

-- ----------------------------------------------------------------------------
-- 7. Funciones auxiliares SECURITY DEFINER para evaluación RLS sin recursión
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.current_user_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id
  FROM public.user_profiles AS p
  WHERE p.auth_user_id = (SELECT auth.uid())
    AND p.status = 'active'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app_private.is_active_org_member(p_organization_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile_id uuid;
BEGIN
  v_profile_id := app_private.current_user_profile_id();
  IF v_profile_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.organization_memberships AS m
    JOIN public.organizations AS o
      ON o.id = m.organization_id
    WHERE m.organization_id = p_organization_id
      AND m.user_id = v_profile_id
      AND m.status = 'active'
      AND o.deleted_at IS NULL
  );
END;
$$;

CREATE OR REPLACE FUNCTION app_private.has_active_org_role(
  p_organization_id uuid,
  p_allowed_roles text[]
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile_id uuid;
BEGIN
  v_profile_id := app_private.current_user_profile_id();
  IF v_profile_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.organization_memberships AS m
    JOIN public.organizations AS o
      ON o.id = m.organization_id
    WHERE m.organization_id = p_organization_id
      AND m.user_id = v_profile_id
      AND m.status = 'active'
      AND m.role = ANY (p_allowed_roles)
      AND o.deleted_at IS NULL
  );
END;
$$;

CREATE OR REPLACE FUNCTION app_private.shares_active_org_with_role(
  p_target_profile_id uuid,
  p_allowed_roles text[]
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile_id uuid;
BEGIN
  v_profile_id := app_private.current_user_profile_id();
  IF v_profile_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.organization_memberships AS caller_m
    JOIN public.organization_memberships AS target_m
      ON target_m.organization_id = caller_m.organization_id
    JOIN public.organizations AS o
      ON o.id = caller_m.organization_id
    WHERE caller_m.user_id = v_profile_id
      AND caller_m.status = 'active'
      AND caller_m.role = ANY (p_allowed_roles)
      AND target_m.user_id = p_target_profile_id
      AND target_m.status IN ('active', 'suspended')
      AND o.deleted_at IS NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION app_private.current_user_profile_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.is_active_org_member(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.has_active_org_role(uuid, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.shares_active_org_with_role(uuid, text[]) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION app_private.current_user_profile_id() TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_active_org_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.has_active_org_role(uuid, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.shares_active_org_with_role(uuid, text[]) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. RPCs controladas de creación de organización y directorio acotado
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_organization_with_owner(
  p_name text,
  p_slug text,
  p_default_currency text DEFAULT 'USD',
  p_timezone text DEFAULT 'America/Argentina/Buenos_Aires',
  p_contact_email text DEFAULT NULL,
  p_contact_phone text DEFAULT NULL
)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile_id uuid;
  v_org public.organizations;
BEGIN
  v_profile_id := app_private.current_user_profile_id();
  IF v_profile_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated active user profile required'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.organizations (
    name,
    slug,
    default_currency,
    timezone,
    contact_email,
    contact_phone,
    status,
    created_by,
    deleted_at
  )
  VALUES (
    trim(p_name),
    lower(trim(p_slug)),
    p_default_currency,
    p_timezone,
    p_contact_email,
    p_contact_phone,
    'active',
    v_profile_id,
    NULL
  )
  RETURNING * INTO v_org;

  INSERT INTO public.organization_memberships (
    organization_id,
    user_id,
    role,
    status,
    invited_by_membership_id,
    joined_at
  )
  VALUES (
    v_org.id,
    v_profile_id,
    'owner',
    'active',
    NULL,
    now()
  );

  RETURN v_org;
END;
$$;

REVOKE ALL ON FUNCTION public.create_organization_with_owner(text, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_organization_with_owner(text, text, text, text, text, text)
  TO authenticated;

-- Directorio acotado para personal operativo (sin email ni phone)
CREATE OR REPLACE FUNCTION public.get_organization_member_directory(
  p_organization_id uuid
)
RETURNS TABLE (
  membership_id uuid,
  user_id uuid,
  full_name text,
  avatar_url text,
  role text,
  status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT app_private.is_active_org_member(p_organization_id) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    m.id AS membership_id,
    p.id AS user_id,
    p.full_name,
    p.avatar_url,
    m.role,
    m.status
  FROM public.organization_memberships AS m
  JOIN public.user_profiles AS p
    ON p.id = m.user_id
  WHERE m.organization_id = p_organization_id
    AND m.status = 'active'
    AND p.status = 'active'
  ORDER BY p.full_name ASC, m.created_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_organization_member_directory(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_organization_member_directory(uuid)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. Permisos de tabla y Row Level Security (RLS)
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.organizations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.user_profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.organization_memberships FROM PUBLIC, anon, authenticated;

GRANT SELECT, UPDATE ON TABLE public.organizations TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.user_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.organization_memberships TO authenticated;

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;

-- Políticas: public.organizations
CREATE POLICY organizations_select_member
  ON public.organizations
  FOR SELECT
  TO authenticated
  USING (
    app_private.is_active_org_member(id)
  );

CREATE POLICY organizations_update_owner_admin
  ON public.organizations
  FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND app_private.has_active_org_role(id, ARRAY['owner', 'admin'])
  )
  WITH CHECK (
    app_private.has_active_org_role(id, ARRAY['owner', 'admin'])
  );

-- Políticas: public.user_profiles
CREATE POLICY user_profiles_select_self_or_manager
  ON public.user_profiles
  FOR SELECT
  TO authenticated
  USING (
    auth_user_id = (SELECT auth.uid())
    OR app_private.shares_active_org_with_role(id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY user_profiles_update_self
  ON public.user_profiles
  FOR UPDATE
  TO authenticated
  USING (
    auth_user_id = (SELECT auth.uid())
    AND status = 'active'
  )
  WITH CHECK (
    auth_user_id = (SELECT auth.uid())
    AND status = 'active'
    AND deactivated_at IS NULL
  );

-- Políticas: public.organization_memberships
CREATE POLICY org_memberships_select_self_or_managers
  ON public.organization_memberships
  FOR SELECT
  TO authenticated
  USING (
    user_id = app_private.current_user_profile_id()
    OR app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY org_memberships_insert_owner_admin
  ON public.organization_memberships
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin'])
    AND (
      role <> 'owner'
      OR app_private.has_active_org_role(organization_id, ARRAY['owner'])
    )
  );

CREATE POLICY org_memberships_update_owner_admin
  ON public.organization_memberships
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin'])
    AND (
      role <> 'owner'
      OR app_private.has_active_org_role(organization_id, ARRAY['owner'])
    )
  )
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin'])
    AND (
      role <> 'owner'
      OR app_private.has_active_org_role(organization_id, ARRAY['owner'])
    )
  );

CREATE POLICY org_memberships_delete_owner_admin
  ON public.organization_memberships
  FOR DELETE
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin'])
    AND (
      role <> 'owner'
      OR app_private.has_active_org_role(organization_id, ARRAY['owner'])
    )
  );

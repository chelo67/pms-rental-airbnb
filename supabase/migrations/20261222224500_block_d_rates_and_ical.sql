-- ============================================================================
-- FASE 2.3.2 — BLOQUE D: Tarifas, Conexiones de Calendario y Sincronización iCal
-- Tablas: unit_rate_rules, calendar_connections, calendar_sync_logs
-- Referencia: docs/PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_D_PRD.md
-- Dependencias: Bloque A (app_private, organizations, set_updated_at,
--               has_active_org_role)
--               Bloque B (properties, units)
--               Bloque C (availability_blocks, bookings)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Función IMMUTABLE para validar days_of_week (0=domingo .. 6=sábado, sin duplicados)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.is_valid_days_of_week(
  p_days smallint[]
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_len integer;
  v_distinct_len integer;
  v_day smallint;
BEGIN
  IF p_days IS NULL THEN
    RETURN true;
  END IF;

  v_len := pg_catalog.cardinality(p_days);
  IF v_len IS NULL OR v_len < 1 OR v_len > 7 THEN
    RETURN false;
  END IF;

  FOREACH v_day IN ARRAY p_days
  LOOP
    IF v_day IS NULL OR v_day < 0 OR v_day > 6 THEN
      RETURN false;
    END IF;
  END LOOP;

  SELECT pg_catalog.count(DISTINCT d)
  INTO v_distinct_len
  FROM pg_catalog.unnest(p_days) AS d;

  RETURN v_distinct_len = v_len;
END;
$$;

REVOKE ALL ON FUNCTION app_private.is_valid_days_of_week(smallint[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_valid_days_of_week(smallint[]) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Tabla: public.unit_rate_rules
-- ----------------------------------------------------------------------------
CREATE TABLE public.unit_rate_rules (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  name text NOT NULL,
  description text NULL,
  rate_type text NOT NULL DEFAULT 'seasonal',
  start_date date NOT NULL,
  end_date date NOT NULL,
  days_of_week smallint[] NULL,
  nightly_rate numeric(10,2) NOT NULL,
  currency text NOT NULL,
  minimum_nights smallint NOT NULL DEFAULT 1,
  maximum_nights smallint NULL,
  priority integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_unit_rate_rules PRIMARY KEY (id),
  CONSTRAINT fk_unit_rate_rules_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_unit_rate_rules_property_org
    FOREIGN KEY (property_id, organization_id)
    REFERENCES public.properties(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_unit_rate_rules_unit_org
    FOREIGN KEY (unit_id, organization_id)
    REFERENCES public.units(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_unit_rate_rules_unit_property
    FOREIGN KEY (unit_id, property_id)
    REFERENCES public.units(id, property_id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_unit_rate_rules_id_org UNIQUE (id, organization_id),
  CONSTRAINT chk_unit_rate_rules_name_non_blank
    CHECK (char_length(trim(name)) > 0),
  CONSTRAINT chk_unit_rate_rules_type
    CHECK (rate_type IN ('seasonal', 'special', 'weekly', 'custom')),
  CONSTRAINT chk_unit_rate_rules_dates
    CHECK (end_date > start_date),
  CONSTRAINT chk_unit_rate_rules_rate
    CHECK (nightly_rate >= 0),
  CONSTRAINT chk_unit_rate_rules_currency
    CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT chk_unit_rate_rules_nights
    CHECK (minimum_nights >= 1 AND (maximum_nights IS NULL OR maximum_nights >= minimum_nights)),
  CONSTRAINT chk_unit_rate_rules_days_of_week
    CHECK (days_of_week IS NULL OR app_private.is_valid_days_of_week(days_of_week))
);

CREATE INDEX idx_unit_rate_rules_lookup
  ON public.unit_rate_rules (organization_id, unit_id, is_active);

CREATE INDEX idx_unit_rate_rules_dates
  ON public.unit_rate_rules (unit_id, start_date, end_date)
  WHERE is_active = true;

CREATE INDEX idx_unit_rate_rules_priority
  ON public.unit_rate_rules (unit_id, priority DESC)
  WHERE is_active = true;

CREATE TRIGGER trg_unit_rate_rules_set_updated_at
  BEFORE UPDATE ON public.unit_rate_rules
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- Garantiza que la moneda de una regla coincida con la de su unidad
CREATE OR REPLACE FUNCTION app_private.validate_rate_rule_currency()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_unit_currency text;
BEGIN
  SELECT u.currency
  INTO v_unit_currency
  FROM public.units AS u
  WHERE u.id = NEW.unit_id;

  IF v_unit_currency IS NULL THEN
    RAISE EXCEPTION 'Unit % not found', NEW.unit_id
      USING ERRCODE = '23503';
  END IF;

  IF NEW.currency <> v_unit_currency THEN
    RAISE EXCEPTION 'Rate rule currency (%) must match unit currency (%)', NEW.currency, v_unit_currency
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.validate_rate_rule_currency() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_unit_rate_rules_validate_currency
  BEFORE INSERT OR UPDATE OF unit_id, currency ON public.unit_rate_rules
  FOR EACH ROW
  EXECUTE FUNCTION app_private.validate_rate_rule_currency();

-- ----------------------------------------------------------------------------
-- 3. Tabla: public.calendar_connections
-- ----------------------------------------------------------------------------
CREATE TABLE public.calendar_connections (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  platform text NOT NULL,
  connection_type text NOT NULL,
  name text NOT NULL,
  external_calendar_url text NULL,
  export_token_hash text NULL,
  status text NOT NULL DEFAULT 'active',
  sync_frequency_minutes integer NOT NULL DEFAULT 60,
  last_sync_at timestamptz NULL,
  next_sync_at timestamptz NULL,
  last_sync_status text NULL,
  last_sync_error text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,

  CONSTRAINT pk_calendar_connections PRIMARY KEY (id),
  CONSTRAINT fk_cal_conn_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_cal_conn_property_org
    FOREIGN KEY (property_id, organization_id)
    REFERENCES public.properties(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_cal_conn_unit_org
    FOREIGN KEY (unit_id, organization_id)
    REFERENCES public.units(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_cal_conn_unit_property
    FOREIGN KEY (unit_id, property_id)
    REFERENCES public.units(id, property_id)
    ON DELETE RESTRICT,
  -- Claves candidatas requeridas por Bloque C (availability_blocks)
  CONSTRAINT uq_calendar_connections_id_org UNIQUE (id, organization_id),
  CONSTRAINT uq_calendar_connections_id_unit UNIQUE (id, unit_id),
  CONSTRAINT chk_cal_conn_name_non_blank
    CHECK (char_length(trim(name)) > 0),
  CONSTRAINT chk_cal_conn_platform
    CHECK (platform IN ('airbnb', 'booking', 'other', 'internal')),
  CONSTRAINT chk_cal_conn_type
    CHECK (connection_type IN ('import', 'export')),
  CONSTRAINT chk_cal_conn_status
    CHECK (status IN ('active', 'paused', 'error', 'disabled')),
  CONSTRAINT chk_cal_conn_last_sync_status
    CHECK (last_sync_status IS NULL OR last_sync_status IN ('success', 'partial', 'error')),
  CONSTRAINT chk_cal_conn_sync_freq
    CHECK (sync_frequency_minutes BETWEEN 15 AND 1440),
  -- Validación explícita IS NOT NULL para evitar bypass por evaluación NULL en CHECK
  CONSTRAINT chk_cal_conn_type_fields
    CHECK (
      (
        connection_type = 'import'
        AND platform IN ('airbnb', 'booking', 'other')
        AND external_calendar_url IS NOT NULL
        AND char_length(trim(external_calendar_url)) > 0
        AND export_token_hash IS NULL
      )
      OR (
        connection_type = 'export'
        AND platform = 'internal'
        AND export_token_hash IS NOT NULL
        AND export_token_hash ~ '^[a-f0-9]{64}$'
        AND external_calendar_url IS NULL
      )
    ),
  CONSTRAINT chk_cal_conn_deleted_coherence
    CHECK (
      deleted_at IS NULL
      OR (deleted_at IS NOT NULL AND status = 'disabled')
    )
);

CREATE UNIQUE INDEX idx_cal_conn_unique_import_url
  ON public.calendar_connections (unit_id, external_calendar_url)
  WHERE connection_type = 'import' AND deleted_at IS NULL;

CREATE UNIQUE INDEX idx_cal_conn_unique_export_unit
  ON public.calendar_connections (unit_id)
  WHERE connection_type = 'export' AND deleted_at IS NULL;

CREATE INDEX idx_cal_conn_due_sync
  ON public.calendar_connections (next_sync_at)
  WHERE connection_type = 'import' AND status = 'active' AND deleted_at IS NULL;

CREATE INDEX idx_cal_conn_export_hash
  ON public.calendar_connections (export_token_hash)
  WHERE connection_type = 'export' AND status = 'active' AND deleted_at IS NULL;

CREATE INDEX idx_cal_conn_unit
  ON public.calendar_connections (organization_id, unit_id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_calendar_connections_set_updated_at
  BEFORE UPDATE ON public.calendar_connections
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- Conecta las FKs compuestas diferidas del Bloque C (availability_blocks -> calendar_connections)
ALTER TABLE public.availability_blocks
  ADD CONSTRAINT fk_avail_blocks_cal_conn_org
  FOREIGN KEY (calendar_connection_id, organization_id)
  REFERENCES public.calendar_connections(id, organization_id)
  ON DELETE RESTRICT;

ALTER TABLE public.availability_blocks
  ADD CONSTRAINT fk_avail_blocks_cal_conn_unit
  FOREIGN KEY (calendar_connection_id, unit_id)
  REFERENCES public.calendar_connections(id, unit_id)
  ON DELETE RESTRICT;

-- ----------------------------------------------------------------------------
-- 4. Tabla: public.calendar_sync_logs
-- ----------------------------------------------------------------------------
CREATE TABLE public.calendar_sync_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  calendar_connection_id uuid NOT NULL,
  sync_type text NOT NULL DEFAULT 'import',
  status text NOT NULL DEFAULT 'running',
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL,
  events_processed integer NOT NULL DEFAULT 0,
  events_created integer NOT NULL DEFAULT 0,
  events_updated integer NOT NULL DEFAULT 0,
  events_released integer NOT NULL DEFAULT 0,
  conflicts_detected integer NOT NULL DEFAULT 0,
  error_message text NULL,
  details jsonb NULL,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_calendar_sync_logs PRIMARY KEY (id),
  CONSTRAINT fk_cal_sync_logs_connection_org
    FOREIGN KEY (calendar_connection_id, organization_id)
    REFERENCES public.calendar_connections(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_calendar_sync_logs_id_org UNIQUE (id, organization_id),
  CONSTRAINT chk_cal_sync_type
    CHECK (sync_type IN ('import', 'export')),
  CONSTRAINT chk_cal_sync_status
    CHECK (status IN ('running', 'success', 'partial', 'error')),
  CONSTRAINT chk_cal_sync_counters
    CHECK (
      events_processed >= 0
      AND events_created >= 0
      AND events_updated >= 0
      AND events_released >= 0
      AND conflicts_detected >= 0
    ),
  CONSTRAINT chk_cal_sync_timestamps
    CHECK (
      (status = 'running' AND completed_at IS NULL)
      OR (
        status IN ('success', 'partial', 'error')
        AND completed_at IS NOT NULL
        AND completed_at >= started_at
      )
    ),
  CONSTRAINT chk_cal_sync_details_is_object
    CHECK (details IS NULL OR jsonb_typeof(details) = 'object')
);

-- Impide dos ejecuciones simultáneas en estado running sobre la misma conexión
CREATE UNIQUE INDEX idx_cal_sync_one_running
  ON public.calendar_sync_logs (calendar_connection_id)
  WHERE status = 'running';

CREATE INDEX idx_cal_sync_logs_conn_started
  ON public.calendar_sync_logs (calendar_connection_id, started_at DESC);

CREATE INDEX idx_cal_sync_logs_org_started
  ON public.calendar_sync_logs (organization_id, started_at DESC);

CREATE INDEX idx_cal_sync_logs_status_started
  ON public.calendar_sync_logs (status, started_at DESC);

-- Impide que una ejecución finalizada vuelva a estado running
CREATE OR REPLACE FUNCTION app_private.enforce_sync_log_final_state()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.status IN ('success', 'partial', 'error') AND NEW.status = 'running' THEN
    RAISE EXCEPTION 'Finished calendar sync log % cannot revert to running', OLD.id
      USING ERRCODE = '22023';
  END IF;

  IF OLD.status IN ('success', 'partial', 'error') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Finished calendar sync log % is immutable (status: %)', OLD.id, OLD.status
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.enforce_sync_log_final_state() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_calendar_sync_logs_enforce_final_state
  BEFORE UPDATE OF status ON public.calendar_sync_logs
  FOR EACH ROW
  EXECUTE FUNCTION app_private.enforce_sync_log_final_state();

-- ----------------------------------------------------------------------------
-- 5. Funciones controladas de tarifas y recuperación de syncs abandonadas
-- ----------------------------------------------------------------------------

-- Recupera de forma idempotente ejecuciones running abandonadas sin liberar bloqueos
CREATE OR REPLACE FUNCTION app_private.recover_stale_calendar_syncs(
  p_timeout_minutes integer DEFAULT 5
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_recovered_count bigint;
BEGIN
  IF p_timeout_minutes IS NULL OR p_timeout_minutes < 1 THEN
    RAISE EXCEPTION 'Timeout minutes must be >= 1'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.calendar_sync_logs AS l
  SET status = 'error',
      completed_at = now(),
      error_message = 'Synchronization timed out or was interrupted before completion'
  WHERE l.status = 'running'
    AND l.started_at <= now() - pg_catalog.make_interval(mins => p_timeout_minutes);

  GET DIAGNOSTICS v_recovered_count = ROW_COUNT;
  RETURN v_recovered_count;
END;
$$;

REVOKE ALL ON FUNCTION app_private.recover_stale_calendar_syncs(integer)
  FROM PUBLIC, anon, authenticated;

-- Resuelve la cotización noche a noche respetando prioridades y detectando ambigüedad
CREATE OR REPLACE FUNCTION public.get_unit_applicable_quote(
  p_unit_id uuid,
  p_check_in date,
  p_check_out date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_unit public.units;
  v_is_public boolean;
  v_is_member boolean := false;
  v_day date;
  v_nights integer;
  v_max_priority integer;
  v_distinct_rates integer;
  v_night_rate numeric(10,2);
  v_night_min smallint;
  v_night_max smallint;
  v_effective_min smallint;
  v_effective_max smallint;
  v_subtotal numeric(12,2) := 0;
  v_breakdown jsonb := '[]'::jsonb;
BEGIN
  IF p_check_in IS NULL OR p_check_out IS NULL OR p_check_out <= p_check_in THEN
    RAISE EXCEPTION 'Invalid date range' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_unit
  FROM public.units AS u
  WHERE u.id = p_unit_id;

  IF v_unit.id IS NULL THEN
    RAISE EXCEPTION 'Unit not found' USING ERRCODE = 'P0002';
  END IF;

  v_is_public := app_private.is_public_active_unit(v_unit.id, v_unit.property_id);
  IF NOT v_is_public THEN
    v_is_member := app_private.has_active_org_role(
      v_unit.organization_id,
      ARRAY['owner', 'admin', 'manager']
    );
    IF NOT v_is_member THEN
      RAISE EXCEPTION 'Unit not accessible' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_nights := p_check_out - p_check_in;
  v_effective_min := v_unit.min_nights;
  v_effective_max := v_unit.max_nights;

  v_day := p_check_in;
  WHILE v_day < p_check_out
  LOOP
    SELECT pg_catalog.max(r.priority)
    INTO v_max_priority
    FROM public.unit_rate_rules AS r
    WHERE r.unit_id = v_unit.id
      AND r.is_active = true
      AND v_day >= r.start_date
      AND v_day < r.end_date
      AND (
        r.days_of_week IS NULL
        OR EXTRACT(DOW FROM v_day)::smallint = ANY (r.days_of_week)
      );

    IF v_max_priority IS NULL THEN
      v_night_rate := v_unit.base_nightly_rate;
      v_night_min := v_unit.min_nights;
      v_night_max := v_unit.max_nights;
    ELSE
      SELECT
        pg_catalog.count(DISTINCT r.nightly_rate),
        pg_catalog.min(r.nightly_rate),
        pg_catalog.max(r.minimum_nights),
        pg_catalog.min(r.maximum_nights)
      INTO v_distinct_rates, v_night_rate, v_night_min, v_night_max
      FROM public.unit_rate_rules AS r
      WHERE r.unit_id = v_unit.id
        AND r.is_active = true
        AND r.priority = v_max_priority
        AND v_day >= r.start_date
        AND v_day < r.end_date
        AND (
          r.days_of_week IS NULL
          OR EXTRACT(DOW FROM v_day)::smallint = ANY (r.days_of_week)
        );

      IF v_distinct_rates > 1 THEN
        RAISE EXCEPTION 'Ambiguous rate rules for unit % on % (priority %)', v_unit.id, v_day, v_max_priority
          USING ERRCODE = '22023';
      END IF;
    END IF;

    IF v_night_min > v_effective_min THEN
      v_effective_min := v_night_min;
    END IF;

    IF v_night_max IS NOT NULL THEN
      IF v_effective_max IS NULL OR v_night_max < v_effective_max THEN
        v_effective_max := v_night_max;
      END IF;
    END IF;

    v_subtotal := v_subtotal + v_night_rate;
    v_breakdown := v_breakdown || pg_catalog.jsonb_build_object(
      'date', v_day,
      'rate', v_night_rate
    );

    v_day := v_day + 1;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'unit_id', v_unit.id,
    'currency', v_unit.currency,
    'nights', v_nights,
    'subtotal', v_subtotal,
    'cleaning_fee', v_unit.cleaning_fee,
    'total', v_subtotal + v_unit.cleaning_fee,
    'min_nights', v_effective_min,
    'max_nights', v_effective_max,
    'nightly_breakdown', v_breakdown
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_unit_applicable_quote(uuid, date, date)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_unit_applicable_quote(uuid, date, date)
  TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. Permisos de tabla y Row Level Security (RLS)
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.unit_rate_rules FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.calendar_connections FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.calendar_sync_logs FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.unit_rate_rules TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.calendar_connections TO authenticated;
-- calendar_sync_logs: solo SELECT para gestores; escrituras exclusivamente server-side
GRANT SELECT ON TABLE public.calendar_sync_logs TO authenticated;

ALTER TABLE public.unit_rate_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_sync_logs ENABLE ROW LEVEL SECURITY;

-- Políticas: public.unit_rate_rules
CREATE POLICY unit_rate_rules_select_managers
  ON public.unit_rate_rules
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY unit_rate_rules_insert_managers
  ON public.unit_rate_rules
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY unit_rate_rules_update_managers
  ON public.unit_rate_rules
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  )
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY unit_rate_rules_delete_managers
  ON public.unit_rate_rules
  FOR DELETE
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.calendar_connections
CREATE POLICY calendar_connections_select_managers
  ON public.calendar_connections
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY calendar_connections_insert_managers
  ON public.calendar_connections
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY calendar_connections_update_managers
  ON public.calendar_connections
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  )
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.calendar_sync_logs (solo lectura para owner/admin/manager)
CREATE POLICY calendar_sync_logs_select_managers
  ON public.calendar_sync_logs
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

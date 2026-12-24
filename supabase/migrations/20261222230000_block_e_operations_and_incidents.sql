-- ============================================================================
-- FASE 2.3.2 — BLOQUE E: Tareas Operativas, Limpieza, Mantenimiento e Incidentes
-- Tablas: incidents, operational_tasks (+ historial inmutable de reaperturas
--         en app_private.operational_reopen_events previo al Bloque F)
-- Referencia: docs/PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_E.md
-- Dependencias: Bloque A (app_private, organizations, user_profiles,
--                         organization_memberships, set_updated_at,
--                         has_active_org_role)
--               Bloque B (properties, units)
--               Bloque C (bookings, availability_blocks)
--               Bloque D (solo lectura indirecta de calendario, sin FKs)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tabla: public.incidents (creada primero para evitar dependencia circular)
-- ----------------------------------------------------------------------------
CREATE TABLE public.incidents (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  unit_id uuid NULL,
  booking_id uuid NULL,
  reported_by_membership_id uuid NULL,
  assigned_to_membership_id uuid NULL,
  incident_type text NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  severity text NOT NULL DEFAULT 'medium',
  status text NOT NULL DEFAULT 'open',
  occurred_at timestamptz NULL,
  reported_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz NULL,
  resolution_notes text NULL,
  requires_availability_block boolean NOT NULL DEFAULT false,
  availability_block_evaluation_status text NOT NULL DEFAULT 'pending',
  availability_block_evaluated_at timestamptz NULL,
  availability_block_evaluated_by_membership_id uuid NULL,
  availability_block_evaluation_reason text NULL,
  availability_block_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,

  CONSTRAINT pk_incidents PRIMARY KEY (id),
  CONSTRAINT fk_incidents_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_incidents_property_org
    FOREIGN KEY (property_id, organization_id)
    REFERENCES public.properties(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_incidents_unit_org
    FOREIGN KEY (unit_id, organization_id)
    REFERENCES public.units(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_incidents_unit_property
    FOREIGN KEY (unit_id, property_id)
    REFERENCES public.units(id, property_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_incidents_booking_org
    FOREIGN KEY (booking_id, organization_id)
    REFERENCES public.bookings(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_incidents_reported_by_org
    FOREIGN KEY (reported_by_membership_id, organization_id)
    REFERENCES public.organization_memberships(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_incidents_assigned_to_org
    FOREIGN KEY (assigned_to_membership_id, organization_id)
    REFERENCES public.organization_memberships(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_incidents_block_eval_by_org
    FOREIGN KEY (availability_block_evaluated_by_membership_id, organization_id)
    REFERENCES public.organization_memberships(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_incidents_availability_block_org
    FOREIGN KEY (availability_block_id, organization_id)
    REFERENCES public.availability_blocks(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_incidents_availability_block_unit
    FOREIGN KEY (availability_block_id, unit_id)
    REFERENCES public.availability_blocks(id, unit_id)
    ON DELETE RESTRICT,
  -- Clave candidata consumida por operational_tasks y preparada para Bloque F
  CONSTRAINT uq_incidents_id_org UNIQUE (id, organization_id),
  CONSTRAINT chk_incidents_title_non_blank
    CHECK (char_length(trim(title)) > 0),
  CONSTRAINT chk_incidents_description_non_blank
    CHECK (char_length(trim(description)) > 0),
  CONSTRAINT chk_incidents_type
    CHECK (incident_type IN (
      'damage', 'maintenance', 'access', 'guest_complaint',
      'safety', 'security', 'lost_item', 'other'
    )),
  CONSTRAINT chk_incidents_severity
    CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  CONSTRAINT chk_incidents_status
    CHECK (status IN ('open', 'investigating', 'in_progress', 'resolved', 'closed', 'cancelled')),
  CONSTRAINT chk_incidents_resolution
    CHECK (
      (
        status IN ('resolved', 'closed')
        AND resolved_at IS NOT NULL
        AND resolution_notes IS NOT NULL
        AND char_length(trim(resolution_notes)) > 0
      )
      OR (status NOT IN ('resolved', 'closed') AND resolved_at IS NULL)
    ),
  CONSTRAINT chk_incidents_block_requires_unit
    CHECK (availability_block_id IS NULL OR unit_id IS NOT NULL),
  CONSTRAINT chk_incidents_block_eval_status
    CHECK (availability_block_evaluation_status IN ('pending', 'required', 'not_required')),
  CONSTRAINT chk_incidents_block_eval_coherence
    CHECK (
      (
        availability_block_evaluation_status = 'pending'
        AND availability_block_evaluated_at IS NULL
        AND availability_block_evaluated_by_membership_id IS NULL
      )
      OR (
        availability_block_evaluation_status IN ('required', 'not_required')
        AND availability_block_evaluated_at IS NOT NULL
        AND availability_block_evaluated_by_membership_id IS NOT NULL
        AND availability_block_evaluation_reason IS NOT NULL
        AND char_length(trim(availability_block_evaluation_reason)) > 0
      )
    ),
  CONSTRAINT chk_incidents_requires_block_init
    CHECK (
      NOT requires_availability_block
      OR availability_block_evaluation_status IN ('pending', 'required', 'not_required')
    )
);

CREATE INDEX idx_incidents_org_status_sev
  ON public.incidents (organization_id, status, severity)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_incidents_org_block_eval
  ON public.incidents (organization_id, availability_block_evaluation_status)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_incidents_org_prop_created
  ON public.incidents (organization_id, property_id, created_at DESC);

CREATE INDEX idx_incidents_org_unit_created
  ON public.incidents (organization_id, unit_id, created_at DESC)
  WHERE unit_id IS NOT NULL;

CREATE INDEX idx_incidents_org_assigned
  ON public.incidents (organization_id, assigned_to_membership_id, status)
  WHERE assigned_to_membership_id IS NOT NULL;

CREATE INDEX idx_incidents_org_booking
  ON public.incidents (organization_id, booking_id)
  WHERE booking_id IS NOT NULL;

CREATE INDEX idx_incidents_occurred_at
  ON public.incidents (organization_id, occurred_at DESC)
  WHERE occurred_at IS NOT NULL;

CREATE TRIGGER trg_incidents_set_updated_at
  BEFORE UPDATE ON public.incidents
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- Valida coherencia de booking_id con property_id/unit_id en incidents
CREATE OR REPLACE FUNCTION app_private.validate_incident_references()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_booking_property_id uuid;
  v_booking_unit_id uuid;
BEGIN
  IF NEW.booking_id IS NOT NULL THEN
    SELECT b.property_id, b.unit_id
    INTO v_booking_property_id, v_booking_unit_id
    FROM public.bookings AS b
    WHERE b.id = NEW.booking_id
      AND b.organization_id = NEW.organization_id;

    IF v_booking_property_id IS NULL THEN
      RAISE EXCEPTION 'Booking % not found in organization %', NEW.booking_id, NEW.organization_id
        USING ERRCODE = '23503';
    END IF;

    IF v_booking_property_id <> NEW.property_id THEN
      RAISE EXCEPTION 'Incident property % does not match booking property %', NEW.property_id, v_booking_property_id
        USING ERRCODE = '22023';
    END IF;

    IF NEW.unit_id IS NOT NULL AND v_booking_unit_id <> NEW.unit_id THEN
      RAISE EXCEPTION 'Incident unit % does not match booking unit %', NEW.unit_id, v_booking_unit_id
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.validate_incident_references() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_incidents_validate_references
  BEFORE INSERT OR UPDATE OF organization_id, property_id, unit_id, booking_id ON public.incidents
  FOR EACH ROW
  EXECUTE FUNCTION app_private.validate_incident_references();

-- Valida transiciones de estado de incidents
CREATE OR REPLACE FUNCTION app_private.enforce_incident_status_transitions()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF OLD.status IN ('closed', 'cancelled') THEN
    RAISE EXCEPTION 'Incident % is in final status % and cannot transition to %', OLD.id, OLD.status, NEW.status
      USING ERRCODE = '22023';
  END IF;

  IF (
    (OLD.status = 'open' AND NEW.status IN ('investigating', 'in_progress', 'resolved', 'cancelled'))
    OR (OLD.status = 'investigating' AND NEW.status IN ('in_progress', 'resolved', 'cancelled'))
    OR (OLD.status = 'in_progress' AND NEW.status IN ('investigating', 'resolved', 'cancelled'))
    OR (OLD.status = 'resolved' AND NEW.status IN ('closed', 'in_progress'))
  ) THEN
    -- La reapertura resolved -> in_progress exige el uso de la RPC controlada
    IF OLD.status = 'resolved' AND NEW.status = 'in_progress'
       AND COALESCE(pg_catalog.current_setting('app.allow_incident_reopen', true), 'false') <> 'true' THEN
      RAISE EXCEPTION 'Incident % must be reopened via public.reopen_incident()', OLD.id
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid incident status transition from % to %', OLD.status, NEW.status
    USING ERRCODE = '22023';
END;
$$;

REVOKE ALL ON FUNCTION app_private.enforce_incident_status_transitions() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_incidents_enforce_status_transitions
  BEFORE UPDATE OF status ON public.incidents
  FOR EACH ROW
  EXECUTE FUNCTION app_private.enforce_incident_status_transitions();

-- ----------------------------------------------------------------------------
-- 2. Tabla: public.operational_tasks
-- ----------------------------------------------------------------------------
CREATE TABLE public.operational_tasks (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  unit_id uuid NULL,
  booking_id uuid NULL,
  incident_id uuid NULL,
  task_type text NOT NULL,
  title text NOT NULL,
  description text NULL,
  status text NOT NULL DEFAULT 'pending',
  priority text NOT NULL DEFAULT 'normal',
  scheduled_start_at timestamptz NULL,
  scheduled_end_at timestamptz NULL,
  due_at timestamptz NULL,
  assigned_membership_id uuid NULL,
  created_by_membership_id uuid NULL,
  completed_by_membership_id uuid NULL,
  completed_at timestamptz NULL,
  cancelled_at timestamptz NULL,
  cancellation_reason text NULL,
  source text NOT NULL DEFAULT 'manual',
  automation_key text NULL,
  internal_notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,

  CONSTRAINT pk_operational_tasks PRIMARY KEY (id),
  CONSTRAINT fk_op_tasks_organization
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_op_tasks_property_org
    FOREIGN KEY (property_id, organization_id)
    REFERENCES public.properties(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_op_tasks_unit_org
    FOREIGN KEY (unit_id, organization_id)
    REFERENCES public.units(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_op_tasks_unit_property
    FOREIGN KEY (unit_id, property_id)
    REFERENCES public.units(id, property_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_op_tasks_booking_org
    FOREIGN KEY (booking_id, organization_id)
    REFERENCES public.bookings(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_op_tasks_incident_org
    FOREIGN KEY (incident_id, organization_id)
    REFERENCES public.incidents(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_op_tasks_assigned_org
    FOREIGN KEY (assigned_membership_id, organization_id)
    REFERENCES public.organization_memberships(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_op_tasks_created_by_org
    FOREIGN KEY (created_by_membership_id, organization_id)
    REFERENCES public.organization_memberships(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_op_tasks_completed_by_org
    FOREIGN KEY (completed_by_membership_id, organization_id)
    REFERENCES public.organization_memberships(id, organization_id)
    ON DELETE RESTRICT,
  -- Clave candidata preparada para Bloque F (audit_logs / integration_events)
  CONSTRAINT uq_operational_tasks_id_org UNIQUE (id, organization_id),
  CONSTRAINT chk_op_tasks_type
    CHECK (task_type IN ('cleaning', 'maintenance', 'inspection', 'preparation', 'other')),
  CONSTRAINT chk_op_tasks_status
    CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled', 'blocked')),
  CONSTRAINT chk_op_tasks_priority
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  CONSTRAINT chk_op_tasks_source
    CHECK (source IN ('manual', 'system', 'automation', 'incident')),
  CONSTRAINT chk_op_tasks_title_non_blank
    CHECK (char_length(trim(title)) > 0),
  CONSTRAINT chk_op_tasks_schedule
    CHECK (
      scheduled_end_at IS NULL
      OR scheduled_start_at IS NULL
      OR scheduled_end_at > scheduled_start_at
    ),
  CONSTRAINT chk_op_tasks_completed
    CHECK (
      (status = 'completed' AND completed_at IS NOT NULL)
      OR (status <> 'completed' AND completed_at IS NULL AND completed_by_membership_id IS NULL)
    ),
  CONSTRAINT chk_op_tasks_cancelled
    CHECK (
      (
        status = 'cancelled'
        AND cancelled_at IS NOT NULL
        AND cancellation_reason IS NOT NULL
        AND char_length(trim(cancellation_reason)) > 0
      )
      OR (status <> 'cancelled' AND cancelled_at IS NULL)
    ),
  CONSTRAINT chk_op_tasks_automation_key
    CHECK (
      (
        source IN ('system', 'automation')
        AND automation_key IS NOT NULL
        AND char_length(trim(automation_key)) > 0
      )
      OR (source NOT IN ('system', 'automation'))
    ),
  CONSTRAINT chk_op_tasks_incident_source
    CHECK (source <> 'incident' OR incident_id IS NOT NULL)
);

CREATE INDEX idx_op_tasks_org_status_due
  ON public.operational_tasks (organization_id, status, due_at)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_op_tasks_org_prop_status
  ON public.operational_tasks (organization_id, property_id, status)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_op_tasks_org_unit_sched
  ON public.operational_tasks (organization_id, unit_id, scheduled_start_at)
  WHERE unit_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX idx_op_tasks_org_assigned
  ON public.operational_tasks (organization_id, assigned_membership_id, status)
  WHERE assigned_membership_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX idx_op_tasks_org_booking
  ON public.operational_tasks (organization_id, booking_id)
  WHERE booking_id IS NOT NULL;

CREATE INDEX idx_op_tasks_org_incident
  ON public.operational_tasks (organization_id, incident_id)
  WHERE incident_id IS NOT NULL;

-- Garantiza idempotencia de tareas generadas automáticamente
CREATE UNIQUE INDEX uq_op_tasks_automation_key
  ON public.operational_tasks (organization_id, automation_key)
  WHERE automation_key IS NOT NULL AND deleted_at IS NULL;

CREATE TRIGGER trg_operational_tasks_set_updated_at
  BEFORE UPDATE ON public.operational_tasks
  FOR EACH ROW
  EXECUTE FUNCTION app_private.set_updated_at();

-- Valida coherencia de booking_id e incident_id con property_id/unit_id
CREATE OR REPLACE FUNCTION app_private.validate_operational_task_references()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_booking_property_id uuid;
  v_booking_unit_id uuid;
  v_incident_property_id uuid;
  v_incident_unit_id uuid;
BEGIN
  IF NEW.booking_id IS NOT NULL THEN
    SELECT b.property_id, b.unit_id
    INTO v_booking_property_id, v_booking_unit_id
    FROM public.bookings AS b
    WHERE b.id = NEW.booking_id
      AND b.organization_id = NEW.organization_id;

    IF v_booking_property_id IS NULL THEN
      RAISE EXCEPTION 'Booking % not found in organization %', NEW.booking_id, NEW.organization_id
        USING ERRCODE = '23503';
    END IF;

    IF v_booking_property_id <> NEW.property_id THEN
      RAISE EXCEPTION 'Task property % does not match booking property %', NEW.property_id, v_booking_property_id
        USING ERRCODE = '22023';
    END IF;

    IF NEW.unit_id IS NOT NULL AND v_booking_unit_id <> NEW.unit_id THEN
      RAISE EXCEPTION 'Task unit % does not match booking unit %', NEW.unit_id, v_booking_unit_id
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF NEW.incident_id IS NOT NULL THEN
    SELECT i.property_id, i.unit_id
    INTO v_incident_property_id, v_incident_unit_id
    FROM public.incidents AS i
    WHERE i.id = NEW.incident_id
      AND i.organization_id = NEW.organization_id;

    IF v_incident_property_id IS NULL THEN
      RAISE EXCEPTION 'Incident % not found in organization %', NEW.incident_id, NEW.organization_id
        USING ERRCODE = '23503';
    END IF;

    IF v_incident_property_id <> NEW.property_id THEN
      RAISE EXCEPTION 'Task property % does not match incident property %', NEW.property_id, v_incident_property_id
        USING ERRCODE = '22023';
    END IF;

    IF v_incident_unit_id IS NOT NULL AND NEW.unit_id IS DISTINCT FROM v_incident_unit_id THEN
      RAISE EXCEPTION 'Task unit % must match incident unit %', NEW.unit_id, v_incident_unit_id
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app_private.validate_operational_task_references() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_op_tasks_validate_references
  BEFORE INSERT OR UPDATE OF organization_id, property_id, unit_id, booking_id, incident_id ON public.operational_tasks
  FOR EACH ROW
  EXECUTE FUNCTION app_private.validate_operational_task_references();

-- Valida transiciones de estado de operational_tasks
CREATE OR REPLACE FUNCTION app_private.enforce_op_task_status_transitions()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'Operational task % is cancelled and cannot transition to %', OLD.id, NEW.status
      USING ERRCODE = '22023';
  END IF;

  IF OLD.status = 'completed' THEN
    IF COALESCE(pg_catalog.current_setting('app.allow_task_reopen', true), 'false') = 'true'
       AND NEW.status IN ('pending', 'in_progress') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Completed task % must be reopened via public.reopen_operational_task()', OLD.id
      USING ERRCODE = '42501';
  END IF;

  IF (
    (OLD.status = 'pending' AND NEW.status IN ('in_progress', 'blocked', 'cancelled'))
    OR (OLD.status = 'in_progress' AND NEW.status IN ('completed', 'blocked', 'cancelled'))
    OR (OLD.status = 'blocked' AND NEW.status IN ('pending', 'in_progress', 'cancelled'))
  ) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid operational task status transition from % to %', OLD.status, NEW.status
    USING ERRCODE = '22023';
END;
$$;

REVOKE ALL ON FUNCTION app_private.enforce_op_task_status_transitions() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_op_tasks_enforce_status_transitions
  BEFORE UPDATE OF status ON public.operational_tasks
  FOR EACH ROW
  EXECUTE FUNCTION app_private.enforce_op_task_status_transitions();

-- ----------------------------------------------------------------------------
-- 3. Registro histórico append-only de reaperturas (transitorio previo a Bloque F)
--    Una vez desplegado audit_logs en Bloque F, las RPCs escribirán allí.
-- ----------------------------------------------------------------------------
CREATE TABLE app_private.operational_reopen_events (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  action text NOT NULL DEFAULT 'reopened',
  previous_status text NOT NULL,
  new_status text NOT NULL,
  actor_membership_id uuid NOT NULL,
  actor_user_id uuid NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT pk_op_reopen_events PRIMARY KEY (id),
  CONSTRAINT fk_op_reopen_events_org
    FOREIGN KEY (organization_id)
    REFERENCES public.organizations(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_op_reopen_events_membership_org
    FOREIGN KEY (actor_membership_id, organization_id)
    REFERENCES public.organization_memberships(id, organization_id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_op_reopen_events_user
    FOREIGN KEY (actor_user_id)
    REFERENCES public.user_profiles(id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_op_reopen_events_entity_type
    CHECK (entity_type IN ('operational_task', 'incident')),
  CONSTRAINT chk_op_reopen_events_action
    CHECK (action = 'reopened'),
  CONSTRAINT chk_op_reopen_events_reason_non_blank
    CHECK (char_length(trim(reason)) > 0)
);

CREATE INDEX idx_op_reopen_events_entity
  ON app_private.operational_reopen_events (organization_id, entity_type, entity_id, created_at DESC);

-- Impide mutación o borrado de eventos históricos de reapertura
CREATE OR REPLACE FUNCTION app_private.prevent_reopen_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'app_private.operational_reopen_events is append-only and immutable'
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION app_private.prevent_reopen_event_mutation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_op_reopen_events_immutable
  BEFORE UPDATE OR DELETE ON app_private.operational_reopen_events
  FOR EACH ROW
  EXECUTE FUNCTION app_private.prevent_reopen_event_mutation();

REVOKE ALL ON TABLE app_private.operational_reopen_events FROM PUBLIC, anon, authenticated;
ALTER TABLE app_private.operational_reopen_events ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 4. Función auxiliar de compatibilidad rol <-> task_type
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.is_role_compatible_with_task_type(
  p_role text,
  p_task_type text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_role IN ('owner', 'admin', 'manager') THEN true
    WHEN p_role = 'housekeeping' THEN p_task_type IN ('cleaning', 'preparation')
    WHEN p_role = 'maintenance' THEN p_task_type IN ('maintenance', 'inspection')
    ELSE false
  END;
$$;

REVOKE ALL ON FUNCTION app_private.is_role_compatible_with_task_type(text, text) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. RPCs controladas (proyección restringida, transiciones, reaperturas,
--    asignación, evaluación de bloqueos y reporte de incidentes)
-- ----------------------------------------------------------------------------

-- 5.1 Lectura de tareas asignadas con proyección explícita (sin columnas sensibles)
CREATE OR REPLACE FUNCTION public.list_my_operational_tasks()
RETURNS TABLE (
  id uuid,
  property_id uuid,
  unit_id uuid,
  task_type text,
  title text,
  description text,
  status text,
  priority text,
  scheduled_start_at timestamptz,
  scheduled_end_at timestamptz,
  due_at timestamptz,
  assigned_membership_id uuid,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    t.id,
    t.property_id,
    t.unit_id,
    t.task_type,
    t.title,
    t.description,
    t.status,
    t.priority,
    t.scheduled_start_at,
    t.scheduled_end_at,
    t.due_at,
    t.assigned_membership_id,
    t.created_at,
    t.updated_at
  FROM public.operational_tasks AS t
  INNER JOIN public.organization_memberships AS m
    ON m.id = t.assigned_membership_id
   AND m.organization_id = t.organization_id
  WHERE t.deleted_at IS NULL
    AND m.user_id = v_user_id
    AND m.status = 'active'
    AND app_private.is_role_compatible_with_task_type(m.role, t.task_type)
  ORDER BY t.due_at ASC NULLS LAST, t.scheduled_start_at ASC NULLS LAST, t.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_my_operational_tasks() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_my_operational_tasks() TO authenticated;

-- 5.2 Contexto operativo seguro de una tarea (cero PII de huéspedes)
CREATE OR REPLACE FUNCTION public.get_operational_task_context(
  p_task_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_task public.operational_tasks;
  v_membership public.organization_memberships;
  v_unit_name jsonb;
  v_unit_code text;
  v_booking_check_in date;
  v_booking_check_out date;
  v_booking_guests_count integer;
  v_check_in_from text;
  v_check_out_until text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_task
  FROM public.operational_tasks AS t
  WHERE t.id = p_task_id
    AND t.deleted_at IS NULL;

  IF v_task.id IS NULL THEN
    RAISE EXCEPTION 'Operational task not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT *
  INTO v_membership
  FROM public.organization_memberships AS m
  WHERE m.organization_id = v_task.organization_id
    AND m.user_id = v_user_id
    AND m.status = 'active'
  LIMIT 1;

  IF v_membership.id IS NULL THEN
    RAISE EXCEPTION 'Not authorized for this organization' USING ERRCODE = '42501';
  END IF;

  IF v_membership.role IN ('housekeeping', 'maintenance') THEN
    IF v_task.assigned_membership_id IS DISTINCT FROM v_membership.id
       OR NOT app_private.is_role_compatible_with_task_type(v_membership.role, v_task.task_type) THEN
      RAISE EXCEPTION 'Not authorized to view this task context' USING ERRCODE = '42501';
    END IF;
  ELSIF v_membership.role NOT IN ('owner', 'admin', 'manager') THEN
    RAISE EXCEPTION 'Role not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT p.check_in_from, p.check_out_until
  INTO v_check_in_from, v_check_out_until
  FROM public.properties AS p
  WHERE p.id = v_task.property_id
    AND p.organization_id = v_task.organization_id;

  IF v_task.unit_id IS NOT NULL THEN
    SELECT u.name, u.internal_code
    INTO v_unit_name, v_unit_code
    FROM public.units AS u
    WHERE u.id = v_task.unit_id
      AND u.organization_id = v_task.organization_id;
  END IF;

  IF v_task.booking_id IS NOT NULL THEN
    SELECT b.check_in_date, b.check_out_date, b.guests_count
    INTO v_booking_check_in, v_booking_check_out, v_booking_guests_count
    FROM public.bookings AS b
    WHERE b.id = v_task.booking_id
      AND b.organization_id = v_task.organization_id;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'task_id', v_task.id,
    'task_type', v_task.task_type,
    'status', v_task.status,
    'priority', v_task.priority,
    'title', v_task.title,
    'description', v_task.description,
    'scheduled_start_at', v_task.scheduled_start_at,
    'scheduled_end_at', v_task.scheduled_end_at,
    'due_at', v_task.due_at,
    'unit_code', v_unit_code,
    'unit_name', v_unit_name,
    'check_in_from', v_check_in_from,
    'check_out_until', v_check_out_until,
    'check_in_date', v_booking_check_in,
    'check_out_date', v_booking_check_out,
    'guests_count', v_booking_guests_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_operational_task_context(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_operational_task_context(uuid) TO authenticated;

-- 5.3 Transición controlada de estado de tarea operativa
CREATE OR REPLACE FUNCTION public.transition_operational_task_status(
  p_task_id uuid,
  p_new_status text
)
RETURNS public.operational_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_task public.operational_tasks;
  v_membership public.organization_memberships;
  v_updated public.operational_tasks;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_new_status IS NULL OR p_new_status NOT IN ('pending', 'in_progress', 'completed', 'blocked') THEN
    RAISE EXCEPTION 'Invalid target status %. Cancellation and reopening require dedicated RPCs.', p_new_status
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_task
  FROM public.operational_tasks AS t
  WHERE t.id = p_task_id
    AND t.deleted_at IS NULL
  FOR UPDATE;

  IF v_task.id IS NULL THEN
    RAISE EXCEPTION 'Operational task not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT *
  INTO v_membership
  FROM public.organization_memberships AS m
  WHERE m.organization_id = v_task.organization_id
    AND m.user_id = v_user_id
    AND m.status = 'active'
  LIMIT 1;

  IF v_membership.id IS NULL THEN
    RAISE EXCEPTION 'Not authorized for this organization' USING ERRCODE = '42501';
  END IF;

  IF v_membership.role IN ('housekeeping', 'maintenance') THEN
    IF v_task.assigned_membership_id IS DISTINCT FROM v_membership.id THEN
      RAISE EXCEPTION 'Task is not assigned to your membership' USING ERRCODE = '42501';
    END IF;

    IF NOT app_private.is_role_compatible_with_task_type(v_membership.role, v_task.task_type) THEN
      RAISE EXCEPTION 'Role % cannot transition task type %', v_membership.role, v_task.task_type
        USING ERRCODE = '42501';
    END IF;
  ELSIF v_membership.role NOT IN ('owner', 'admin', 'manager') THEN
    RAISE EXCEPTION 'Role not authorized' USING ERRCODE = '42501';
  END IF;

  UPDATE public.operational_tasks AS t
  SET status = p_new_status,
      completed_at = CASE WHEN p_new_status = 'completed' THEN now() ELSE NULL END,
      completed_by_membership_id = CASE WHEN p_new_status = 'completed' THEN v_membership.id ELSE NULL END
  WHERE t.id = v_task.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.transition_operational_task_status(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transition_operational_task_status(uuid, text) TO authenticated;

-- 5.4 Asignación de tarea con validación de rol compatible
CREATE OR REPLACE FUNCTION public.assign_operational_task(
  p_task_id uuid,
  p_assigned_membership_id uuid
)
RETURNS public.operational_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_task public.operational_tasks;
  v_target public.organization_memberships;
  v_updated public.operational_tasks;
BEGIN
  SELECT *
  INTO v_task
  FROM public.operational_tasks AS t
  WHERE t.id = p_task_id
    AND t.deleted_at IS NULL
  FOR UPDATE;

  IF v_task.id IS NULL THEN
    RAISE EXCEPTION 'Operational task not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT app_private.has_active_org_role(v_task.organization_id, ARRAY['owner', 'admin', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized to assign tasks in this organization' USING ERRCODE = '42501';
  END IF;

  IF p_assigned_membership_id IS NOT NULL THEN
    SELECT *
    INTO v_target
    FROM public.organization_memberships AS m
    WHERE m.id = p_assigned_membership_id
      AND m.organization_id = v_task.organization_id
      AND m.status = 'active';

    IF v_target.id IS NULL THEN
      RAISE EXCEPTION 'Target membership is not active in this organization' USING ERRCODE = '22023';
    END IF;

    IF NOT app_private.is_role_compatible_with_task_type(v_target.role, v_task.task_type) THEN
      RAISE EXCEPTION 'Role % is not compatible with task type %', v_target.role, v_task.task_type
        USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.operational_tasks AS t
  SET assigned_membership_id = p_assigned_membership_id
  WHERE t.id = v_task.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_operational_task(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.assign_operational_task(uuid, uuid) TO authenticated;

-- 5.5 Reapertura controlada de operational_tasks con evento histórico inmutable
CREATE OR REPLACE FUNCTION public.reopen_operational_task(
  p_task_id uuid,
  p_reason text,
  p_target_status text DEFAULT 'in_progress'
)
RETURNS public.operational_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_task public.operational_tasks;
  v_actor public.organization_memberships;
  v_updated public.operational_tasks;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_reason IS NULL OR char_length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Reopen reason is required' USING ERRCODE = '22023';
  END IF;

  IF p_target_status NOT IN ('pending', 'in_progress') THEN
    RAISE EXCEPTION 'Target status for reopening must be pending or in_progress' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_task
  FROM public.operational_tasks AS t
  WHERE t.id = p_task_id
    AND t.deleted_at IS NULL
  FOR UPDATE;

  IF v_task.id IS NULL THEN
    RAISE EXCEPTION 'Operational task not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_task.status <> 'completed' THEN
    RAISE EXCEPTION 'Only completed tasks can be reopened (current: %)', v_task.status
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_actor
  FROM public.organization_memberships AS m
  WHERE m.organization_id = v_task.organization_id
    AND m.user_id = v_user_id
    AND m.status = 'active'
    AND m.role IN ('owner', 'admin', 'manager')
  LIMIT 1;

  IF v_actor.id IS NULL THEN
    RAISE EXCEPTION 'Only owner, admin, or manager can reopen tasks' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.set_config('app.allow_task_reopen', 'true', true);

  UPDATE public.operational_tasks AS t
  SET status = p_target_status,
      completed_at = NULL,
      completed_by_membership_id = NULL,
      internal_notes = CASE
        WHEN t.internal_notes IS NULL OR char_length(trim(t.internal_notes)) = 0
          THEN pg_catalog.format('[REOPENED %s] %s', now()::text, trim(p_reason))
        ELSE t.internal_notes || E'\n' || pg_catalog.format('[REOPENED %s] %s', now()::text, trim(p_reason))
      END
  WHERE t.id = v_task.id
  RETURNING * INTO v_updated;

  INSERT INTO app_private.operational_reopen_events (
    organization_id,
    entity_type,
    entity_id,
    action,
    previous_status,
    new_status,
    actor_membership_id,
    actor_user_id,
    reason
  ) VALUES (
    v_task.organization_id,
    'operational_task',
    v_task.id,
    'reopened',
    v_task.status,
    p_target_status,
    v_actor.id,
    v_user_id,
    trim(p_reason)
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.reopen_operational_task(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reopen_operational_task(uuid, text, text) TO authenticated;

-- 5.6 Reapertura controlada de incidents con evento histórico inmutable
CREATE OR REPLACE FUNCTION public.reopen_incident(
  p_incident_id uuid,
  p_reason text
)
RETURNS public.incidents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_incident public.incidents;
  v_actor public.organization_memberships;
  v_updated public.incidents;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_reason IS NULL OR char_length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Reopen reason is required' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_incident
  FROM public.incidents AS i
  WHERE i.id = p_incident_id
    AND i.deleted_at IS NULL
  FOR UPDATE;

  IF v_incident.id IS NULL THEN
    RAISE EXCEPTION 'Incident not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_incident.status <> 'resolved' THEN
    RAISE EXCEPTION 'Only resolved incidents can be reopened (current: %)', v_incident.status
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_actor
  FROM public.organization_memberships AS m
  WHERE m.organization_id = v_incident.organization_id
    AND m.user_id = v_user_id
    AND m.status = 'active'
    AND m.role IN ('owner', 'admin', 'manager')
  LIMIT 1;

  IF v_actor.id IS NULL THEN
    RAISE EXCEPTION 'Only owner, admin, or manager can reopen incidents' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.set_config('app.allow_incident_reopen', 'true', true);

  UPDATE public.incidents AS i
  SET status = 'in_progress',
      resolved_at = NULL
  WHERE i.id = v_incident.id
  RETURNING * INTO v_updated;

  INSERT INTO app_private.operational_reopen_events (
    organization_id,
    entity_type,
    entity_id,
    action,
    previous_status,
    new_status,
    actor_membership_id,
    actor_user_id,
    reason
  ) VALUES (
    v_incident.organization_id,
    'incident',
    v_incident.id,
    'reopened',
    v_incident.status,
    'in_progress',
    v_actor.id,
    v_user_id,
    trim(p_reason)
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.reopen_incident(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reopen_incident(uuid, text) TO authenticated;

-- 5.7 Evaluación de bloqueo de disponibilidad en incidents (nunca crea el bloqueo)
CREATE OR REPLACE FUNCTION public.evaluate_incident_availability_block(
  p_incident_id uuid,
  p_evaluation_status text,
  p_reason text
)
RETURNS public.incidents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_incident public.incidents;
  v_actor public.organization_memberships;
  v_updated public.incidents;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_evaluation_status NOT IN ('required', 'not_required') THEN
    RAISE EXCEPTION 'Evaluation status must be required or not_required' USING ERRCODE = '22023';
  END IF;

  IF p_reason IS NULL OR char_length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Evaluation reason is required' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_incident
  FROM public.incidents AS i
  WHERE i.id = p_incident_id
    AND i.deleted_at IS NULL
  FOR UPDATE;

  IF v_incident.id IS NULL THEN
    RAISE EXCEPTION 'Incident not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT *
  INTO v_actor
  FROM public.organization_memberships AS m
  WHERE m.organization_id = v_incident.organization_id
    AND m.user_id = v_user_id
    AND m.status = 'active'
    AND m.role IN ('owner', 'admin', 'manager')
  LIMIT 1;

  IF v_actor.id IS NULL THEN
    RAISE EXCEPTION 'Only owner, admin, or manager can evaluate availability blocks' USING ERRCODE = '42501';
  END IF;

  UPDATE public.incidents AS i
  SET availability_block_evaluation_status = p_evaluation_status,
      availability_block_evaluated_at = now(),
      availability_block_evaluated_by_membership_id = v_actor.id,
      availability_block_evaluation_reason = trim(p_reason)
  WHERE i.id = v_incident.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.evaluate_incident_availability_block(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.evaluate_incident_availability_block(uuid, text, text) TO authenticated;

-- 5.8 Reporte de incidente controlado (permite a housekeeping/maintenance reportar sin listar otros)
CREATE OR REPLACE FUNCTION public.report_incident(
  p_organization_id uuid,
  p_property_id uuid,
  p_unit_id uuid,
  p_incident_type text,
  p_title text,
  p_description text,
  p_severity text DEFAULT 'medium',
  p_requires_availability_block boolean DEFAULT false,
  p_occurred_at timestamptz DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_actor public.organization_memberships;
  v_incident_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_actor
  FROM public.organization_memberships AS m
  WHERE m.organization_id = p_organization_id
    AND m.user_id = v_user_id
    AND m.status = 'active'
  LIMIT 1;

  IF v_actor.id IS NULL THEN
    RAISE EXCEPTION 'Not an active member of this organization' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.incidents (
    organization_id,
    property_id,
    unit_id,
    reported_by_membership_id,
    incident_type,
    title,
    description,
    severity,
    status,
    occurred_at,
    requires_availability_block,
    availability_block_evaluation_status,
    availability_block_evaluated_at,
    availability_block_evaluated_by_membership_id,
    availability_block_evaluation_reason
  ) VALUES (
    p_organization_id,
    p_property_id,
    p_unit_id,
    v_actor.id,
    p_incident_type,
    trim(p_title),
    trim(p_description),
    p_severity,
    'open',
    p_occurred_at,
    COALESCE(p_requires_availability_block, false),
    CASE WHEN COALESCE(p_requires_availability_block, false) THEN 'pending' ELSE 'not_required' END,
    CASE WHEN COALESCE(p_requires_availability_block, false) THEN NULL ELSE now() END,
    CASE WHEN COALESCE(p_requires_availability_block, false) THEN NULL ELSE v_actor.id END,
    CASE WHEN COALESCE(p_requires_availability_block, false) THEN NULL ELSE 'No availability block requested at report time' END
  )
  RETURNING id INTO v_incident_id;

  RETURN v_incident_id;
END;
$$;

REVOKE ALL ON FUNCTION public.report_incident(uuid, uuid, uuid, text, text, text, text, boolean, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.report_incident(uuid, uuid, uuid, text, text, text, text, boolean, timestamptz)
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Permisos de tabla y Row Level Security (RLS)
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.incidents FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.operational_tasks FROM PUBLIC, anon, authenticated;

-- Sin DELETE físico: la baja se gestiona con deleted_at
GRANT SELECT, INSERT, UPDATE ON TABLE public.incidents TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.operational_tasks TO authenticated;

ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operational_tasks ENABLE ROW LEVEL SECURITY;

-- Políticas: public.incidents
CREATE POLICY incidents_select_managers
  ON public.incidents
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Helper SECURITY DEFINER para permitir a maintenance consultar incidentes
-- vinculados a sus tareas asignadas sin conceder SELECT directo en operational_tasks
CREATE OR REPLACE FUNCTION app_private.is_incident_assigned_to_current_maintenance(
  p_incident_id uuid,
  p_organization_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.operational_tasks AS t
    INNER JOIN public.organization_memberships AS m
      ON m.id = t.assigned_membership_id
     AND m.organization_id = t.organization_id
    WHERE t.incident_id = p_incident_id
      AND t.organization_id = p_organization_id
      AND t.deleted_at IS NULL
      AND t.task_type IN ('maintenance', 'inspection')
      AND m.user_id = (SELECT auth.uid())
      AND m.status = 'active'
      AND m.role = 'maintenance'
  );
$$;

REVOKE ALL ON FUNCTION app_private.is_incident_assigned_to_current_maintenance(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_incident_assigned_to_current_maintenance(uuid, uuid)
  TO authenticated;

-- Maintenance solo ve incidentes vinculados a tareas asignadas a su membresía activa
CREATE POLICY incidents_select_maintenance_assigned
  ON public.incidents
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND app_private.is_incident_assigned_to_current_maintenance(id, organization_id)
  );

CREATE POLICY incidents_insert_managers
  ON public.incidents
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY incidents_update_managers
  ON public.incidents
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  )
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

-- Políticas: public.operational_tasks
-- Housekeeping y maintenance NO tienen SELECT ni UPDATE directo:
-- operan exclusivamente vía list_my_operational_tasks(),
-- get_operational_task_context() y transition_operational_task_status().
CREATE POLICY operational_tasks_select_managers
  ON public.operational_tasks
  FOR SELECT
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY operational_tasks_insert_managers
  ON public.operational_tasks
  FOR INSERT
  TO authenticated
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

CREATE POLICY operational_tasks_update_managers
  ON public.operational_tasks
  FOR UPDATE
  TO authenticated
  USING (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  )
  WITH CHECK (
    app_private.has_active_org_role(organization_id, ARRAY['owner', 'admin', 'manager'])
  );

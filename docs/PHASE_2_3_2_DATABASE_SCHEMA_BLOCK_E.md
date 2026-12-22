# FASE 2.3.2 — BLOQUE E: Tareas Operativas, Limpieza, Mantenimiento e Incidentes

**Proyecto:** PMS SaaS multi-tenant `pms-rental-airbnb`  
**Versión:** Especificación definitiva 1.0 (lista para revisión y aprobación)  
**Referencias obligatorias:** `docs/ARCHITECTURE.md`, `docs/PHASE_2_3_1_ENTITIES_RELATIONSHIPS.md`, `docs/PHASE_2_3_2_DATABASE_SCHEMA.md` (Bloques A y B), `docs/PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_C_PRD.md` (Bloque C) y `docs/PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_D_PRD.md` (Bloque D).

---

## 1. Objetivo y alcance

Este documento define de manera completa el modelo de datos del **Bloque E** en PostgreSQL / Supabase para la operación interna de los alojamientos:

1. **`incidents`**: registro independiente de daños, averías, problemas de acceso, reclamos, emergencias e incidentes operativos.
2. **`operational_tasks`**: tareas unificadas de limpieza (`cleaning`), preparación (`preparation`), mantenimiento (`maintenance`), inspección (`inspection`) y otras actividades (`other`).

> **Restricción de alcance:** No incluye SQL ejecutable, migraciones, tablas en Supabase, código de aplicación ni workflows n8n. Respeta íntegramente los Bloques A, B, C y D.

---

## 2. Decisiones funcionales y resolución de dependencias

1. **Consolidación de tareas:** limpieza, preparación, mantenimiento e inspección comparten estructura en `operational_tasks` diferenciadas por `task_type`.
2. **Separación de incidentes:** `incidents` es una entidad independiente; un incidente puede originar `0..N` tareas en `operational_tasks`, pero resolver un incidente no completa automáticamente sus tareas ni viceversa.
3. **Resolución acíclica entre `incidents` y `operational_tasks`:**
   - La referencia existe únicamente en un sentido: `operational_tasks.incident_id` → `incidents(id, organization_id)`. `incidents` **no** posee clave foránea hacia `operational_tasks`.
   - En DDL, **`incidents` se crea primero** y **`operational_tasks` después**, eliminando cualquier dependencia circular. Cuando se crean en conjunto, una RPC transaccional inserta primero el incidente y luego sus tareas iniciales en la misma transacción.
4. **Cero bloqueo automático de disponibilidad:** ni las tareas de mantenimiento ni los incidentes (`requires_availability_block = true`) bloquean el calendario por sí mismos. Si corresponde bloquear fechas, el responsable ejecuta una operación controlada sobre `availability_blocks` (Bloque C).
5. **Protección estricta de PII:** `housekeeping` y `maintenance` no acceden a `guests` ni a campos financieros/personales de `bookings`.

---

## 3. Especificación de tablas

### 3.1 Tabla: `incidents`

- **Propósito:** Registra incidencias operativas (daños, averías, pérdida de llaves, fallos de acceso, reclamos de huéspedes, seguridad, objetos perdidos) afectando a una propiedad o unidad concreta.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del incidente. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `property_id` | `uuid` | NO | — | Propiedad afectada. |
| `unit_id` | `uuid` | SÍ | `NULL` | Unidad afectada (`NULL` si afecta a toda la propiedad). |
| `booking_id` | `uuid` | SÍ | `NULL` | Reserva relacionada (opcional). |
| `reported_by_membership_id` | `uuid` | SÍ | `NULL` | Membresía que reportó el incidente. |
| `assigned_to_membership_id` | `uuid` | SÍ | `NULL` | Membresía responsable del seguimiento. |
| `incident_type` | `text` | NO | — | Tipo (`damage`, `maintenance`, `access`, `guest_complaint`, `safety`, `security`, `lost_item`, `other`). |
| `title` | `text` | NO | — | Título breve del incidente. |
| `description` | `text` | NO | — | Descripción detallada (sin secretos ni credenciales). |
| `severity` | `text` | NO | `'medium'` | Gravedad (`low`, `medium`, `high`, `critical`). |
| `status` | `text` | NO | `'open'` | Estado (`open`, `investigating`, `in_progress`, `resolved`, `closed`, `cancelled`). |
| `occurred_at` | `timestamptz` | SÍ | `NULL` | Momento en que ocurrió el hecho. |
| `reported_at` | `timestamptz` | NO | `now()` | Momento de registro. |
| `resolved_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora de resolución o cierre. |
| `resolution_notes` | `text` | SÍ | `NULL` | Descripción obligatoria al resolver/cerrar. |
| `requires_availability_block` | `boolean` | NO | `false` | Indica que debe evaluarse un bloqueo de disponibilidad. |
| `availability_block_evaluation_status` | `text` | NO | `'pending'` | Resultado de la evaluación: `pending`, `required` o `not_required` (si `requires_availability_block = false`, debe fijarse en `not_required` al crear). |
| `availability_block_evaluated_at` | `timestamptz` | SÍ | `NULL` | Fecha y hora de la evaluación. |
| `availability_block_evaluated_by_membership_id` | `uuid` | SÍ | `NULL` | Membresía que realizó la evaluación. |
| `availability_block_evaluation_reason` | `text` | SÍ | `NULL` | Justificación obligatoria cuando la evaluación pasa a `required` o `not_required`. |
| `availability_block_id` | `uuid` | SÍ | `NULL` | Bloqueo asociado en `availability_blocks`, si se creó/vinculó. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |
| `deleted_at` | `timestamptz` | SÍ | `NULL` | Baja lógica administrativa. |

#### Claves foráneas (`ON DELETE RESTRICT`)
- `organization_id` → `organizations(id)` `ON DELETE RESTRICT`
- `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`
- `(unit_id, organization_id)` → `units(id, organization_id)` `ON DELETE RESTRICT`
- `(unit_id, property_id)` → `units(id, property_id)` `ON DELETE RESTRICT`
- `(booking_id, organization_id)` → `bookings(id, organization_id)` `ON DELETE RESTRICT`
- `(reported_by_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE RESTRICT`
- `(assigned_to_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE RESTRICT`
- `(availability_block_evaluated_by_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE RESTRICT`
- `(availability_block_id, organization_id)` → `availability_blocks(id, organization_id)` `ON DELETE RESTRICT`
- `(availability_block_id, unit_id)` → `availability_blocks(id, unit_id)` `ON DELETE RESTRICT` *(nota de compatibilidad con Bloque C: requiere agregar `UNIQUE (id, organization_id)` y `UNIQUE (id, unit_id)` en `availability_blocks` durante la implementación DDL; garantiza que un bloqueo de unidad solo se vincule a un incidente de la misma organización y unidad, exigiendo `unit_id IS NOT NULL` cuando `availability_block_id IS NOT NULL`)*.

#### Claves candidatas, restricciones e índices
- **Clave candidata:** `uq_incidents_id_org`: `UNIQUE (id, organization_id)` (consumida por `operational_tasks`).
- **CHECK:**
  - `chk_incidents_title_non_blank`: `char_length(trim(title)) > 0`
  - `chk_incidents_description_non_blank`: `char_length(trim(description)) > 0`
  - `chk_incidents_type`: `incident_type IN ('damage', 'maintenance', 'access', 'guest_complaint', 'safety', 'security', 'lost_item', 'other')`
  - `chk_incidents_severity`: `severity IN ('low', 'medium', 'high', 'critical')`
  - `chk_incidents_status`: `status IN ('open', 'investigating', 'in_progress', 'resolved', 'closed', 'cancelled')`
  - `chk_incidents_resolution`: `(status IN ('resolved', 'closed') AND resolved_at IS NOT NULL AND resolution_notes IS NOT NULL AND char_length(trim(resolution_notes)) > 0) OR (status NOT IN ('resolved', 'closed') AND resolved_at IS NULL)`
  - `chk_incidents_block_requires_unit`: `availability_block_id IS NULL OR unit_id IS NOT NULL`
  - `chk_incidents_block_eval_status`: `availability_block_evaluation_status IN ('pending', 'required', 'not_required')`
  - `chk_incidents_block_eval_coherence`:
    - `pending`: `availability_block_evaluated_at IS NULL AND availability_block_evaluated_by_membership_id IS NULL`
    - `required` / `not_required`: `availability_block_evaluated_at IS NOT NULL AND availability_block_evaluated_by_membership_id IS NOT NULL AND availability_block_evaluation_reason IS NOT NULL AND char_length(trim(availability_block_evaluation_reason)) > 0`
  - `chk_incidents_requires_block_init`: `NOT requires_availability_block OR availability_block_evaluation_status IN ('pending', 'required', 'not_required')` *(al crear con `requires_availability_block = false`, la RPC fija `availability_block_evaluation_status = 'not_required'` con actor, fecha y motivo por defecto; si `requires_availability_block = true`, inicia en `'pending'`)*
- **Índices:**
  - `idx_incidents_org_status_sev` sobre `(organization_id, status, severity)` `WHERE deleted_at IS NULL`
  - `idx_incidents_org_block_eval` sobre `(organization_id, availability_block_evaluation_status)` `WHERE deleted_at IS NULL`
  - `idx_incidents_org_prop_created` sobre `(organization_id, property_id, created_at DESC)`
  - `idx_incidents_org_unit_created` sobre `(organization_id, unit_id, created_at DESC)` `WHERE unit_id IS NOT NULL`
  - `idx_incidents_org_assigned` sobre `(organization_id, assigned_to_membership_id, status)` `WHERE assigned_to_membership_id IS NOT NULL`
  - `idx_incidents_org_booking` sobre `(organization_id, booking_id)` `WHERE booking_id IS NOT NULL`
  - `idx_incidents_occurred_at` sobre `(organization_id, occurred_at DESC)` `WHERE occurred_at IS NOT NULL`

#### Transiciones de estado válidas (`incidents`)
- `open` → `investigating` | `in_progress` | `resolved` | `cancelled`
- `investigating` → `in_progress` | `resolved` | `cancelled`
- `in_progress` → `investigating` | `resolved` | `cancelled`
- `resolved` → `closed` | `in_progress` *(reapertura administrativa con motivo)*
- `closed`, `cancelled` → estados finales inmutables.

---

### 3.2 Tabla: `operational_tasks`

- **Propósito:** Gestiona tareas de limpieza, preparación, mantenimiento e inspección asociadas a propiedades/unidades, opcionalmente originadas por una reserva o un incidente.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la tarea. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `property_id` | `uuid` | NO | — | Propiedad asociada. |
| `unit_id` | `uuid` | SÍ | `NULL` | Unidad asociada (opcional). |
| `booking_id` | `uuid` | SÍ | `NULL` | Reserva relacionada (opcional). |
| `incident_id` | `uuid` | SÍ | `NULL` | Incidente que originó la tarea (opcional). |
| `task_type` | `text` | NO | — | Tipo (`cleaning`, `maintenance`, `inspection`, `preparation`, `other`). |
| `title` | `text` | NO | — | Título breve de la tarea. |
| `description` | `text` | SÍ | `NULL` | Instrucciones operativas. |
| `status` | `text` | NO | `'pending'` | Estado (`pending`, `in_progress`, `completed`, `cancelled`, `blocked`). |
| `priority` | `text` | NO | `'normal'` | Prioridad (`low`, `normal`, `high`, `urgent`). |
| `scheduled_start_at` | `timestamptz` | SÍ | `NULL` | Inicio programado. |
| `scheduled_end_at` | `timestamptz` | SÍ | `NULL` | Fin programado. |
| `due_at` | `timestamptz` | SÍ | `NULL` | Fecha límite de ejecución. |
| `assigned_membership_id` | `uuid` | SÍ | `NULL` | Miembro responsable asignado. |
| `created_by_membership_id` | `uuid` | SÍ | `NULL` | Miembro que creó la tarea (`NULL` si origen automático del sistema). |
| `completed_by_membership_id` | `uuid` | SÍ | `NULL` | Miembro que completó la tarea. |
| `completed_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora de finalización. |
| `cancelled_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora de cancelación. |
| `cancellation_reason` | `text` | SÍ | `NULL` | Motivo obligatorio al cancelar. |
| `source` | `text` | NO | `'manual'` | Origen (`manual`, `system`, `automation`, `incident`). |
| `automation_key` | `text` | SÍ | `NULL` | Clave de idempotencia para tareas automáticas. |
| `internal_notes` | `text` | SÍ | `NULL` | Notas internas de la organización (incluye historial de reaperturas). |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |
| `deleted_at` | `timestamptz` | SÍ | `NULL` | Baja lógica administrativa. |

#### Claves foráneas (`ON DELETE RESTRICT`)
- `organization_id` → `organizations(id)` `ON DELETE RESTRICT`
- `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`
- `(unit_id, organization_id)` → `units(id, organization_id)` `ON DELETE RESTRICT`
- `(unit_id, property_id)` → `units(id, property_id)` `ON DELETE RESTRICT`
- `(booking_id, organization_id)` → `bookings(id, organization_id)` `ON DELETE RESTRICT`
- `(incident_id, organization_id)` → `incidents(id, organization_id)` `ON DELETE RESTRICT`
- `(assigned_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE RESTRICT`
- `(created_by_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE RESTRICT`
- `(completed_by_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE RESTRICT`

*(Nota de coherencia: un trigger `BEFORE INSERT OR UPDATE` valida además que, si `booking_id IS NOT NULL`, coincida con `property_id` y `unit_id`; y si `incident_id IS NOT NULL`, coincida con `property_id` y con `unit_id` cuando el incidente pertenezca a una unidad).*

#### Claves candidatas, restricciones e índices
- **Clave candidata:** `uq_operational_tasks_id_org`: `UNIQUE (id, organization_id)`.
- **CHECK:**
  - `chk_op_tasks_type`: `task_type IN ('cleaning', 'maintenance', 'inspection', 'preparation', 'other')`
  - `chk_op_tasks_status`: `status IN ('pending', 'in_progress', 'completed', 'cancelled', 'blocked')`
  - `chk_op_tasks_priority`: `priority IN ('low', 'normal', 'high', 'urgent')`
  - `chk_op_tasks_source`: `source IN ('manual', 'system', 'automation', 'incident')`
  - `chk_op_tasks_title_non_blank`: `char_length(trim(title)) > 0`
  - `chk_op_tasks_schedule`: `scheduled_end_at IS NULL OR scheduled_start_at IS NULL OR scheduled_end_at > scheduled_start_at`
  - `chk_op_tasks_completed`: `(status = 'completed' AND completed_at IS NOT NULL) OR (status <> 'completed' AND completed_at IS NULL AND completed_by_membership_id IS NULL)`
  - `chk_op_tasks_cancelled`: `(status = 'cancelled' AND cancelled_at IS NOT NULL AND cancellation_reason IS NOT NULL AND char_length(trim(cancellation_reason)) > 0) OR (status <> 'cancelled' AND cancelled_at IS NULL)`
  - `chk_op_tasks_automation_key`: `(source IN ('system', 'automation') AND automation_key IS NOT NULL AND char_length(trim(automation_key)) > 0) OR (source NOT IN ('system', 'automation'))`
  - `chk_op_tasks_incident_source`: `source <> 'incident' OR incident_id IS NOT NULL`
- **Índices:**
  - `idx_op_tasks_org_status_due` sobre `(organization_id, status, due_at)` `WHERE deleted_at IS NULL`
  - `idx_op_tasks_org_prop_status` sobre `(organization_id, property_id, status)` `WHERE deleted_at IS NULL`
  - `idx_op_tasks_org_unit_sched` sobre `(organization_id, unit_id, scheduled_start_at)` `WHERE unit_id IS NOT NULL AND deleted_at IS NULL`
  - `idx_op_tasks_org_assigned` sobre `(organization_id, assigned_membership_id, status)` `WHERE assigned_membership_id IS NOT NULL AND deleted_at IS NULL`
  - `idx_op_tasks_org_booking` sobre `(organization_id, booking_id)` `WHERE booking_id IS NOT NULL`
  - `idx_op_tasks_org_incident` sobre `(organization_id, incident_id)` `WHERE incident_id IS NOT NULL`
  - `uq_op_tasks_automation_key`: **índice único parcial** `UNIQUE (organization_id, automation_key) WHERE automation_key IS NOT NULL AND deleted_at IS NULL` (garantiza idempotencia de tareas automáticas).

#### Transiciones de estado válidas (`operational_tasks`)
- `pending` → `in_progress` | `blocked` | `cancelled`
- `in_progress` → `completed` | `blocked` | `cancelled`
- `blocked` → `pending` | `in_progress` | `cancelled`
- `completed` → solo reapertura explícita mediante RPC `reopen_operational_task` (exclusiva de `owner`/`admin`/`manager`, con motivo obligatorio, registrando el evento previo en `internal_notes` / `audit_logs` y limpiando `completed_at`/`completed_by_membership_id`).
- `cancelled` → estado final inmutable.

---

## 4. Seguridad, roles, RLS y protección de PII

### Matriz de permisos por rol y protección de columnas sensibles
- **`anon`**: **sin acceso directo** a `operational_tasks` ni `incidents`.
- **`owner` / `admin` / `manager`**: acceso completo de lectura y escritura dentro de su `organization_id` (las transiciones críticas, asignaciones, evaluaciones de bloqueo, cancelaciones y reaperturas pasan por RPCs validadas).
- **`housekeeping` y `maintenance` (sin `SELECT` ni `UPDATE` directo sobre `operational_tasks`):**
  - **Sin acceso `SELECT` directo a `operational_tasks`:** `housekeeping` y `maintenance` no consultan directamente la tabla base (evitando la limitación de RLS por fila). La lectura se realiza exclusivamente mediante RPCs controladas o vistas seguras con proyección explícita de columnas permitidas:
    - **Housekeeping:** solo tareas con `task_type IN ('cleaning', 'preparation')` asignadas a su propia membresía activa (`assigned_membership_id`).
    - **Maintenance:** solo tareas con `task_type IN ('maintenance', 'inspection')` asignadas a su propia membresía activa (`assigned_membership_id`).
    - **Columnas permitidas (proyección explícita):** `id`, `property_id`, `unit_id`, `task_type`, `title`, `description`, `status`, `priority`, `scheduled_start_at`, `scheduled_end_at`, `due_at`, `assigned_membership_id`, `created_at`, `updated_at`.
    - **Columnas expresamente excluidas:** `organization_id` (cuando no sea necesaria en UI), `booking_id`, `incident_id`, `internal_notes`, `created_by_membership_id`, `completed_by_membership_id`, `cancelled_at`, `cancellation_reason` y cualquier otro dato administrativo/interno (impidiendo correlacionar IDs de reservas o incidentes).
  - **Sin `UPDATE` directo sobre `operational_tasks`:** las transiciones de estado del personal operativo se ejecutan únicamente mediante la RPC **`transition_operational_task_status(p_task_id, p_new_status)`**, la cual valida `(select auth.uid())`, membresía activa en la organización, asignación a `assigned_membership_id`, compatibilidad de `task_type` con el rol, validez de la transición, registra responsable y fecha de operación, y **rechaza** cualquier modificación sobre `assigned_membership_id`, `organization_id`, `property_id`, `unit_id`, `booking_id`, `incident_id`, `internal_notes` o campos administrativos.
  - **Incidentes:**
    - `housekeeping`: sin acceso general (puede reportar incidentes mediante RPC controlada sin listar incidentes de otros).
    - `maintenance`: acceso operativo acotado únicamente a incidentes vinculados a tareas asignadas a su membresía, sin acceso a evaluación de disponibilidad ni creación directa de bloqueos.
    - **Evaluación de `availability_block_evaluation_status`:** reservada exclusivamente a `owner`, `admin` y `manager` mediante RPC controlada (`evaluate_incident_availability_block`).

### Protección estricta de datos de huéspedes y seguridad de RPCs/vistas
- Ni `housekeeping` ni `maintenance` tienen `SELECT` sobre `guests` ni `bookings`.
- La RPC `get_operational_task_context(p_task_id)` se conserva aplicando la misma validación estricta de `(select auth.uid())`, membresía activa, organización y asignación, entregando únicamente: `unit` (código/nombre), fechas y horarios de check-in/check-out, estado de preparación, instrucciones operativas y `guests_count` si corresponde — **jamás** `email`, `phone`, documentos, importes, `payment_method_note` ni `internal_notes` de la reserva.
- **Seguridad de RPCs y vistas:**
  - Las RPCs privilegiadas utilizan `SECURITY DEFINER` únicamente cuando es estrictamente necesario, fijan `SET search_path = ''`, son poseídas por `postgres`, revocan `EXECUTE` de `PUBLIC` y `anon`, y conceden `EXECUTE` exclusivamente a `authenticated`.
  - Toda RPC valida internamente organización, membresía activa, asignación y rol sin confiar en filtros del cliente.
  - Las vistas utilizadas en el sistema deben definirse con `WITH (security_invoker = true)` (cuando operen sobre tablas con RLS para roles con permiso) para no eludir RLS accidentalmente; en el caso de personal operativo sin `SELECT` en la tabla base, se utilizan RPCs controladas con proyección explícita.

---

## 5. Operaciones transaccionales y trazabilidad

1. **Generación automática e idempotente (`system` / `automation`)**:
   - **Limpieza por check-out / confirmación:** solo para reservas `confirmed` o `checked_in`/`checked_out` (nunca `pending` ni `cancelled`), calculando ventana horaria según `organizations.timezone` (Bloque A) y `properties.check_out_until` (Bloque B). Usa `automation_key` determinista (ej. `'checkout_cleaning:' || booking_id::text`, `'prep:' || booking_id::text`) con `ON CONFLICT (organization_id, automation_key) DO NOTHING`.
   - **Modificación de reserva:** si cambian las fechas de una reserva, actualiza la programación de tareas aún en `pending`; nunca altera tareas `in_progress`, `completed` o `cancelled`.
2. **Asignación y validación de compatibilidad de rol**:
   - La RPC `assign_operational_task` verifica que `assigned_membership_id` esté `status = 'active'` en la misma `organization_id` y sea compatible (`housekeeping` para `cleaning`/`preparation`; `maintenance` para `maintenance`/`inspection`; `owner`/`admin`/`manager` para cualquiera).
3. **Creación conjunta de incidente + tareas iniciales**:
   - RPC transaccional que inserta primero `incidents`, luego `operational_tasks` con `source = 'incident'`, y dispara `IntegrationEvent` si `severity = 'critical'`.
4. **Evaluación y bloqueo de disponibilidad desde mantenimiento/incidente**:
   - `requires_availability_block = true` indica que el incidente debe evaluarse (`availability_block_evaluation_status = 'pending'`). La evaluación (`required` / `not_required` con fecha, responsable y motivo) se ejecuta vía RPC reservada a `owner`/`admin`/`manager`.
   - `availability_block_evaluation_status = 'required'` **no crea ni implica** la existencia del bloqueo. La creación efectiva del bloqueo invoca las RPCs controladas del Bloque C (`availability_blocks` con `FOR UPDATE` sobre `units`) y registra su UUID en `incidents.availability_block_id`.
   - Completar o cancelar la tarea, o resolver/cancelar el incidente, nunca libera automáticamente el bloqueo.
5. **Trazabilidad inmutable de reaperturas y transición al Bloque F (`audit_logs`)**:
   - `internal_notes` puede conservar comentarios internos, pero **no** sustituye la auditoría inmutable.
   - **Registro obligatorio de reaperturas:** toda reapertura (`completed` → reabierta en `operational_tasks`, o `resolved` → `in_progress` en `incidents`) exige motivo obligatorio y genera en la **misma transacción** un evento histórico *append-only* con: `entity_type` (`operational_task` | `incident`), `entity_id`, `organization_id`, `action = 'reopened'`, `previous_status`, `new_status`, `actor_membership_id`, `actor_user_id`, `reason` y `created_at`. Si falla el registro del evento, la reapertura se revierte por completo.
   - **Mecanismo transitorio previo al Bloque F:** mientras `audit_logs` no esté desplegado, los eventos de reapertura se insertan vía RPC controlada en un registro histórico transitorio *append-only* con `UPDATE` y `DELETE` denegados para `anon` y `authenticated` (sin manipulación posible por personal operativo).
   - **Integración con `audit_logs` (Bloque F):** una vez disponible `audit_logs`, las reaperturas escriben directamente en `audit_logs` dentro de la misma transacción (validando `actor_user_id` ↔ `actor_membership_id` ↔ `organization_id`), evitando duplicar sistemas de auditoría.

---

## 6. Compatibilidad entre bloques y criterios de aceptación

- **Bloque A:** utiliza `organizations`, `organizations.timezone` y `organization_memberships(id, organization_id)` en todas las asignaciones y autoría.
- **Bloque B:** referencia `properties(id, organization_id)`, `units(id, organization_id)` y `units(id, property_id)`.
- **Bloque C:** referencia `bookings(id, organization_id)` y `availability_blocks`; **observación documental para DDL:** agregar `UNIQUE (id, organization_id)` y `UNIQUE (id, unit_id)` en `availability_blocks` (Bloque C) al momento de generar las migraciones SQL para soportar las FKs compuestas de `incidents.availability_block_id`.
- **Bloque D:** consulta disponibilidad/calendarios sin otorgar acceso a `calendar_connections` ni `unit_rate_rules`.
- **Bloque F (preparado):** `incidents` y `operational_tasks` exponen `UNIQUE (id, organization_id)` para referenciarse desde `audit_logs` e `integration_events`.

### Checklist de criterios de aceptación
- [x] Tablas `incidents` y `operational_tasks` especificadas íntegramente sin dependencia circular.
- [x] FKs compuestas multi-tenant y validación de pertenencia por rol (`owner`/`admin`/`manager`/`housekeeping`/`maintenance`).
- [x] Idempotencia automática vía `automation_key` único parcial y respeto de `organizations.timezone`.
- [x] Cero bloqueo automático de disponibilidad y cero exposición de PII de huéspedes a personal operativo.
- [x] Transiciones de estado controladas, trazabilidad y baja lógica sin pérdida histórica.

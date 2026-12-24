# PRD — FASE 2.3.2 · BLOQUE D
## Tarifas, Conexiones de Calendario y Sincronización iCal

**Proyecto:** PMS SaaS multi-tenant `pms-rental-airbnb`  
**Versión:** PRD 1.0  
**Estado:** Especificación funcional y técnica de referencia (lista para revisión y aprobación)  
**Dependencias:** Bloques A, B y C (`docs/ARCHITECTURE.md`, `docs/PHASE_2_3_1_ENTITIES_RELATIONSHIPS.md`, `docs/PHASE_2_3_2_DATABASE_SCHEMA.md`, `docs/PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_C_PRD.md`).

---

## 1. Objetivo y alcance

Este documento define de manera completa el modelo de datos del **Bloque D** en PostgreSQL / Supabase para gestionar:

1. **`unit_rate_rules`**: reglas tarifarias por unidad (temporadas, fechas especiales, días de semana y estadías mínimas/máximas).
2. **`calendar_connections`**: conexiones iCal por unidad para importación (Airbnb, Booking.com, otras plataformas) y exportación propia.
3. **`calendar_sync_logs`**: registro de ejecuciones, contadores, errores y conflictos de sincronización.

> **Alcance y restricciones:** No incluye integraciones mediante API oficial de Airbnb o Booking.com (el MVP opera con estándar iCal). No contiene SQL ejecutable ni migraciones, no modifica código de la aplicación y respeta íntegramente las decisiones aprobadas de los Bloques A, B y C.

---

## 2. Decisiones funcionales obligatorias

1. Las tarifas pertenecen a una unidad (`unit_id`), no directamente a la propiedad.
2. Una unidad puede tener múltiples reglas tarifarias (por temporada, fechas especiales, días de la semana y prioridad).
3. Las conexiones iCal pertenecen a una unidad y organización; una unidad puede tener varias conexiones de importación y su calendario de exportación propio.
4. La sincronización iCal es **idempotente** por `(calendar_connection_id, external_uid)` y **eventual** (no instantánea).
5. Una sincronización jamás borra reservas internas ni sobrescribe bloqueos manuales o de mantenimiento.
6. Los eventos importados se almacenan en `availability_blocks` (Bloque C) sin asumir datos personales de huéspedes que iCal no provee.
7. Los conflictos se registran en `calendar_sync_logs` sin abortar toda la sincronización del feed.
8. n8n coordina la programación, invocación y notificaciones; Next.js y PostgreSQL controlan todas las validaciones y reglas críticas.

---

## 3. Especificación de tablas

### 3.1 Tabla: `unit_rate_rules`

- **Propósito:** Almacena reglas tarifarias configurables por unidad para calcular precios por noche y restricciones de estadía según fechas, días de la semana y prioridad, sobrescribiendo la tarifa base de `units` (Bloque B).
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la regla. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `property_id` | `uuid` | NO | — | Propiedad asociada. |
| `unit_id` | `uuid` | NO | — | Unidad a la que aplica la regla. |
| `name` | `text` | NO | — | Nombre identificador de la regla (ej. `Temporada Alta Verano`). |
| `description` | `text` | SÍ | `NULL` | Descripción interna opcional. |
| `rate_type` | `text` | NO | `'seasonal'` | Tipo (`seasonal`, `special`, `weekly`, `custom`). |
| `start_date` | `date` | NO | — | Inicio de vigencia (inclusive). |
| `end_date` | `date` | NO | — | Fin de vigencia exclusivo (`[start_date, end_date)`). |
| `days_of_week` | `smallint[]` | SÍ | `NULL` | Días aplicables (`0` domingo a `6` sábado). `NULL` = todos los días. |
| `nightly_rate` | `numeric(10,2)` | NO | — | Precio por noche de la regla. |
| `currency` | `text` | NO | — | Código de moneda ISO 4217 (3 letras mayúsculas). |
| `minimum_nights` | `smallint` | NO | `1` | Estadía mínima exigida. |
| `maximum_nights` | `smallint` | SÍ | `NULL` | Estadía máxima permitida (si aplica). |
| `priority` | `integer` | NO | `0` | Prioridad de aplicación (mayor número prevalece). |
| `is_active` | `boolean` | NO | `true` | Indica si la regla participa en el cálculo. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Claves foráneas, restricciones e índices
- **Claves foráneas (`ON DELETE RESTRICT`):**
  - `organization_id` → `organizations(id)` `ON DELETE RESTRICT`
  - `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`
  - `(unit_id, organization_id)` → `units(id, organization_id)` `ON DELETE RESTRICT`
  - `(unit_id, property_id)` → `units(id, property_id)` `ON DELETE RESTRICT`
- **UNIQUE:** `uq_unit_rate_rules_id_org`: `UNIQUE (id, organization_id)`.
- **CHECK:**
  - `chk_unit_rate_rules_name_non_blank`: `char_length(trim(name)) > 0`
  - `chk_unit_rate_rules_type`: `rate_type IN ('seasonal', 'special', 'weekly', 'custom')`
  - `chk_unit_rate_rules_dates`: `end_date > start_date`
  - `chk_unit_rate_rules_rate`: `nightly_rate >= 0`
  - `chk_unit_rate_rules_currency`: `currency ~ '^[A-Z]{3}$'`
  - `chk_unit_rate_rules_nights`: `minimum_nights >= 1 AND (maximum_nights IS NULL OR maximum_nights >= minimum_nights)`
  - `chk_unit_rate_rules_days_of_week`: `days_of_week IS NULL OR app_private.is_valid_days_of_week(days_of_week)` *(función `IMMUTABLE` que verifica `cardinality(days_of_week) >= 1`, todos los elementos entre `0` y `6` y ausencia de días repetidos)*.
- **Índices:**
  - `idx_unit_rate_rules_lookup` sobre `(organization_id, unit_id, is_active)`.
  - `idx_unit_rate_rules_dates` sobre `(unit_id, start_date, end_date)` `WHERE is_active = true`.
  - `idx_unit_rate_rules_priority` sobre `(unit_id, priority DESC)` `WHERE is_active = true`.

#### Reglas de negocio y resolución de tarifas
- Solo participan reglas con `is_active = true`. Para cada noche `[d, d+1)` de una estadía, se filtran las reglas cuyo rango `[start_date, end_date)` incluya `d` y cuyo `days_of_week` sea `NULL` o contenga `EXTRACT(DOW FROM d)`.
- Prevalece la regla con mayor `priority`. **Detección de ambigüedad:** si dos o más reglas activas empatan en la máxima `priority` para un mismo día con distinto `nightly_rate` (o distinta restricción incompatible), el servicio de cálculo detecta la ambigüedad y aborta la cotización automática / alerta al administrador en lugar de elegir una tarifa arbitrariamente (y la UI/RPC advierte al crear reglas solapadas con igual prioridad).
- Si no aplica ninguna regla, se usa `units.base_nightly_rate` (y `units.min_nights` / `max_nights`). La moneda de las reglas activas debe coincidir con `units.currency` (validado al guardar).
- Los precios aplicados se congelan en los *snapshots* de `bookings` (`nightly_rate_snapshot`, `subtotal_amount`, `total_amount`); editar una regla nunca altera reservas ya creadas.

#### Seguridad y RLS
- `anon`: **sin acceso directo** (`SELECT` público de cotización/tarifa vigente pasa por RPC controlada).
- `authenticated`: `SELECT`, `INSERT`, `UPDATE`, `DELETE` (o desactivación) restringidos a `owner`, `admin` y `manager` de `organization_id`. `housekeeping` y `maintenance` no pueden leer ni modificar tarifas.

---

### 3.2 Tabla: `calendar_connections`

- **Propósito:** Administra las conexiones iCal de cada unidad para importar disponibilidad desde canales externos (`airbnb`, `booking`, `other`) y exponer un calendario de exportación propio (`internal`).
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la conexión. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `property_id` | `uuid` | NO | — | Propiedad asociada. |
| `unit_id` | `uuid` | NO | — | Unidad asociada. |
| `platform` | `text` | NO | — | Plataforma (`airbnb`, `booking`, `other`, `internal`). |
| `connection_type` | `text` | NO | — | Tipo (`import`, `export`). |
| `name` | `text` | NO | — | Nombre descriptivo de la conexión. |
| `external_calendar_url` | `text` | SÍ | `NULL` | URL privada `.ics` de importación (solo `import`). |
| `export_token_hash` | `text` | SÍ | `NULL` | Hash SHA-256 del token de exportación (solo `export`). |
| `status` | `text` | NO | `'active'` | Estado (`active`, `paused`, `error`, `disabled`). |
| `sync_frequency_minutes` | `integer` | NO | `60` | Intervalo de sincronización en minutos. |
| `last_sync_at` | `timestamptz` | SÍ | `NULL` | Última ejecución completada. |
| `next_sync_at` | `timestamptz` | SÍ | `NULL` | Próxima ejecución programada. |
| `last_sync_status` | `text` | SÍ | `NULL` | Resultado de última ejecución (`success`, `partial`, `error`). |
| `last_sync_error` | `text` | SÍ | `NULL` | Mensaje de error resumido (sin secretos ni URLs completas). |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |
| `deleted_at` | `timestamptz` | SÍ | `NULL` | Marca de baja lógica. |

#### Claves foráneas, restricciones e índices
- **Claves foráneas (`ON DELETE RESTRICT`):**
  - `organization_id` → `organizations(id)` `ON DELETE RESTRICT`
  - `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`
  - `(unit_id, organization_id)` → `units(id, organization_id)` `ON DELETE RESTRICT`
  - `(unit_id, property_id)` → `units(id, property_id)` `ON DELETE RESTRICT`
- **Claves candidatas obligatorias (requeridas por Bloque C):**
  - `uq_calendar_connections_id_org`: `UNIQUE (id, organization_id)`
  - `uq_calendar_connections_id_unit`: `UNIQUE (id, unit_id)`
- **Índices únicos parciales de negocio:**
  - `idx_cal_conn_unique_import_url`: `UNIQUE (unit_id, external_calendar_url) WHERE connection_type = 'import' AND deleted_at IS NULL` (evita duplicar la misma URL activa en la misma unidad).
  - `idx_cal_conn_unique_export_unit`: `UNIQUE (unit_id) WHERE connection_type = 'export' AND deleted_at IS NULL` (un calendario de exportación propio activo por unidad).
- **CHECK:**
  - `chk_cal_conn_name_non_blank`: `char_length(trim(name)) > 0`
  - `chk_cal_conn_platform`: `platform IN ('airbnb', 'booking', 'other', 'internal')`
  - `chk_cal_conn_type`: `connection_type IN ('import', 'export')`
  - `chk_cal_conn_status`: `status IN ('active', 'paused', 'error', 'disabled')`
  - `chk_cal_conn_last_sync_status`: `last_sync_status IS NULL OR last_sync_status IN ('success', 'partial', 'error')`
  - `chk_cal_conn_sync_freq`: `sync_frequency_minutes BETWEEN 15 AND 1440` (mínimo 15 min, máximo 24 h; configurable en backend dentro de estos límites).
  - `chk_cal_conn_type_fields`:
    - `import`: `connection_type = 'import' AND platform IN ('airbnb', 'booking', 'other') AND external_calendar_url IS NOT NULL AND char_length(trim(external_calendar_url)) > 0 AND export_token_hash IS NULL`
    - `export`: `connection_type = 'export' AND platform = 'internal' AND export_token_hash IS NOT NULL AND export_token_hash ~ '^[a-f0-9]{64}$' AND external_calendar_url IS NULL`
    *(Nota técnica: la comprobación explícita `export_token_hash IS NOT NULL` es obligatoria porque en PostgreSQL un `CHECK` se considera satisfecho si su expresión evalúa a `NULL`; sin `IS NOT NULL`, un `NULL ~ '^[a-f0-9]{64}$'` devolvería `NULL` y permitiría insertar conexiones `export` sin hash).*
  - `chk_cal_conn_deleted_coherence`: `(deleted_at IS NULL) OR (deleted_at IS NOT NULL AND status = 'disabled')`
- **Índices:**
  - `idx_cal_conn_due_sync` sobre `(next_sync_at)` `WHERE connection_type = 'import' AND status = 'active' AND deleted_at IS NULL`.
  - `idx_cal_conn_export_hash` sobre `(export_token_hash)` `WHERE connection_type = 'export' AND status = 'active' AND deleted_at IS NULL`.
  - `idx_cal_conn_unit` sobre `(organization_id, unit_id)` `WHERE deleted_at IS NULL`.

#### Conservación histórica y seguridad anti-SSRF
- **Sin borrado físico:** las conexiones con historial en `availability_blocks` o `calendar_sync_logs` usan baja lógica (`status = 'disabled'`, `deleted_at = now()`), conservando eventos históricos.
- **Protección de URLs y tokens:** `external_calendar_url` y `export_token_hash` nunca se exponen a `anon`, nunca se imprimen completos en logs (`last_sync_error` sanitizado) y solo son administrables por `owner`, `admin` y `manager`.
- **Prevención SSRF en Next.js (obligatoria al registrar y en cada sincronización, incluyendo protección contra DNS rebinding):**
  - Solo protocolo `https://` (rechazar `http://`, `file://`, credenciales embebidas inesperadas si no corresponden).
  - **Resolución DNS previa y pinneo de IP validada:** antes de abrir la conexión HTTP, el servidor resuelve el hostname y valida **todas** las IPs devueltas (IPv4 e IPv6), rechazando cualquier IP privada, loopback, link-local, reservada o de metadata cloud (`localhost`, `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`, etc.).
  - **Conexión efectiva sobre la IP validada:** el cliente HTTP debe conectarse directamente utilizando una IP previamente validada (evitando una segunda resolución DNS no controlada que pueda sufrir *DNS rebinding*), conservando el hostname original para la validación TLS, certificado y SNI (`Server Name Indication`).
  - **Redirecciones controladas:** si se permiten redirecciones HTTP, cada hop destino debe pasar nuevamente por el proceso completo de resolución, validación de IP y conexión segura fijada. Si no puede garantizarse esta protección en algún entorno o hop, la descarga debe rechazarse de inmediato.
  - **Límites de transporte y contenido:** timeout estricto de conexión/lectura (ej. `10 s`), tamaño máximo de payload (ej. `2 MB`) y `Content-Type` válido (`text/calendar` o `text/plain`).

---

### 3.3 Tabla: `calendar_sync_logs`

- **Propósito:** Registra cada ejecución de sincronización iCal (importación o exportación), sus contadores, duración, errores y estructura detallada de conflictos detectados.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la ejecución. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `calendar_connection_id` | `uuid` | NO | — | Conexión sincronizada. |
| `sync_type` | `text` | NO | `'import'` | Tipo de operación (`import`, `export`). |
| `status` | `text` | NO | `'running'` | Estado (`running`, `success`, `partial`, `error`). |
| `started_at` | `timestamptz` | NO | `now()` | Inicio de ejecución. |
| `completed_at` | `timestamptz` | SÍ | `NULL` | Finalización de ejecución. |
| `events_processed` | `integer` | NO | `0` | Total de eventos leídos del feed. |
| `events_created` | `integer` | NO | `0` | Bloqueos nuevos insertados. |
| `events_updated` | `integer` | NO | `0` | Bloqueos actualizados. |
| `events_released` | `integer` | NO | `0` | Bloqueos ausentes marcados como `released`. |
| `conflicts_detected` | `integer` | NO | `0` | Conflictos detectados en la ejecución. |
| `error_message` | `text` | SÍ | `NULL` | Error general resumido (sanitizado, sin URLs secretas). |
| `details` | `jsonb` | SÍ | `NULL` | Resumen estructurado de conflictos y métricas (sin PII). |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de registro. |

#### Claves foráneas, restricciones e índices
- **FK:** `(calendar_connection_id, organization_id)` → `calendar_connections(id, organization_id)` `ON DELETE RESTRICT`.
- **UNIQUE:** `uq_calendar_sync_logs_id_org`: `UNIQUE (id, organization_id)`.
- **Índice único parcial anti-concurrencia:** `idx_cal_sync_one_running`: `UNIQUE (calendar_connection_id) WHERE status = 'running'` (impide dos sincronizaciones simultáneas sobre una misma conexión).
- **CHECK:**
  - `chk_cal_sync_type`: `sync_type IN ('import', 'export')`
  - `chk_cal_sync_status`: `status IN ('running', 'success', 'partial', 'error')`
  - `chk_cal_sync_counters`: `events_processed >= 0 AND events_created >= 0 AND events_updated >= 0 AND events_released >= 0 AND conflicts_detected >= 0`
  - `chk_cal_sync_timestamps`: `(status = 'running' AND completed_at IS NULL) OR (status IN ('success', 'partial', 'error') AND completed_at IS NOT NULL AND completed_at >= started_at)`
  - `chk_cal_sync_details_is_object`: `details IS NULL OR jsonb_typeof(details) = 'object'`
- **Trigger de inmutabilidad de estado finalizado (`BEFORE UPDATE OF status`):** impide que un registro en `success`, `partial` o `error` regrese a `running`.
- **Índices:**
  - `(calendar_connection_id, started_at DESC)`
  - `(organization_id, started_at DESC)`
  - `(status, started_at DESC)`

#### Estructura JSONB de `details` (conflictos sin PII)
```json
{
  "feed_complete": true,
  "conflicts": [
    {
      "external_uid": "uid-externo-airbnb-123",
      "calendar_connection_id": "uuid",
      "unit_id": "uuid",
      "start_date": "2026-07-10",
      "end_date": "2026-07-14",
      "conflict_type": "booking_confirmed | booking_checked_in | manual_block | maintenance_block | external_ical_overlap",
      "related_entity_type": "booking | availability_block",
      "related_entity_id": "uuid",
      "detected_at": "2026-12-22T16:30:00Z"
    }
  ]
}
```
- **Regla de no bloqueo:** ante cualquiera de los cinco tipos de conflicto (`booking_confirmed`, `booking_checked_in`, `manual_block`, `maintenance_block`, `external_ical_overlap`), la sincronización continúa procesando el resto de los eventos del feed, registra `conflicts_detected` + `details.conflicts[]` con estado `partial` (o `success` si 0 conflictos) y emite un `IntegrationEvent` para notificar al anfitrión.

#### Recuperación automática de ejecuciones `running` abandonadas
- Cada ejecución `running` tiene un tiempo máximo de duración configurable en backend (ej. `5 minutos`).
- Si supera el límite sin finalizar por caída o timeout, un proceso programado (backend o n8n invocando a Next.js/PostgreSQL) identifica la ejecución como abandonada y la cierra mediante una operación transaccional controlada por PostgreSQL/Next.js:
  - Cambia `status = 'error'`, fija `completed_at = now()` y registra un `error_message` sanitizado indicando timeout o interrupción (sin secretos ni URLs privadas).
  - La operación es **idempotente y segura ante concurrencia** (bloquea la fila del log o exige `WHERE status = 'running'`) y respeta la inmutabilidad de registros ya finalizados.
  - Una vez cerrada la ejecución abandonada, `idx_cal_sync_one_running` queda libre para que una nueva sincronización comience normalmente.
  - **Regla crítica:** la recuperación automática **nunca** libera ni elimina bloqueos iCal existentes en `availability_blocks`.

#### Seguridad y políticas RLS de `calendar_sync_logs`
- **`SELECT`:** permitido únicamente a `authenticated` con membresía activa y rol `owner`, `admin` o `manager` perteneciente a la `organization_id` del registro. `housekeeping`, `maintenance` y `anon` no tienen acceso; ningún usuario puede consultar logs de otra organización.
- **`INSERT`:** denegado directamente para `anon` y `authenticated`; los logs se crean únicamente mediante operaciones backend controladas al iniciar una sincronización.
- **`UPDATE`:** denegado directamente para `anon` y `authenticated`; las actualizaciones de estado, contadores, errores y recuperación solo se ejecutan desde backend autorizado respetando transiciones e inmutabilidad de estados finalizados.
- **`DELETE`:** denegado para `anon` y `authenticated`; los logs se conservan como historial de auditoría según la política de retención.
- Las operaciones privilegiadas (`service_role`, estrictamente server-side) deben verificar siempre organización, conexión y contexto de ejecución sin sustituir las validaciones de pertenencia organizacional.

---

## 4. Flujos de sincronización y exportación iCal

### 4.1 Flujo de importación idempotente (n8n → Next.js → PostgreSQL)
1. **Orquestación:** n8n consulta conexiones vencidas (`next_sync_at <= now()`, `status = 'active'`) y llama al endpoint autenticado de Next.js (`/api/webhooks/n8n/sync-ical`).
2. **Inicio seguro:** Next.js verifica firma HMAC/token de n8n e inicia un registro `calendar_sync_logs` (`status = 'running'`, protegido contra concurrencia por `idx_cal_sync_one_running`).
3. **Descarga segura e integridad del feed (`feed_complete = true`):** Next.js valida la URL contra reglas anti-SSRF con pinneo de IP, descarga el `.ics` con timeout y límite de tamaño, y verifica de forma estricta la integridad antes de marcar `feed_complete = true`:
   - La descarga HTTP finalizó con éxito (`2xx`) sin truncamiento ni respuesta incompleta del servidor externo.
   - El tamaño está dentro de los límites permitidos y el contenido posee formato iCalendar válido con cabecera/cierre `BEGIN:VCALENDAR` / `END:VCALENDAR` íntegros.
   - Los componentes `VEVENT` se parsean sin errores estructurales que comprometan la integridad del conjunto, y los eventos procesados cuentan con `UID` y fechas válidas (ignorando PII no estándar).
   - **Tratamiento conservador de feeds vacíos:** un feed vacío (0 `VEVENT`) no se asume automáticamente válido para liberar bloqueos. Solo si se verifica una respuesta `200 OK` completa con `VCALENDAR` válido y estructura íntegra puede considerarse legítimamente vacío; ante cualquier duda, truncamiento o respuesta vacía inesperada, se registra error (`feed_complete = false`) y se conservan intactos los bloqueos previos.
   - **Fechas y zonas horarias (iCalendar):** se interpreta `TZID` conforme a RFC 5545, las fechas en UTC (`Z`) se convierten a la zona horaria de la propiedad/organización (`organizations.timezone`), los eventos de día completo (`VALUE=DATE`) se leen como fechas calendario sin desplazamiento horario, y `DTEND` en eventos de día completo se interpreta como fecha final exclusiva (`[start_date, end_date)`), normalizándose de forma consistente antes de persistir en `availability_blocks`.
4. **Procesamiento transaccional en PostgreSQL (`FOR UPDATE` sobre `units`):**
   - Por cada evento válido, realiza upsert idempotente en `availability_blocks` por `(calendar_connection_id, external_uid)`.
   - Si el evento solapa con una reserva `confirmed`/`checked_in` o bloqueo `manual`/`maintenance` existente, **no sobrescribe la reserva ni el bloqueo interno**, registra el conflicto en `details.conflicts[]` y continúa.
   - **Sincronizaciones fallidas o recuperadas:** si la descarga, validación o parseo fallaron antes de completarse (`feed_complete = false`), o si la ejecución fue recuperada por timeout, **no** se liberan bloqueos previos; el log cierra en `error`.
   - **Liberación (regla obligatoria):** los eventos ausentes solo pueden marcarse como `status = 'released'`, `released_at = now()` después de una descarga, validación de integridad, parseo y procesamiento íntegros del feed (`feed_complete = true`). Ningún error de validación puede provocar liberaciones.
5. **Cierre:** se actualiza `calendar_connections` (`last_sync_at`, `next_sync_at`, `last_sync_status`, `last_sync_error`) y se cierra `calendar_sync_logs` (`success` o `partial`).

### 4.2 Exportación iCal privada
- Endpoint `GET /api/ical/[token].ics` en Next.js:
  - Calcula `SHA-256(token)` y busca la conexión `export` activa (`status = 'active'`, `deleted_at IS NULL`).
  - Consulta en PostgreSQL reservas de la `unit_id` en estado `confirmed` y `checked_in`, más `availability_blocks` activos de origen interno (`manual`, `maintenance`, `other` interno) para evitar bucles de re-exportación innecesarios.
  - Genera un `VCALENDAR` válido con `UID` estables por entidad (`booking-<id>@pms`, `block-<id>@pms`), `DTSTART;VALUE=DATE`, `DTEND;VALUE=DATE` y `SUMMARY` genérico (`Reserved` / `Blocked`), **excluyendo `pending`, nombres, teléfonos, emails, importes y notas internas**.
  - La rotación del `export_token_hash` invalida inmediatamente la URL anterior.

---

## 5. Operaciones y funciones requeridas (14 operaciones)

| # | Operación | Actor | Responsabilidad y validaciones |
| :---: | :--- | :--- | :--- |
| **1** | **Crear regla tarifaria** | `authenticated` (`owner`/`admin`/`manager`) | Valida Zod, membresía activa, FK compuesta a unidad, moneda igual a `units.currency`, fechas y `days_of_week` sin duplicados; advierte si solapa con igual `priority`. |
| **2** | **Modificar regla tarifaria** | `authenticated` (`owner`/`admin`/`manager`) | Actualiza la regla validando integridad y sin afectar reservas ya creadas (`bookings` conserva snapshots). |
| **3** | **Desactivar regla tarifaria** | `authenticated` (`owner`/`admin`/`manager`) | Marca `is_active = false` conservando trazabilidad histórica. |
| **4** | **Consultar tarifa aplicable** | `anon` (vía RPC) / `authenticated` | Calcula noche a noche la tarifa aplicable según vigencia, día de semana y mayor `priority` (con fallback a `units.base_nightly_rate`), detectando ambigüedad en empates de `priority`. |
| **5** | **Crear conexión iCal** | `authenticated` (`owner`/`admin`/`manager`) | Valida URL anti-SSRF (si `import`) o genera token 256 bits + hash SHA-256 (si `export`), verifica no duplicar URL activa en la unidad. |
| **6** | **Pausar o reactivar conexión** | `authenticated` (`owner`/`admin`/`manager`) | Cambia `status` entre `active` y `paused` recalculando `next_sync_at` al reactivar, sin perder historial. |
| **7** | **Desactivar conexión** | `authenticated` (`owner`/`admin`/`manager`) | Baja lógica (`status = 'disabled'`, `deleted_at = now()`); opcionalmente libera bloqueos `ical` activos futuros según confirmación del usuario, conservando logs históricos. |
| **8** | **Iniciar sincronización** | n8n → Next.js | Crea `calendar_sync_logs` (`running`) garantizando exclusión mutua por conexión (`idx_cal_sync_one_running`). |
| **9** | **Procesar eventos importados** | Next.js → PostgreSQL RPC | Bloquea `units` (`FOR UPDATE`), realiza upsert idempotente en `availability_blocks` por `(calendar_connection_id, external_uid)`. |
| **10** | **Registrar conflictos** | Next.js → PostgreSQL RPC | Registra en `calendar_sync_logs.details` los solapamientos con reservas/bloqueos internos sin abortar el lote y emite `IntegrationEvent`. |
| **11** | **Liberar eventos desaparecidos** | Next.js → PostgreSQL RPC | Solo tras descarga y parseo completos; marca `released` los eventos ausentes del feed. |
| **12** | **Consultar historial de sincronización** | `authenticated` (`owner`/`admin`/`manager`) | Lista ejecuciones, contadores, errores resumidos y conflictos de `calendar_sync_logs` filtrados por `organization_id`. |
| **13** | **Generar exportación iCal** | Plataforma externa (con token) | Endpoint server-side valida `SHA-256(token)` y emite `.ics` solo con fechas ocupadas (`confirmed`, `checked_in`, bloqueos internos) sin PII. |
| **14** | **Rotar token de exportación** | `authenticated` (`owner`/`admin`/`manager`) | Genera nuevo token aleatorio de 256 bits, reemplaza `export_token_hash` atómicamente invalidando el enlace anterior y devuelve el nuevo enlace una única vez. |

---

## 6. Compatibilidad entre bloques y criterios de aceptación

- **Bloque A:** usa `organizations`, `organization_memberships` y respeta `organizations.timezone` en la programación de ventanas iCal y fechas locales.
- **Bloque B:** referencia `properties(id, organization_id)`, `units(id, organization_id)` y `units(id, property_id)`; utiliza `units.base_nightly_rate` y `units.currency` como respaldo cuando no hay regla tarifaria.
- **Bloque C:** satisface el requisito estricto del Bloque C definiendo `UNIQUE (id, organization_id)` y `UNIQUE (id, unit_id)` en `calendar_connections` con baja lógica (`ON DELETE RESTRICT`); escribe eventos importados en `availability_blocks` y lee `bookings` (`confirmed`, `checked_in`) para detección de conflictos y exportación `.ics`.
- **Bloques E y F (preparado):** `operational_tasks` (Bloque E) podrá consultar disponibilidad sin permisos sobre `calendar_connections`; `calendar_sync_logs` expone `UNIQUE (id, organization_id)` y los conflictos/errores generarán `integration_events` y `audit_logs` (Bloque F).

### Checklist de criterios de aceptación
- [x] Las tres tablas (`unit_rate_rules`, `calendar_connections`, `calendar_sync_logs`) especificadas íntegramente.
- [x] Compatibilidad verificada con Bloques A, B y C (incluidas claves candidatas para `availability_blocks`).
- [x] Resolución determinista de tarifas con detección de ambigüedad por empate de prioridad.
- [x] Sincronización iCal idempotente, tolerante a fallos parciales, con liberación segura y registro no bloqueante de conflictos.
- [x] Exportación iCal privada con rotación de token y cero exposición de PII o importes.
- [x] Medidas anti-SSRF y aislamiento multi-tenant/RLS estrictos.

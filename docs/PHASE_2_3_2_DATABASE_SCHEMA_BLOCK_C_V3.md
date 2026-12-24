# FASE 2.3.2 — BLOQUE C (V3): Huéspedes, Reservas, Disponibilidad y Acceso

**Proyecto:** PMS SaaS multi-tenant para gestión de alojamientos turísticos (`pms-rental-airbnb`)  
**Referencias obligatorias:** `docs/ARCHITECTURE.md` (Fase 2.2), `docs/PHASE_2_3_1_ENTITIES_RELATIONSHIPS.md` (Fase 2.3.1) y `docs/PHASE_2_3_2_DATABASE_SCHEMA.md` (Bloques A y B aprobados).  
**Estado:** Versión 3 consolidada del Bloque C, lista para revisión técnica final. No incluye SQL ejecutable, migraciones ni modificaciones de código.

---

## 1. Tabla: `guests`

### 1.1 Propósito y responsabilidad
Almacena el directorio CRM privado de huéspedes perteneciente a cada organización (`organization_id`). Permite reutilizar el perfil de un huésped recurrente en múltiples reservas a lo largo del tiempo, separando los datos vivos del CRM de los datos históricos congelados (*snapshot*) en cada reserva de `bookings`.

### 1.2 Clave primaria
- `id` (`uuid`, generada con `gen_random_uuid()`).

### 1.3 Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del huésped. |
| `organization_id` | `uuid` | NO | — | Organización propietaria del registro CRM. |
| `full_name` | `text` | NO | — | Nombre completo del huésped. |
| `email` | `text` | SÍ | `NULL` | Correo normalizado en minúsculas (opcional para acompañantes o reservas sin email). |
| `phone` | `text` | SÍ | `NULL` | Teléfono original ingresado para visualización. |
| `phone_normalized` | `text` | SÍ | `NULL` | Teléfono normalizado en formato E.164 (ej. `+5491112345678`) para búsqueda y detección de duplicados. |
| `document_type` | `text` | SÍ | `NULL` | Tipo de documento (`dni`, `passport`, `cuit`, `id_card`, `other`). |
| `document_number` | `text` | SÍ | `NULL` | Número de documento (opcional, para check-in). |
| `country_code` | `text` | SÍ | `NULL` | Código de país ISO 3166-1 alpha-2 (2 letras mayúsculas, ej. `AR`, `BR`, `US`). |
| `preferred_language` | `text` | NO | `'es'` | Idioma preferido del huésped (`es`, `en`, `pt`). |
| `notes` | `text` | SÍ | `NULL` | Notas internas del anfitrión (no visibles para el huésped). |
| `status` | `text` | NO | `'active'` | Estado del registro (`active`, `archived`, `anonymized`). |
| `anonymized_at` | `timestamptz` | SÍ | `NULL` | Marca temporal de anonimización por privacidad/GDPR. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de alta. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |
| `deleted_at` | `timestamptz` | SÍ | `NULL` | Marca de baja lógica (`archived`). |

### 1.4 Claves foráneas y `ON DELETE`
- `organization_id` → `organizations(id)` `ON DELETE RESTRICT`.

### 1.5 Restricciones `UNIQUE`, `CHECK` y validaciones
- **Restricciones UNIQUE:**
  - `uq_guests_id_org`: `UNIQUE (id, organization_id)` (soporta FK compuesta desde `booking_guests`).
  - **Contactos compartidos permitidos:** no se imponen índices `UNIQUE` sobre `email` ni `phone_normalized`, permitiendo que dos huéspedes distintos (ej. pareja o familia) compartan correo o teléfono.
- **Restricciones CHECK:**
  - `chk_guests_full_name_non_blank`: `char_length(trim(full_name)) > 0`
  - `chk_guests_email_normalized`: `email IS NULL OR (email = lower(trim(email)) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')`
  - `chk_guests_phone_e164`: `phone_normalized IS NULL OR phone_normalized ~ '^\+[1-9][0-9]{6,14}$'`
  - `chk_guests_document_type`: `document_type IS NULL OR document_type IN ('dni', 'passport', 'cuit', 'id_card', 'other')`
  - `chk_guests_country_code`: `country_code IS NULL OR country_code ~ '^[A-Z]{2}$'`
  - `chk_guests_language`: `preferred_language IN ('es', 'en', 'pt')`
  - `chk_guests_status`: `status IN ('active', 'archived', 'anonymized')`
  - `chk_guests_status_coherence`:
    - `active`: `deleted_at IS NULL AND anonymized_at IS NULL`
    - `archived`: `deleted_at IS NOT NULL AND anonymized_at IS NULL`
    - `anonymized`: `anonymized_at IS NOT NULL AND email IS NULL AND phone IS NULL AND phone_normalized IS NULL AND document_type IS NULL AND document_number IS NULL AND notes IS NULL`

### 1.6 Índices y detección de posibles duplicados
- `idx_guests_org_email` (no único) sobre `(organization_id, lower(email))` `WHERE email IS NOT NULL AND status = 'active'`.
- `idx_guests_org_phone` (no único) sobre `(organization_id, phone_normalized)` `WHERE phone_normalized IS NOT NULL AND status = 'active'`.
- `idx_guests_org_name` sobre `(organization_id, full_name)` `WHERE status = 'active'`.
- **Detección sin fusión automática:** antes de crear un huésped nuevo, el backend consulta `idx_guests_org_email` e `idx_guests_org_phone` dentro de `organization_id`. Si hay coincidencias, advierte al operador para que decida reutilizar el perfil existente o confirmar un alta separada (nunca fusiona perfiles automáticamente).

### 1.7 Relaciones con otras entidades
- `N:1` con `organizations`.
- `N:M` con `bookings` mediante `booking_guests`.

### 1.8 Borrado lógico, conservación histórica y anonimización
- Sin borrado físico cuando existan estadías asociadas (`booking_guests` usa `ON DELETE RESTRICT`).
- Al anonimizar por GDPR/privacidad, se limpian `email`, `phone`, `phone_normalized`, `document_type`, `document_number` y `notes` a `NULL`, se reemplaza `full_name = 'Huésped anonimizado'` y se fija `status = 'anonymized'`, `anonymized_at = now()`, manteniendo intactas las relaciones históricas en `booking_guests` y `bookings`.

### 1.9 Seguridad y RLS
- `anon`: acceso totalmente denegado.
- `authenticated`:
  - `SELECT` / `INSERT` / `UPDATE` permitidos únicamente a miembros activos de `organization_id` con rol `owner`, `admin` o `manager` (vía `app_private.has_active_org_role`).
  - `housekeeping` y `maintenance`: sin acceso a `guests`.

---

## 2. Tabla: `bookings`

### 2.1 Propósito y responsabilidad
Representa cada solicitud de reserva o estadía (directa o externa) sobre una `Unit` concreta. Almacena canal de origen, referencia externa, ciclo de vida, fechas, *snapshots* económicos y de contacto, expiración a 48 h de solicitudes directas `pending`, y registro real de check-in/check-out.

### 2.2 Clave primaria
- `id` (`uuid`, generada con `gen_random_uuid()`).

### 2.3 Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la reserva. |
| `organization_id` | `uuid` | NO | — | Organización administradora. |
| `property_id` | `uuid` | NO | — | Propiedad a la que pertenece la unidad. |
| `unit_id` | `uuid` | NO | — | Unidad reservada. |
| `source` | `text` | NO | `'direct'` | Canal de origen (`direct`, `airbnb`, `booking`, `manual`, `other`). |
| `external_reference` | `text` | SÍ | `NULL` | Código de reserva en canal externo (si aplica). |
| `status` | `text` | NO | `'pending'` | Estado (`pending`, `confirmed`, `checked_in`, `checked_out`, `cancelled`, `expired`). |
| `check_in_date` | `date` | NO | — | Fecha de ingreso (inclusive). |
| `check_out_date` | `date` | NO | — | Fecha de salida (exclusiva en `[check_in_date, check_out_date)`). |
| `nights_count` | `integer` | NO | — | Cantidad de noches (`check_out_date - check_in_date`). |
| `guests_count` | `smallint` | NO | `1` | Cantidad total de personas de la reserva. |
| `currency` | `text` | NO | `'USD'` | Moneda ISO 4217 (3 letras mayúsculas). |
| `nightly_rate_snapshot` | `numeric(10,2)` | SÍ | `NULL` | Tarifa promedio por noche congelada al reservar (`NULL` si externa sin dato). |
| `subtotal_amount` | `numeric(10,2)` | SÍ | `NULL` | Subtotal por noches congelado. |
| `cleaning_fee_snapshot` | `numeric(10,2)` | NO | `0.00` | Tarifa de limpieza congelada al reservar. |
| `total_amount` | `numeric(10,2)` | SÍ | `NULL` | Total estimado/acordado congelado. |
| `payment_status` | `text` | NO | `'unpaid'` | Estado de cobro offline (`unpaid`, `partial`, `paid`, `refunded`, `not_applicable`). |
| `payment_method_note` | `text` | SÍ | `NULL` | Detalle libre de pago offline (WhatsApp, transferencia, efectivo, etc.). |
| `contact_name` | `text` | NO | — | Nombre de contacto capturado en la reserva (snapshot histórico). |
| `contact_email` | `text` | SÍ | `NULL` | Email de contacto capturado en la reserva (snapshot). |
| `contact_phone` | `text` | SÍ | `NULL` | Teléfono de contacto capturado en la reserva (snapshot). |
| `guest_notes` | `text` | SÍ | `NULL` | Mensaje o pedido del huésped al solicitar reserva. |
| `internal_notes` | `text` | SÍ | `NULL` | Notas privadas del anfitrión. |
| `expires_at` | `timestamptz` | SÍ | `NULL` | Vencimiento a las 48 h cuando `source = 'direct'` y `status = 'pending'`. |
| `confirmed_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora de confirmación manual. |
| `confirmed_by_membership_id` | `uuid` | SÍ | `NULL` | Membresía de la organización que confirmó la reserva. |
| `checked_in_at` | `timestamptz` | SÍ | `NULL` | Registro real de check-in. |
| `checked_out_at` | `timestamptz` | SÍ | `NULL` | Registro real de check-out. |
| `cancelled_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora de cancelación. |
| `cancellation_reason` | `text` | SÍ | `NULL` | Motivo de cancelación. |
| `expired_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora efectiva en que expiró la solicitud `pending`. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

### 2.4 Claves foráneas y `ON DELETE`
- `organization_id` → `organizations(id)` `ON DELETE RESTRICT`.
- `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`.
- `(unit_id, organization_id)` → `units(id, organization_id)` `ON DELETE RESTRICT`.
- `(unit_id, property_id)` → `units(id, property_id)` `ON DELETE RESTRICT`.
- `(confirmed_by_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE SET NULL (confirmed_by_membership_id)` (PG 15+, impide confirmar desde otra organización).

### 2.5 Restricciones `UNIQUE`, `CHECK` y exclusión de solapamientos
- **Restricciones UNIQUE:**
  - `uq_bookings_id_org`: `UNIQUE (id, organization_id)` (para `booking_guests`, `guest_access_tokens`, y futuros `operational_tasks`, `incidents`, `concierge_conversations`).
  - `uq_bookings_id_property`: `UNIQUE (id, property_id)` (mantiene compatibilidad exigida por `property_reviews` en el Bloque B).
  - `uq_bookings_id_unit`: `UNIQUE (id, unit_id)` (candidata para coherencia de `operational_tasks` e `incidents` en el Bloque E).
  - Índice único parcial `idx_bookings_external_ref_unique`: `UNIQUE (organization_id, source, external_reference) WHERE external_reference IS NOT NULL`.
- **Restricciones CHECK:**
  - `chk_bookings_source`: `source IN ('direct', 'airbnb', 'booking', 'manual', 'other')`
  - `chk_bookings_status`: `status IN ('pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'expired')`
  - `chk_bookings_dates`: `check_out_date > check_in_date AND nights_count = (check_out_date - check_in_date)`
  - `chk_bookings_guests_count`: `guests_count >= 1`
  - `chk_bookings_currency`: `currency ~ '^[A-Z]{3}$'`
  - `chk_bookings_amounts`: `(nightly_rate_snapshot IS NULL OR nightly_rate_snapshot >= 0) AND (subtotal_amount IS NULL OR subtotal_amount >= 0) AND cleaning_fee_snapshot >= 0 AND (total_amount IS NULL OR total_amount >= 0)`
  - `chk_bookings_payment_status`: `payment_status IN ('unpaid', 'partial', 'paid', 'refunded', 'not_applicable')`
  - `chk_bookings_contact_name`: `char_length(trim(contact_name)) > 0`
  - `chk_bookings_pending_expiration`: `(source = 'direct' AND status = 'pending' AND expires_at IS NOT NULL) OR (source <> 'direct' OR status <> 'pending')`
  - `chk_bookings_status_timestamps`:
    - `pending`: `confirmed_at IS NULL AND checked_in_at IS NULL AND checked_out_at IS NULL AND cancelled_at IS NULL AND expired_at IS NULL`
    - `confirmed`: `confirmed_at IS NOT NULL AND checked_in_at IS NULL AND checked_out_at IS NULL AND cancelled_at IS NULL AND expired_at IS NULL`
    - `checked_in`: `confirmed_at IS NOT NULL AND checked_in_at IS NOT NULL AND checked_out_at IS NULL AND cancelled_at IS NULL AND expired_at IS NULL`
    - `checked_out`: `confirmed_at IS NOT NULL AND checked_in_at IS NOT NULL AND checked_out_at IS NOT NULL AND cancelled_at IS NULL AND expired_at IS NULL`
    - `cancelled`: `cancelled_at IS NOT NULL AND expired_at IS NULL`
    - `expired`: `expired_at IS NOT NULL AND confirmed_at IS NULL AND checked_in_at IS NULL AND checked_out_at IS NULL AND cancelled_at IS NULL`
- **Exclusión de solapamientos (GiST + `btree_gist`):**
  - `excl_bookings_no_overlap`: `EXCLUDE USING gist (unit_id WITH =, daterange(check_in_date, check_out_date, '[)') WITH &&) WHERE (status IN ('confirmed', 'checked_in'))`.
  - Permite múltiples `pending` sin bloquear fechas, e impide a nivel de motor dos estadías `confirmed`/`checked_in` superpuestas en la misma unidad (admitiendo check-out y check-in el mismo día).

### 2.6 Índices
- `excl_bookings_no_overlap` (GiST sobre `(unit_id, daterange)` `WHERE status IN ('confirmed', 'checked_in')`).
- `idx_bookings_org_dates` sobre `(organization_id, check_in_date, check_out_date)` `WHERE status IN ('pending', 'confirmed', 'checked_in')`.
- `idx_bookings_pending_expires` sobre `(expires_at)` `WHERE status = 'pending'`.
- `idx_bookings_unit_status` sobre `(unit_id, status, check_in_date)`.
- `idx_bookings_confirmed_by` sobre `(confirmed_by_membership_id)` `WHERE confirmed_by_membership_id IS NOT NULL`.

### 2.7 Relaciones
- `N:1` con `organizations`, `properties`, `units` y `organization_memberships` (`confirmed_by_membership_id`).
- `N:M` con `guests` vía `booking_guests`.
- `1:N` con `guest_access_tokens` (y futuros `operational_tasks`, `incidents`, `concierge_conversations`).
- `1:1` opcional con `property_reviews`.

### 2.8 Transiciones de estado, expiración a 48 h y conservación
- **Sin borrado físico**: las reservas canceladas o vencidas conservan historial (`cancelled`, `expired`).
- **Transiciones permitidas (trigger `BEFORE UPDATE OF status` + RPCs):**
  - `pending` → `confirmed` | `cancelled` | `expired`
  - `confirmed` → `checked_in` | `cancelled`
  - `checked_in` → `checked_out`
  - `checked_out`, `cancelled`, `expired` → estados finales inmutables.
- **Expiración dual (sin depender de n8n):** las solicitudes directas `pending` nacen con `expires_at = created_at + interval '48 hours'`. Si vencen, `pg_cron` las pasa a `expired` (`expired_at = now()`); además, si se intenta confirmar antes del barrido y `expires_at <= now()`, la RPC las pasa a `expired` y rechaza la confirmación.

### 2.9 Seguridad y RLS
- `anon`: **sin acceso directo** (`SELECT`/`INSERT`/`UPDATE`/`DELETE` revocados). La disponibilidad pública se consulta vía RPC `SECURITY DEFINER` que retorna solo rangos `[check_in_date, check_out_date)` ocupados sin PII; las solicitudes directas se crean desde Route Handler server-side vía RPC controlada.
- `authenticated`:
  - `SELECT` permitido por RLS a `owner`, `admin` y `manager` de `organization_id` (para `housekeeping`/`maintenance` sin acceso financiero ni PII completa; acceden vía `operational_tasks`).
  - **`INSERT` / `UPDATE` / `DELETE` directos revocados** a `authenticated` para impedir que clientes evadan el bloqueo `FOR UPDATE` sobre `units` y las validaciones de estado/capacidad; todas las escrituras pasan obligatoriamente por funciones RPC transaccionales.

---

## 3. Tabla: `booking_guests`

### 3.1 Propósito y responsabilidad
Tabla puente N:M entre `bookings` y `guests` que asocia obligatoriamente a un huésped principal (`is_primary = true`) y opcionalmente a acompañantes, manteniendo integridad multi-tenant y coherencia con `bookings.guests_count`.

### 3.2 Clave primaria
- `id` (`uuid`, generada con `gen_random_uuid()`).

### 3.3 Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del vínculo. |
| `organization_id` | `uuid` | NO | — | Organización (para FKs compuestas). |
| `booking_id` | `uuid` | NO | — | Reserva asociada. |
| `guest_id` | `uuid` | NO | — | Huésped asociado. |
| `is_primary` | `boolean` | NO | `false` | Indica si es el huésped principal de la reserva. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de asociación. |

### 3.4 Claves foráneas y `ON DELETE`
- `(booking_id, organization_id)` → `bookings(id, organization_id)` `ON DELETE CASCADE`
- `(guest_id, organization_id)` → `guests(id, organization_id)` `ON DELETE RESTRICT`

### 3.5 Restricciones `UNIQUE`, `CHECK` y garantía de exactamente un huésped principal
- `uq_booking_guests_pair`: `UNIQUE (booking_id, guest_id)`.
- **Máximo un titular:** índice único parcial `idx_booking_guests_one_primary`: `UNIQUE (booking_id) WHERE is_primary = true`.
- **Mínimo un titular (exactamente uno al finalizar la transacción):**
  - El índice único parcial solo garantiza *como máximo uno*, no *como mínimo uno*. Para garantizar ambos extremos:
    1. **Creación atómica:** toda reserva se crea junto con su fila `booking_guests (is_primary = true)` en la misma transacción/RPC.
    2. **Triggers de restricción diferida (`CONSTRAINT TRIGGER DEFERRABLE INITIALLY DEFERRED`):**
       - En `bookings` (`AFTER INSERT`): verifica al `COMMIT` que exista `COUNT(*) = 1` en `booking_guests` con `booking_id = NEW.id AND is_primary = true`. Impide crear una reserva sin titular.
       - En `booking_guests` (`AFTER UPDATE OR DELETE`): verifica al `COMMIT` que la `booking_id` afectada (si aún existe en `bookings`) siga teniendo `COUNT(*) = 1` con `is_primary = true`. Impide eliminar o desmarcar al único titular.
    3. **Validación al confirmar:** la RPC de confirmación vuelve a verificar la existencia de exactamente un titular antes de pasar a `confirmed`.
    4. **Cambio de titular seguro y concurrente:** una RPC dedicada `change_primary_booking_guest` adquiere `SELECT 1 FROM public.bookings WHERE id = p_booking_id FOR UPDATE` (serializando cambios simultáneos sobre el titular), desmarca el titular actual y marca o inserta el nuevo dentro de la misma transacción, cumpliendo la restricción diferida al `COMMIT`.
- **Sincronización con `bookings.guests_count`:** las RPCs de acompañantes (y trigger de validación) verifican que `COUNT(booking_guests) <= units.max_guests`; si al agregar un acompañante el conteo supera `bookings.guests_count`, actualizan `bookings.guests_count` dentro de la misma transacción (sin exceder `units.max_guests`).

### 3.6–3.9 Índices, conservación y RLS
- `idx_booking_guests_guest` sobre `(guest_id)`.
- RLS: `anon` sin acceso; `authenticated` lectura para `owner`, `admin`, `manager` de `organization_id` y escrituras canalizadas mediante RPCs controladas.

---

## 4. Tabla: `availability_blocks`

### 4.1 Propósito y responsabilidad
Gestiona bloqueos de fechas sobre una `Unit` que no constituyen reservas comerciales: bloqueos manuales, mantenimiento y eventos importados desde feeds **iCal** externos.

### 4.2 Clave primaria
- `id` (`uuid`, generada con `gen_random_uuid()`).

### 4.3 Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del bloqueo. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `property_id` | `uuid` | NO | — | Propiedad correspondiente. |
| `unit_id` | `uuid` | NO | — | Unidad bloqueada. |
| `block_type` | `text` | NO | `'manual'` | Tipo (`manual`, `maintenance`, `ical`, `other`). |
| `source` | `text` | NO | `'manual'` | Origen (`manual`, `airbnb_ical`, `booking_ical`, `other_ical`). |
| `status` | `text` | NO | `'active'` | Estado (`active`, `released`). |
| `start_date` | `date` | NO | — | Fecha de inicio (inclusive). |
| `end_date` | `date` | NO | — | Fecha de fin (exclusiva en `[start_date, end_date)`). |
| `calendar_connection_id` | `uuid` | SÍ | `NULL` | Conexión iCal origen (Bloque D; `NULL` en bloqueos manuales/mantenimiento). |
| `external_uid` | `text` | SÍ | `NULL` | `UID` del evento iCal para upsert idempotente. |
| `summary` | `text` | SÍ | `NULL` | Motivo o `SUMMARY` del evento iCal. |
| `created_by_membership_id` | `uuid` | SÍ | `NULL` | Membresía de la organización que creó el bloqueo manual/mantenimiento (`NULL` si es iCal). |
| `released_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora de liberación del bloqueo. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

### 4.4 Claves foráneas y `ON DELETE`
- `organization_id` → `organizations(id)` `ON DELETE RESTRICT`.
- `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`.
- `(unit_id, organization_id)` → `units(id, organization_id)` `ON DELETE RESTRICT`.
- `(unit_id, property_id)` → `units(id, property_id)` `ON DELETE RESTRICT`.
- **Integridad multi-tenant y por unidad de `calendar_connection_id` (Bloque D):**
  - En el modelo aprobado (Fase 2.3.1), cada `calendar_connection` pertenece a una `Unit` y a una `Organization`.
  - `(calendar_connection_id, organization_id)` → `calendar_connections(id, organization_id)` `ON DELETE RESTRICT`
  - `(calendar_connection_id, unit_id)` → `calendar_connections(id, unit_id)` `ON DELETE RESTRICT`
  *(Garantiza en motor que la conexión pertenezca a la misma organización y a la misma unidad; usa `ON DELETE RESTRICT` porque las conexiones en Bloque D usan baja lógica/desactivación y así nunca dejan un bloqueo `ical` con `calendar_connection_id = NULL`).*
- `(created_by_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE SET NULL (created_by_membership_id)` (PG 15+).

### 4.5 Restricciones `UNIQUE`, `CHECK` y exclusión
- Índice único parcial `idx_avail_blocks_ical_uid`: `UNIQUE (calendar_connection_id, external_uid) WHERE calendar_connection_id IS NOT NULL AND external_uid IS NOT NULL AND status = 'active'`.
- `chk_avail_blocks_type`: `block_type IN ('manual', 'maintenance', 'ical', 'other')`
- `chk_avail_blocks_source`: `source IN ('manual', 'airbnb_ical', 'booking_ical', 'other_ical')`
- `chk_avail_blocks_status`: `status IN ('active', 'released')`
- `chk_avail_blocks_dates`: `end_date > start_date`
- `chk_avail_blocks_status_released`: `(status = 'released' AND released_at IS NOT NULL) OR (status = 'active' AND released_at IS NULL)`
- `chk_avail_blocks_type_source_coherence`:
  - `manual` → `source = 'manual' AND calendar_connection_id IS NULL`
  - `maintenance` → `source = 'manual' AND calendar_connection_id IS NULL`
  - `ical` → `source IN ('airbnb_ical', 'booking_ical', 'other_ical') AND calendar_connection_id IS NOT NULL`
  - `other` → `(source = 'manual' AND calendar_connection_id IS NULL) OR (source = 'other_ical' AND calendar_connection_id IS NOT NULL)`
- `excl_avail_blocks_no_overlap`: `EXCLUDE USING gist (unit_id WITH =, daterange(start_date, end_date, '[)') WITH &&) WHERE (status = 'active' AND block_type IN ('manual', 'maintenance'))`.

### 4.6 Índices, sincronización iCal y concurrencia
- `idx_avail_blocks_unit_active` sobre `(unit_id, start_date, end_date)` `WHERE status = 'active'`.
- `idx_avail_blocks_created_by` sobre `(created_by_membership_id)` `WHERE created_by_membership_id IS NOT NULL`.
- **Sincronización iCal controlada en PostgreSQL:**
  - Bloquea `SELECT 1 FROM public.units WHERE id = p_unit_id FOR UPDATE`.
  - Upsert idempotente por `(calendar_connection_id, external_uid)`: si el evento cambia de fechas o `summary`, actualiza la fila; si desaparece en una sincronización completa exitosa, pasa a `status = 'released'`, `released_at = now()` conservando el historial.
  - Si un evento iCal nuevo/actualizado solapa con una reserva `confirmed`/`checked_in` en `bookings`, **no aborta el lote**: registra el conflicto en `calendar_sync_logs` (Bloque D) y emite `IntegrationEvent` para alertar al anfitrión.

### 4.7–4.9 Conservación, RLS y permisos
- Baja lógica mediante `status = 'released'` y `released_at = now()`.
- `anon`: sin acceso directo.
- `authenticated`: `SELECT` para `owner`, `admin`, `manager` de `organization_id` (y lectura acotada para `housekeeping`/`maintenance` sobre bloqueos de mantenimiento si aplica vía `operational_tasks`); **`INSERT`/`UPDATE`/`DELETE` directos revocados**, canalizados por RPCs transaccionales con `FOR UPDATE` sobre `units`.

---

## 5. Tabla: `guest_access_tokens`

### 5.1 Propósito y responsabilidad
Gestiona los enlaces únicos sin contraseña (`/p/[slug]/booking/[token]`) para que el huésped acceda exclusivamente a su reserva y al Conserje IA contextual. Nunca almacena el token original en texto plano.

### 5.2 Clave primaria
- `id` (`uuid`, generada con `gen_random_uuid()`).

### 5.3 Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del token. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `booking_id` | `uuid` | NO | — | Reserva única a la que da acceso. |
| `token_hash` | `text` | NO | — | Hash SHA-256 del token aleatorio criptográfico (256 bits). |
| `token_prefix` | `text` | NO | — | Primeros 8 caracteres del identificador/hash para soporte sin exponer el secreto. |
| `status` | `text` | NO | `'active'` | Estado (`active`, `revoked`, `expired`). |
| `expires_at` | `timestamptz` | NO | — | Fecha/hora límite de vigencia (`check_out_date + interval '7 days'` en timezone de la propiedad/organización). |
| `expired_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora efectiva en que el registro pasó al estado `expired`. |
| `revoked_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora de revocación manual, por rotación o por cancelación/expiración de reserva. |
| `revoked_by_membership_id` | `uuid` | SÍ | `NULL` | Membresía que revocó manualmente el token (`NULL` si fue revocación automática del sistema). |
| `last_used_at` | `timestamptz` | SÍ | `NULL` | Último acceso validado. |
| `use_count` | `integer` | NO | `0` | Contador de accesos validados. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de emisión. |

### 5.4 Claves foráneas y `ON DELETE`
- `(booking_id, organization_id)` → `bookings(id, organization_id)` `ON DELETE CASCADE`.
- `(revoked_by_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE SET NULL (revoked_by_membership_id)` (PG 15+).

### 5.5 Restricciones `UNIQUE` y `CHECK`
- `uq_guest_access_tokens_hash`: `UNIQUE (token_hash)`.
- Índice único parcial `idx_guest_tokens_one_active_per_booking`: `UNIQUE (booking_id) WHERE status = 'active'`.
- `chk_guest_tokens_status`: `status IN ('active', 'revoked', 'expired')`
- `chk_guest_tokens_hash_format`: `token_hash ~ '^[a-f0-9]{64}$'`
- `chk_guest_tokens_status_timestamps`:
  - `active`: `revoked_at IS NULL AND expired_at IS NULL`
  - `revoked`: `revoked_at IS NOT NULL AND expired_at IS NULL`
  - `expired`: `expired_at IS NOT NULL AND revoked_at IS NULL`
- `chk_guest_tokens_use_count`: `use_count >= 0`

### 5.6–5.9 Ciclo de vida, cálculo de vencimiento y RLS
- `idx_guest_tokens_booking` sobre `(booking_id, created_at DESC)`.
- `idx_guest_tokens_expires` sobre `(expires_at)` `WHERE status = 'active'`.
- **Emisión:** solo cuando `bookings.status IN ('confirmed', 'checked_in', 'checked_out')`; prohibido emitir para `pending`, `cancelled` o `expired`.
- **Cálculo de `expires_at` con zona horaria:** `booking.check_out_date` es una fecha local de la propiedad. Por defecto `expires_at` se calcula en PostgreSQL como `((booking.check_out_date + interval '7 days' + time '23:59:59')::timestamp AT TIME ZONE org.timezone)` (usando `organizations.timezone` del Bloque A; parametrizable si en el futuro `properties` agrega override de timezone), evitando desfasajes UTC entre servidor, huésped y BD.
- **Expiración efectiva (`expired_at`):**
  - La validación server-side **siempre** rechaza el acceso cuando `status <> 'active' OR expires_at <= now()`.
  - Si un token aún figura `status = 'active'` pero `expires_at <= now()`, la función de validación rechaza inmediatamente el acceso y actualiza `status = 'expired'`, `expired_at = now()` en esa misma operación; adicionalmente `pg_cron` ejecuta un barrido periódico.
- **Revocación automática transaccional:** trigger `AFTER UPDATE OF status` sobre `bookings` revoca de inmediato (`status = 'revoked'`, `revoked_at = now()`, `revoked_by_membership_id = NULL`) cualquier token `active` cuando la reserva pasa a `cancelled` o `expired`.
- **Rotación:** RPC transaccional que valida membresía activa (`owner`/`admin`/`manager`), revoca el token `active` previo e inserta el nuevo `token_hash`.
- **Seguridad:** `anon` **sin ningún acceso directo** a la tabla; validación 100% server-side sin exponer `token_hash`.

---

## 6. Matriz de permisos y operaciones transaccionales de disponibilidad

| Operación | Rol / Canal | Mecanismo obligatorio | Bloqueo y validaciones |
| :--- | :--- | :--- | :--- |
| **Consultar disponibilidad pública** | `anon` (landing `/p/[slug]`) | RPC `SECURITY DEFINER` (`SET search_path = ''`, propietario `postgres`, `EXECUTE` a `anon`, `authenticated`) | Retorna solo `[start, end)` ocupados sin PII. |
| **Crear solicitud directa (`pending`)** | `anon` via Next.js Route Handler (`service_role`) | RPC transaccional | Valida Zod + `1 <= guests_count <= max_guests` + crea `bookings` + titular `booking_guests` (`is_primary = true`) + `expires_at = +48h`. |
| **Confirmar reserva (`pending` → `confirmed`)** | `authenticated` (`owner`/`admin`/`manager`) | RPC transaccional | `FOR UPDATE` sobre `units` + verifica membresía activa autorizada + `expires_at > now()` + titular presente + cero solapamientos en `bookings` y `availability_blocks`. |
| **Modificar fechas / crear reserva manual** | `authenticated` (`owner`/`admin`/`manager`) | RPC transaccional | `FOR UPDATE` sobre `units` + membresía activa autorizada + cero solapamientos en ambas tablas. |
| **Crear / editar / liberar bloqueo manual o mantenimiento** | `authenticated` (`owner`/`admin`/`manager`) | RPC transaccional | `FOR UPDATE` sobre `units` + membresía activa autorizada + cero solapamientos con `bookings` (`confirmed`/`checked_in`) y `availability_blocks`. |
| **Sincronizar eventos iCal** | n8n → Next.js (`/api/webhooks/n8n`, `service_role`) | RPC transaccional | `FOR UPDATE` sobre `units` + upsert por `(calendar_connection_id, external_uid)` + liberación de ausentes + log de conflictos en `calendar_sync_logs`. |

> **Regla de seguridad PostgreSQL:** Se revocan `INSERT`, `UPDATE` y `DELETE` directos sobre `bookings` y `availability_blocks` para `anon` y `authenticated`, garantizando que ninguna consulta de cliente pueda evadir las funciones transaccionales ni el bloqueo `FOR UPDATE` sobre `units`. n8n nunca valida disponibilidad ni escribe directo en la BD.

---

## 7. Revisión de consistencia con Bloques A y B

- **Compatibilidad con `organizations` y `organization_memberships` (Bloque A):**
  - Todas las tablas del Bloque C propagan `organization_id` con `ON DELETE RESTRICT` hacia `organizations(id)`.
  - `confirmed_by_membership_id` (`bookings`), `created_by_membership_id` (`availability_blocks`) y `revoked_by_membership_id` (`guest_access_tokens`) referencian `organization_memberships(id, organization_id)` mediante FK compuesta y validan estado `'active'` + rol autorizado en las RPCs.
  - `organizations.timezone` (Bloque A) resuelve el cálculo de `expires_at` de `guest_access_tokens` sobre `check_out_date`.
- **Compatibilidad con `properties`, `units` y `property_reviews` (Bloque B):**
  - `bookings` y `availability_blocks` consumen `properties(id, organization_id)`, `units(id, organization_id)` y `units(id, property_id)`.
  - `bookings` mantiene `UNIQUE (id, property_id)` requerido por `property_reviews (booking_id, property_id)` en el Bloque B, y expone `UNIQUE (id, organization_id)` + `UNIQUE (id, unit_id)` para los Bloques E y F.
  - *Nota de escalabilidad:* si en el futuro se desea que una propiedad individual sobrescriba `organizations.timezone`, podrá agregarse `timezone` opcional en `properties` sin alterar el Bloque C.

---

## 8. Registro de correcciones aplicadas en esta V3

1. **`availability_blocks.calendar_connection_id`**: agregadas FKs compuestas `(calendar_connection_id, organization_id)` y `(calendar_connection_id, unit_id)` hacia `calendar_connections` con `ON DELETE RESTRICT`.
2. **Responsables por membresía**: `confirmed_by_membership_id`, `created_by_membership_id` y `revoked_by_membership_id` referencian `organization_memberships(id, organization_id)` con `ON DELETE SET NULL (<col>)` y validación de membresía activa + rol autorizado.
3. **Exactamente un huésped principal**: añadidos `CONSTRAINT TRIGGER DEFERRABLE` en `bookings` y `booking_guests`, creación atómica obligatoria, verificación en confirmación y RPC `change_primary_booking_guest` con `FOR UPDATE` sobre `bookings`.
4. **Control obligatorio de disponibilidad**: prohibidas escrituras directas (`INSERT`/`UPDATE`/`DELETE` revocados para `anon` y `authenticated` en `bookings` y `availability_blocks`), forzando RPCs transaccionales con `SELECT ... FOR UPDATE` sobre `units`.
5. **Ciclo de vida de `guest_access_tokens`**: añadido `expired_at`, matriz estricta de timestamps, validación perezosa + `pg_cron`, cálculo de `expires_at` consistente con `organizations.timezone` y revocación automática transaccional al cancelar/expirar la reserva.

---

## 9. Dependencias pendientes para Bloques D, E y F

- **Bloque D (`calendar_connections`, `calendar_sync_logs`)**:
  - `calendar_connections` **debe definir** `UNIQUE (id, organization_id)` y `UNIQUE (id, unit_id)`, y utilizar baja lógica/desactivación (`ON DELETE RESTRICT` desde `availability_blocks`).
  - `calendar_sync_logs` registrará los conflictos iCal detectados contra `bookings` sin abortar el lote.
- **Bloque E (`operational_tasks`, `incidents`)**:
  - Consumirán `bookings(id, organization_id)` y `bookings(id, unit_id)` (ya expuestas en Bloque C).
- **Bloque F (`concierge_conversations`, `integration_events`, `audit_logs`)**:
  - `concierge_conversations` consumirá `bookings(id, organization_id)` para sesiones contextuales vía `guest_access_tokens`.
  - `integration_events` recibirá eventos de alertas de conflicto iCal, expiración, confirmación y emisión de tokens hacia n8n.

# PRD — FASE 2.3.2 · BLOQUE C
## Huéspedes, Reservas, Disponibilidad y Acceso

**Proyecto:** PMS SaaS multi-tenant `pms-rental-airbnb`  
**Versión:** PRD 1.0  
**Estado:** Especificación funcional y técnica de referencia (lista para revisión y aprobación)  
**Documentos de referencia:** `docs/ARCHITECTURE.md`, `docs/PHASE_2_3_1_ENTITIES_RELATIONSHIPS.md`, `docs/PHASE_2_3_2_DATABASE_SCHEMA.md` (Bloques A y B aprobados) y `docs/PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_C_V3.md`.

---

## 1. Objetivo y alcance

Este documento constituye la especificación funcional y técnica completa del **Bloque C** de la base de datos del PMS SaaS en PostgreSQL / Supabase, abarcando las cinco tablas operativas centrales:

1. `guests`
2. `bookings`
3. `booking_guests`
4. `availability_blocks`
5. `guest_access_tokens`

Incluye definiciones completas de campos, tipos PostgreSQL, nulabilidad, valores predeterminados, claves primarias y foráneas compuestas, restricciones `UNIQUE` y `CHECK`, exclusiones GiST, índices, triggers, las **14 operaciones transaccionales obligatorias**, políticas RLS, integración iCal y compatibilidad con los Bloques A, B, D, E y F.

> **Restricción de alcance:** Documento exclusivamente de especificación. No contiene SQL ejecutable ni migraciones, no modifica código de aplicación y conserva íntegramente las decisiones aprobadas de los Bloques A, B y de la V3 del Bloque C.

---

## 2. Decisiones funcionales y de negocio obligatorias

1. Cada reserva tiene **exactamente un huésped principal** (`is_primary = true`); los acompañantes son opcionales y pueden agregarse o retirarse posteriormente.
2. Toda reserva se crea junto con su huésped principal dentro de la **misma transacción**.
3. Los perfiles en `guests` pueden reutilizarse en distintas reservas; **no se fusionan automáticamente** posibles duplicados.
4. Dos o más huéspedes pueden compartir email o teléfono (sin restricciones `UNIQUE` rígidas sobre esos campos).
5. Las solicitudes directas nacen en estado `pending` y **vencen a las 48 horas**; las solicitudes `pending` **no bloquean disponibilidad**.
6. Las reservas en estado `confirmed` y `checked_in` **sí bloquean disponibilidad**.
7. Toda confirmación de reserva (`pending` → `confirmed`) revalida disponibilidad de forma atómica en PostgreSQL.
8. Todos los intervalos de fechas de reservas y bloqueos son semiabiertos: **`[check_in_date, check_out_date)`** y **`[start_date, end_date)`** (permitiendo check-out y check-in el mismo día).
9. Los bloqueos manuales, de mantenimiento y eventos importados vía **iCal** se almacenan en `availability_blocks`, separados de `bookings`.
10. La sincronización iCal es **idempotente** por `(calendar_connection_id, external_uid)`; **n8n nunca valida disponibilidad ni ejecuta operaciones críticas** directamente sobre la base de datos.
11. El acceso del huésped a su reserva y al Conserje IA contextual se realiza mediante **tokens seguros sin contraseña**, almacenando únicamente su hash SHA-256.

---

## 3. Especificación detallada de las tablas

### 3.1 Tabla `guests`

- **Propósito:** Directorio CRM privado de huéspedes por organización (`organization_id`), separado de los *snapshots* de contacto históricos conservados en `bookings`.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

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

#### Claves foráneas, restricciones e índices
- **FK:** `organization_id` → `organizations(id)` `ON DELETE RESTRICT`.
- **UNIQUE:** `uq_guests_id_org`: `UNIQUE (id, organization_id)` *(no se definen índices únicos sobre `email` ni `phone_normalized`)*.
- **CHECK:**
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
- **Índices:**
  - `idx_guests_org_email` (no único) sobre `(organization_id, lower(email))` `WHERE email IS NOT NULL AND status = 'active'`.
  - `idx_guests_org_phone` (no único) sobre `(organization_id, phone_normalized)` `WHERE phone_normalized IS NOT NULL AND status = 'active'`.
  - `idx_guests_org_name` sobre `(organization_id, full_name)` `WHERE status = 'active'`.
- **Detección de duplicados y anonimización:** antes de crear un huésped, el backend consulta `idx_guests_org_email` e `idx_guests_org_phone` y advierte al operador si existen coincidencias sin fusionar perfiles automáticamente. Al anonimizar, limpia los campos PII a `NULL`, fija `full_name = 'Huésped anonimizado'`, `status = 'anonymized'`, `anonymized_at = now()`, conservando relaciones históricas en `booking_guests` (`ON DELETE RESTRICT`).
- **RLS:** `anon` denegado; `authenticated` limitado a `owner`, `admin` y `manager` de `organization_id` (`housekeeping` y `maintenance` sin acceso).

---

### 3.2 Tabla `bookings`

- **Propósito:** Representa solicitudes y estadías vinculadas a una `Unit` concreta, incluyendo canal de origen, referencia externa, ciclo de vida completo, fechas, *snapshots* económicos/de contacto, expiración a 48 h y registro de check-in/check-out.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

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

#### Claves foráneas, restricciones e índices
- **FKs:**
  - `organization_id` → `organizations(id)` `ON DELETE RESTRICT`
  - `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`
  - `(unit_id, organization_id)` → `units(id, organization_id)` `ON DELETE RESTRICT`
  - `(unit_id, property_id)` → `units(id, property_id)` `ON DELETE RESTRICT`
  - `(confirmed_by_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE SET NULL (confirmed_by_membership_id)`
- **UNIQUE:**
  - `uq_bookings_id_org`: `UNIQUE (id, organization_id)`
  - `uq_bookings_id_property`: `UNIQUE (id, property_id)` (Bloque B: `property_reviews`)
  - `uq_bookings_id_unit`: `UNIQUE (id, unit_id)` (Bloque E: `operational_tasks`, `incidents`)
  - `idx_bookings_external_ref_unique`: `UNIQUE (organization_id, source, external_reference) WHERE external_reference IS NOT NULL`
- **CHECK:**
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
- **Exclusión GiST (`btree_gist`):**
  - `excl_bookings_no_overlap`: `EXCLUDE USING gist (unit_id WITH =, daterange(check_in_date, check_out_date, '[)') WITH &&) WHERE (status IN ('confirmed', 'checked_in'))`.
- **Índices:** `idx_bookings_org_dates` (`WHERE status IN ('pending', 'confirmed', 'checked_in')`), `idx_bookings_pending_expires` (`WHERE status = 'pending'`), `idx_bookings_unit_status`, `idx_bookings_confirmed_by` (`WHERE confirmed_by_membership_id IS NOT NULL`).
- **Transiciones permitidas:** `pending` → `confirmed | cancelled | expired`; `confirmed` → `checked_in | cancelled`; `checked_in` → `checked_out`; `checked_out`, `cancelled`, `expired` son finales inmutables.
- **RLS y permisos:** `anon` sin acceso directo; `authenticated` (`owner`, `admin`, `manager`) con `SELECT` por RLS y **`INSERT`/`UPDATE`/`DELETE` directos revocados** (escrituras solo mediante RPCs transaccionales).

---

### 3.3 Tabla `booking_guests`

- **Propósito:** Tabla puente N:M entre `bookings` y `guests` que vincula exactamente un huésped principal (`is_primary = true`) y acompañantes opcionales.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del vínculo. |
| `organization_id` | `uuid` | NO | — | Organización (para FKs compuestas). |
| `booking_id` | `uuid` | NO | — | Reserva asociada. |
| `guest_id` | `uuid` | NO | — | Huésped asociado. |
| `is_primary` | `boolean` | NO | `false` | Indica si es el huésped principal de la reserva. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de asociación. |

#### Reglas, FKs, restricciones e índices
- **FKs:** `(booking_id, organization_id)` → `bookings(id, organization_id)` `ON DELETE CASCADE`; `(guest_id, organization_id)` → `guests(id, organization_id)` `ON DELETE RESTRICT`.
- **UNIQUE:** `uq_booking_guests_pair`: `UNIQUE (booking_id, guest_id)`.
- **Índice único parcial (máximo 1 titular):** `idx_booking_guests_one_primary`: `UNIQUE (booking_id) WHERE is_primary = true`.
- **Mínimo 1 titular (exactamente 1):** garantizado por creación atómica en transacción + `CONSTRAINT TRIGGER DEFERRABLE INITIALLY DEFERRED` en `bookings` (`AFTER INSERT`) y en `booking_guests` (`AFTER UPDATE OR DELETE`) + validación al confirmar + RPC `change_primary_booking_guest` con `FOR UPDATE` sobre `bookings`.
- **Sincronización con `bookings.guests_count`:** las RPCs y triggers validan `1 <= COUNT(booking_guests) <= units.max_guests` e incrementan `bookings.guests_count` de forma controlada si el número de acompañantes agregados supera el estimado inicial (sin superar `units.max_guests`).
- **Índices:** `idx_booking_guests_guest` sobre `(guest_id)`.
- **RLS:** `anon` denegado; `authenticated` lectura para `owner`, `admin`, `manager` y escrituras mediante RPCs controladas.

---

### 3.4 Tabla `availability_blocks`

- **Propósito:** Gestiona bloqueos de calendario (`manual`, `maintenance`, `ical`, `other`) separados de las reservas comerciales en `bookings`.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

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
| `created_by_membership_id` | `uuid` | SÍ | `NULL` | Membresía que creó el bloqueo manual/mantenimiento (`NULL` si es iCal). |
| `released_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora de liberación del bloqueo. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Claves foráneas, restricciones e índices
- **FKs:**
  - `organization_id` → `organizations(id)` `ON DELETE RESTRICT`
  - `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`
  - `(unit_id, organization_id)` → `units(id, organization_id)` `ON DELETE RESTRICT`
  - `(unit_id, property_id)` → `units(id, property_id)` `ON DELETE RESTRICT`
  - `(calendar_connection_id, organization_id)` → `calendar_connections(id, organization_id)` `ON DELETE RESTRICT`
  - `(calendar_connection_id, unit_id)` → `calendar_connections(id, unit_id)` `ON DELETE RESTRICT`
  - `(created_by_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE SET NULL (created_by_membership_id)`
- **UNIQUE parcial:** `idx_avail_blocks_ical_uid`: `UNIQUE (calendar_connection_id, external_uid) WHERE calendar_connection_id IS NOT NULL AND external_uid IS NOT NULL AND status = 'active'`.
- **CHECK:**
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
- **Exclusión GiST:** `excl_avail_blocks_no_overlap`: `EXCLUDE USING gist (unit_id WITH =, daterange(start_date, end_date, '[)') WITH &&) WHERE (status = 'active' AND block_type IN ('manual', 'maintenance'))`.
- **Índices:** `idx_avail_blocks_unit_active` (`WHERE status = 'active'`), `idx_avail_blocks_created_by` (`WHERE created_by_membership_id IS NOT NULL`).
- **RLS y permisos:** `anon` sin acceso directo; `authenticated` (`owner`, `admin`, `manager`) con `SELECT` por RLS y **`INSERT`/`UPDATE`/`DELETE` directos revocados** (escrituras solo mediante RPCs transaccionales con `FOR UPDATE` sobre `units`).

---

### 3.5 Tabla `guest_access_tokens`

- **Propósito:** Gestiona enlaces únicos sin contraseña (`/p/[slug]/booking/[token]`) para acceso exclusivo a una reserva y al Conserje IA contextual.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del token. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `booking_id` | `uuid` | NO | — | Reserva única a la que da acceso. |
| `token_hash` | `text` | NO | — | Hash SHA-256 del token aleatorio criptográfico (256 bits). |
| `token_prefix` | `text` | NO | — | Primeros 8 caracteres del identificador/hash para soporte sin exponer el secreto. |
| `status` | `text` | NO | `'active'` | Estado (`active`, `revoked`, `expired`). |
| `expires_at` | `timestamptz` | NO | — | Vencimiento (`check_out_date + interval '7 days'` en `organizations.timezone`). |
| `expired_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora efectiva en que pasó al estado `expired`. |
| `revoked_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora de revocación manual, por rotación o automática. |
| `revoked_by_membership_id` | `uuid` | SÍ | `NULL` | Membresía que revocó manualmente el token (`NULL` si fue automática). |
| `last_used_at` | `timestamptz` | SÍ | `NULL` | Último acceso validado. |
| `use_count` | `integer` | NO | `0` | Contador de accesos validados. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de emisión. |

#### Claves foráneas, restricciones e índices
- **FKs:** `(booking_id, organization_id)` → `bookings(id, organization_id)` `ON DELETE CASCADE`; `(revoked_by_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE SET NULL (revoked_by_membership_id)`.
- **UNIQUE:**
  - `uq_guest_access_tokens_hash`: `UNIQUE (token_hash)`
  - `uq_guest_access_tokens_id_org_booking`: `UNIQUE (id, organization_id, booking_id)` *(clave candidata requerida por la FK compuesta de `concierge_conversations` en el Bloque F, sin alterar reglas de negocio ni estructura funcional de los tokens)*.
  - Índice único parcial `idx_guest_tokens_one_active_per_booking`: `UNIQUE (booking_id) WHERE status = 'active'`.
- **CHECK:**
  - `chk_guest_tokens_status`: `status IN ('active', 'revoked', 'expired')`
  - `chk_guest_tokens_hash_format`: `token_hash ~ '^[a-f0-9]{64}$'`
  - `chk_guest_tokens_status_timestamps`:
    - `active`: `revoked_at IS NULL AND expired_at IS NULL`
    - `revoked`: `revoked_at IS NOT NULL AND expired_at IS NULL`
    - `expired`: `expired_at IS NOT NULL AND revoked_at IS NULL`
  - `chk_guest_tokens_use_count`: `use_count >= 0`
- **Índices:** `idx_guest_tokens_booking` sobre `(booking_id, created_at DESC)`, `idx_guest_tokens_expires` sobre `(expires_at)` `WHERE status = 'active'`.
- **RLS:** `anon` **sin ningún acceso**; `authenticated` (`owner`, `admin`, `manager`) lee solo metadatos sin `token_hash` utilizable como secreto; emisión/rotación/validación 100% server-side mediante RPCs controladas.

---

## 4. Especificación de las 14 operaciones transaccionales obligatorias

Toda operación que altere disponibilidad sigue el patrón estricto: **(1) identificar `unit_id` → (2) `SELECT ... FROM units WHERE id = p_unit_id FOR UPDATE` → (3) validar permisos/reglas → (4) verificar solapamientos en `bookings` (`confirmed`, `checked_in`) y `availability_blocks` (`active`) → (5) ejecutar cambios y confirmar en una única transacción**.

| # | Operación | Actor / Canal | Comportamiento transaccional y validaciones |
| :---: | :--- | :--- | :--- |
| **1** | **Consultar disponibilidad pública** | `anon` (landing `/p/[slug]`) | RPC `SECURITY DEFINER` (`SET search_path = ''`, propietario `postgres`). Recibe `property_slug` / `unit_id`, valida propiedad `published` y unidad `active`, y retorna únicamente rangos `[start_date, end_date)` ocupados (`bookings` `confirmed`/`checked_in` + `availability_blocks` `active`) sin PII. |
| **2** | **Crear solicitud directa** | `anon` via Route Handler (`service_role`) | Valida Zod + propiedad `published` + unidad `active` + `1 <= guests_count <= max_guests`. Reutiliza o crea `guests` (con advertencia/match interno controlado en CRM si aplica) e inserta en la misma transacción `bookings` (`source='direct'`, `status='pending'`, `expires_at = now() + 48h`, snapshots de tarifa y contacto) + `booking_guests (is_primary=true)`. Emite evento `booking.requested` para n8n. |
| **3** | **Confirmar reserva** | `authenticated` (`owner`/`admin`/`manager`) | Bloquea `units` (`FOR UPDATE`). Verifica membresía activa autorizada (`confirmed_by_membership_id`), `status = 'pending'`, `expires_at IS NULL OR expires_at > now()` (si venció, pasa a `expired` y aborta), existencia de titular en `booking_guests`, y cero solapamientos en `bookings` y `availability_blocks`. Cambia a `confirmed`, fija `confirmed_at = now()` y dispara eventos (`booking.confirmed`, `cleaning.scheduled`). |
| **4** | **Modificar fechas** | `authenticated` (`owner`/`admin`/`manager`) | Bloquea `units` (`FOR UPDATE`). Valida estado editable (`pending`, `confirmed`, `checked_in`), `check_out_date > check_in_date`, cero solapamientos si la reserva ocupa calendario (`confirmed`/`checked_in`), recalcula `nights_count` y actualiza `expires_at` del token activo si corresponde. |
| **5** | **Crear reserva manual** | `authenticated` (`owner`/`admin`/`manager`) | Bloquea `units` (`FOR UPDATE`). Verifica membresía activa autorizada, capacidad `1 <= guests_count <= max_guests` y cero solapamientos (si nace `confirmed`). Inserta `bookings` + titular `booking_guests (is_primary=true)` en la misma transacción. |
| **6** | **Cancelar reserva** | `authenticated` (`owner`/`admin`/`manager`) | Verifica membresía activa y estado válido (`pending` o `confirmed`). Pasa a `cancelled`, fija `cancelled_at = now()` y `cancellation_reason`, y el trigger revoca automáticamente cualquier `guest_access_tokens` activo. Emite `booking.cancelled` a n8n. |
| **7** | **Realizar check-in** | `authenticated` (`owner`/`admin`/`manager`) | Verifica membresía activa y `status = 'confirmed'`. Pasa a `checked_in` y fija `checked_in_at = now()`. |
| **8** | **Realizar check-out** | `authenticated` (`owner`/`admin`/`manager`) | Verifica membresía activa y `status = 'checked_in'`. Pasa a `checked_out`, fija `checked_out_at = now()` y dispara evento para habilitar/confirmar tarea de limpieza (`OperationalTask` en Bloque E). |
| **9** | **Agregar o retirar acompañantes** | `authenticated` (`owner`/`admin`/`manager`) | Valida que la reserva no esté en estado final (`cancelled`/`expired`/`checked_out`) ni retire al titular (`is_primary = true`). Verifica `COUNT(booking_guests) <= units.max_guests` y sincroniza `bookings.guests_count` si los acompañantes cargados superan el valor previo. |
| **10** | **Cambiar huésped principal** | `authenticated` (`owner`/`admin`/`manager`) | Adquiere `SELECT ... FROM bookings WHERE id = p_booking_id FOR UPDATE`, valida que el nuevo huésped pertenezca a la misma `organization_id`, desmarca el titular actual y marca/inserta el nuevo titular (`is_primary = true`) en la misma transacción (verificado al `COMMIT` por el `CONSTRAINT TRIGGER DEFERRABLE`). |
| **11** | **Crear, editar y liberar bloqueos** | `authenticated` (`owner`/`admin`/`manager`) | Bloquea `units` (`FOR UPDATE`). Para crear/editar (`manual` o `maintenance`), verifica membresía activa (`created_by_membership_id`), `end_date > start_date` y cero solapamientos contra `bookings` (`confirmed`/`checked_in`) y `availability_blocks`. Para liberar, cambia `status = 'released'` y `released_at = now()`. |
| **12** | **Sincronizar eventos iCal** | n8n → Next.js (`/api/webhooks/n8n`, `service_role`) | Bloquea `units` (`FOR UPDATE`). Realiza upsert idempotente por `(calendar_connection_id, external_uid)`, actualiza cambios de fechas/`summary`, libera (`released`) los eventos `ical` activos ausentes tras una sincronización completa exitosa, y si un evento nuevo/modificado solapa con una reserva `confirmed`/`checked_in`, registra el conflicto en `calendar_sync_logs` y emite alerta `IntegrationEvent` sin abortar el lote. |
| **13** | **Emitir, validar, rotar y revocar tokens** | Emisión/Rotación/Revocación: `authenticated` (`owner`/`admin`/`manager`) · Validación: Server-side Next.js | **Emisión:** solo si `bookings.status IN ('confirmed', 'checked_in', 'checked_out')`, generando 256 bits aleatorios (retorna token plano una única vez y guarda SHA-256) con `expires_at = check_out_date + 7 días` en `organizations.timezone`. **Rotación:** revoca el token `active` previo e inserta el nuevo en la misma transacción. **Validación:** rechaza si `status <> 'active' OR expires_at <= now()` (actualizando a `expired` / `expired_at` si venció), incrementa `use_count`, actualiza `last_used_at` y devuelve solo los datos autorizados de esa reserva. |
| **14** | **Expirar solicitudes y tokens** | `pg_cron` (BD) + validación perezosa en RPCs | Marca `bookings` directas `pending` con `expires_at <= now()` como `expired` (`expired_at = now()`) y tokens `active` con `expires_at <= now()` como `expired` (`expired_at = now()`). No depende exclusivamente de n8n. |

---

## 5. Triggers y funciones de soporte en PostgreSQL

1. **`trg_bookings_require_primary_guest` (`CONSTRAINT TRIGGER AFTER INSERT DEFERRABLE INITIALLY DEFERRED` en `bookings`)**: garantiza al `COMMIT` que toda reserva recién creada tenga exactamente 1 titular en `booking_guests`.
2. **`trg_booking_guests_keep_primary_guest` (`CONSTRAINT TRIGGER AFTER UPDATE OR DELETE DEFERRABLE INITIALLY DEFERRED` en `booking_guests`)**: impide que una edición o borrado deje una reserva activa/existente sin titular.
3. **`trg_bookings_enforce_status_transitions` (`BEFORE UPDATE OF status` en `bookings`)**: impide saltos inválidos entre estados y protege estados finales (`checked_out`, `cancelled`, `expired`).
4. **`trg_bookings_revoke_tokens_on_invalidation` (`AFTER UPDATE OF status` en `bookings`)**: revoca transaccionalmente (`status = 'revoked'`, `revoked_at = now()`) cualquier token `active` en `guest_access_tokens` cuando la reserva pasa a `cancelled` o `expired`.
5. **Triggers de `updated_at`**: actualizan `updated_at = now()` en `guests`, `bookings` y `availability_blocks`.

---

## 6. Seguridad, RLS y aislamiento multi-tenant

- **Principio de mínimo privilegio:**
  - `anon`: sin acceso directo a ninguna de las 5 tablas del Bloque C.
  - `authenticated`:
    - `owner`, `admin`, `manager`: `SELECT` filtrado por `organization_id` mediante `app_private.has_active_org_role`.
    - `housekeeping`, `maintenance`: sin acceso a `guests`, `guest_access_tokens`, ni datos financieros/PII de `bookings` (operan sobre `operational_tasks` en Bloque E).
    - **Escrituras directas revocadas** sobre `bookings`, `booking_guests`, `availability_blocks` y `guest_access_tokens` para impedir evasión de bloqueos `FOR UPDATE`, validaciones de capacidad y manejo de hashes.
  - `service_role`: utilizado únicamente en Route Handlers server-side de Next.js (solicitudes públicas `pending`, validación de `guest_access_tokens`, webhooks de n8n). Nunca expuesto al navegador.
- **Protección de funciones `SECURITY DEFINER`:** todas residen con propietario `postgres`, `SET search_path = ''`, tablas calificadas (`public.*`) y permisos `EXECUTE` explícitos por rol.

---

## 7. Compatibilidad entre bloques y criterios de aceptación

### Compatibilidad verificada
- **Bloque A (`organizations`, `organization_memberships`, `user_profiles`):** todas las tablas propagan `organization_id` con `ON DELETE RESTRICT`; `confirmed_by_membership_id`, `created_by_membership_id` y `revoked_by_membership_id` referencian `organization_memberships(id, organization_id)` mediante FKs compuestas; `organizations.timezone` define el cálculo de `expires_at` en `guest_access_tokens`.
- **Bloque B (`properties`, `units`, `property_reviews`):** `bookings` y `availability_blocks` consumen `properties(id, organization_id)`, `units(id, organization_id)` y `units(id, property_id)`; `bookings` expone `UNIQUE (id, property_id)` para `property_reviews`.
- **Bloque D (preparado):** `availability_blocks` requiere `UNIQUE (id, organization_id)` y `UNIQUE (id, unit_id)` en `calendar_connections` (con baja lógica/desactivación y `ON DELETE RESTRICT`). `calendar_sync_logs` registrará los conflictos iCal detectados.
- **Bloque E (preparado):** `bookings` expone `UNIQUE (id, organization_id)` y `UNIQUE (id, unit_id)` para `operational_tasks` e `incidents`.
- **Bloque F (preparado):** `bookings` expone `UNIQUE (id, organization_id)` para `concierge_conversations`; `integration_events` y `audit_logs` recibirán eventos y trazabilidad del Bloque C.

### Observación técnica (sin alterar la V3)
- En el cálculo de `guest_access_tokens.expires_at` se utiliza `organizations.timezone` (Bloque A), dado que `properties` (Bloque B) no define actualmente una columna `timezone` propia. Si en una fase posterior se admite que una organización administre propiedades en múltiples husos horarios, bastará con agregar `timezone` opcional en `properties` y usar `COALESCE(property.timezone, organization.timezone)` sin modificar el Bloque C.

### Checklist de criterios de aceptación
- [x] Cinco tablas documentadas íntegramente (campos, tipos, nulabilidad, defaults, PK, FK, UNIQUE, CHECK, índices).
- [x] Compatibilidad total verificada con Bloques A y B.
- [x] Exactamente un huésped principal garantizado por índice parcial + `CONSTRAINT TRIGGER DEFERRABLE` + creación atómica.
- [x] Reservas `confirmed`/`checked_in` y bloqueos `manual`/`maintenance` protegidos con `EXCLUDE` GiST + `FOR UPDATE` sobre `units`.
- [x] Solicitudes `pending` directas con expiración a 48 h sin bloquear disponibilidad y revalidación atómica al confirmar.
- [x] Escrituras críticas protegidas contra bypass directo; tokens con hash SHA-256, vencimiento en timezone, revocación automática y rotación transaccional.
- [x] Sincronización iCal idempotente con manejo no bloqueante de conflictos; dependencias D, E y F documentadas.

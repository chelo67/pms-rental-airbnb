# FASE 2.3.2 — BLOQUE C: Huéspedes, Reservas, Disponibilidad y Acceso

**Proyecto:** PMS SaaS multi-tenant para gestión de alojamientos turísticos (`pms-rental-airbnb`)  
**Referencias obligatorias:** `docs/ARCHITECTURE.md` (Fase 2.2), `docs/PHASE_2_3_1_ENTITIES_RELATIONSHIPS.md` (Fase 2.3.1) y `docs/PHASE_2_3_2_DATABASE_SCHEMA.md` (Bloques A y B aprobados).  
**Alcance:** Diseño detallado de `guests`, `bookings`, `booking_guests`, `availability_blocks` y `guest_access_tokens`. Sin SQL ejecutable, sin migraciones ni cambios en código.

---

## 1. Tabla: `guests`

### 1.1 Propósito y responsabilidad
Almacena el directorio CRM privado de huéspedes perteneciente a cada organización (`organization_id`). Permite reutilizar el perfil de un huésped recurrente en múltiples reservas a lo largo del tiempo, evitando duplicaciones innecesarias, mientras se separa del *snapshot* de contacto histórico guardado en cada `booking`.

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
| `phone_normalized` | `text` | SÍ | `NULL` | Teléfono normalizado en formato E.164 (ej. `+5491112345678`) para deduplicación. |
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
  - `uq_guests_id_org`: `UNIQUE (id, organization_id)` (permite FK compuesta desde `booking_guests` para impedir cruces entre organizaciones).
  - **Sin unicidad estricta sobre email o teléfono:** no se imponen índices `UNIQUE` sobre `email` ni `phone_normalized`, ya que dos huéspedes distintos (ej. pareja, familiares o reservas corporativas) pueden compartir correo o teléfono.
- **Restricciones CHECK:**
  - `chk_guests_full_name_non_blank`: `char_length(trim(full_name)) > 0`
  - `chk_guests_email_normalized`: `email IS NULL OR (email = lower(trim(email)) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')`
  - `chk_guests_phone_e164`: `phone_normalized IS NULL OR phone_normalized ~ '^\+[1-9][0-9]{6,14}$'`
  - `chk_guests_document_type`: `document_type IS NULL OR document_type IN ('dni', 'passport', 'cuit', 'id_card', 'other')`
  - `chk_guests_country_code`: `country_code IS NULL OR country_code ~ '^[A-Z]{2}$'`
  - `chk_guests_language`: `preferred_language IN ('es', 'en', 'pt')`
  - `chk_guests_status`: `status IN ('active', 'archived', 'anonymized')`
  - `chk_guests_status_coherence`: garantiza coherencia estricta entre `status`, `deleted_at`, `anonymized_at` y limpieza de PII:
    - `active`: `deleted_at IS NULL AND anonymized_at IS NULL`
    - `archived`: `deleted_at IS NOT NULL AND anonymized_at IS NULL`
    - `anonymized`: `anonymized_at IS NOT NULL AND email IS NULL AND phone IS NULL AND phone_normalized IS NULL AND document_type IS NULL AND document_number IS NULL AND notes IS NULL`

### 1.6 Índices necesarios y detección de posibles duplicados
- **Índices no únicos de búsqueda y detección de coincidencias:**
  - `idx_guests_org_email` sobre `(organization_id, lower(email))` `WHERE email IS NOT NULL AND status = 'active'`.
  - `idx_guests_org_phone` sobre `(organization_id, phone_normalized)` `WHERE phone_normalized IS NOT NULL AND status = 'active'`.
  - `idx_guests_org_name` sobre `(organization_id, full_name)` `WHERE status = 'active'` (búsqueda en CRM del PMS).
- **Mecanismo de detección y advertencia de duplicados (sin fusión automática):**
  - Antes de insertar un huésped nuevo desde el PMS (o al vincular una reserva directa), el servicio backend consulta `idx_guests_org_email` e `idx_guests_org_phone` dentro de la misma `organization_id`.
  - Si detecta coincidencias por email normalizado o teléfono E.164, **advierte al operador** mostrando los perfiles coincidentes para que elija reutilizar el perfil existente o confirmar la creación de un nuevo huésped (evitando fusiones automáticas que mezclen identidades distintas).

### 1.7 Relaciones con otras entidades
- `N:1` con `organizations`.
- `N:M` con `bookings` a través de `booking_guests`.

### 1.8 Borrado lógico, conservación y anonimización
- **Sin borrado físico** cuando existan estadías asociadas (`booking_guests` usa `ON DELETE RESTRICT`).
- **Anonimización:** cuando un huésped solicite supresión de datos personales, se limpian `email = NULL`, `phone = NULL`, `phone_normalized = NULL`, `document_type = NULL`, `document_number = NULL`, `notes = NULL`, se reemplaza `full_name = 'Huésped anonimizado'`, y se fija `status = 'anonymized'`, `anonymized_at = now()` (conservando `deleted_at` si ya estaba archivado o `NULL` si pasó directo desde `active`). Las relaciones históricas en `booking_guests` y las reservas en `bookings` permanecen intactas.

### 1.9 Seguridad, RLS e integridad multi-tenant
- Acceso **totalmente denegado a `anon`**.
- `authenticated`:
  - `SELECT` para miembros activos con rol `owner`, `admin` o `manager` de `organization_id` (los roles `housekeeping` y `maintenance` no acceden al CRM ni PII completa de huéspedes; en tareas operativas solo ven nombre/cantidad de huéspedes si aplica).
  - `INSERT` / `UPDATE` para `owner`, `admin` y `manager`.

---

## 2. Tabla: `bookings`

### 2.1 Propósito y responsabilidad
Representa cada solicitud de reserva o estadía (directa o externa) asociada a una `Unit` concreta. Almacena el ciclo de vida, fechas, canal de origen, referencia externa, *snapshot* económico y de contacto al momento de reservar, expiración a 48 h de solicitudes `pending` y registro de check-in/check-out.

### 2.2 Clave primaria
- `id` (`uuid`, generada con `gen_random_uuid()`).

### 2.3 Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la reserva. |
| `organization_id` | `uuid` | NO | — | Organización administradora. |
| `property_id` | `uuid` | NO | — | Propiedad de la unidad reservada. |
| `unit_id` | `uuid` | NO | — | Unidad física reservada. |
| `source` | `text` | NO | `'direct'` | Canal de origen (`direct`, `airbnb`, `booking`, `manual`, `other`). |
| `external_reference` | `text` | SÍ | `NULL` | Código de reserva en canal externo (si aplica). |
| `status` | `text` | NO | `'pending'` | Estado (`pending`, `confirmed`, `checked_in`, `checked_out`, `cancelled`, `expired`). |
| `check_in_date` | `date` | NO | — | Fecha de ingreso (inclusive). |
| `check_out_date` | `date` | NO | — | Fecha de salida (exclusiva en rango `[check_in_date, check_out_date)`). |
| `nights_count` | `integer` | NO | — | Cantidad de noches (`check_out_date - check_in_date`). |
| `guests_count` | `smallint` | NO | `1` | Cantidad total de huéspedes declarada. |
| `currency` | `text` | NO | `'USD'` | Moneda ISO 4217 de la operación. |
| `nightly_rate_snapshot` | `numeric(10,2)` | SÍ | `NULL` | Tarifa promedio por noche congelada al reservar (`NULL` si externa sin dato). |
| `subtotal_amount` | `numeric(10,2)` | SÍ | `NULL` | Subtotal por noches congelado. |
| `cleaning_fee_snapshot` | `numeric(10,2)` | NO | `0.00` | Tarifa de limpieza congelada al reservar. |
| `total_amount` | `numeric(10,2)` | SÍ | `NULL` | Total estimado/acordado congelado. |
| `payment_status` | `text` | NO | `'unpaid'` | Estado de cobro offline (`unpaid`, `partial`, `paid`, `refunded`, `not_applicable`). |
| `payment_method_note` | `text` | SÍ | `NULL` | Detalle libre de pago offline (transferencia, efectivo, Mercado Pago, etc.). |
| `contact_name` | `text` | NO | — | Nombre de contacto capturado en la reserva (snapshot histórico). |
| `contact_email` | `text` | SÍ | `NULL` | Email de contacto capturado en la reserva (snapshot). |
| `contact_phone` | `text` | SÍ | `NULL` | Teléfono de contacto capturado en la reserva (snapshot). |
| `guest_notes` | `text` | SÍ | `NULL` | Mensaje o pedido del huésped al solicitar reserva. |
| `internal_notes` | `text` | SÍ | `NULL` | Notas privadas del anfitrión. |
| `expires_at` | `timestamptz` | SÍ | `NULL` | Vencimiento a las 48 h cuando `source = 'direct'` y `status = 'pending'`. |
| `confirmed_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora de confirmación manual. |
| `confirmed_by_membership_id` | `uuid` | SÍ | `NULL` | Membresía de la misma organización que confirmó la reserva. |
| `checked_in_at` | `timestamptz` | SÍ | `NULL` | Registro real de check-in. |
| `checked_out_at` | `timestamptz` | SÍ | `NULL` | Registro real de check-out. |
| `cancelled_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora de cancelación. |
| `cancellation_reason` | `text` | SÍ | `NULL` | Motivo de cancelación. |
| `expired_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora en que expiró la solicitud `pending`. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

### 2.4 Claves foráneas y `ON DELETE`
- `organization_id` → `organizations(id)` `ON DELETE RESTRICT`.
- **Claves foráneas compuestas multi-tenant y jerárquicas:**
  - `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`
  - `(unit_id, organization_id)` → `units(id, organization_id)` `ON DELETE RESTRICT`
  - `(unit_id, property_id)` → `units(id, property_id)` `ON DELETE RESTRICT`
  - `(confirmed_by_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE SET NULL (confirmed_by_membership_id)` (PG 15+, impide asignar un confirmador de otra organización; además la RPC de confirmación valida que la membresía esté `active` y tenga rol `owner`, `admin` o `manager`).
  *(Estas FKs compuestas garantizan que organización, propiedad, unidad y usuario confirmador pertenezcan exactamente al mismo tenant).*

### 2.5 Restricciones `UNIQUE`, `CHECK` y exclusión de solapamientos
- **Restricciones UNIQUE:**
  - `uq_bookings_id_org`: `UNIQUE (id, organization_id)` (para `booking_guests`, `guest_access_tokens`, `operational_tasks`, `incidents`).
  - `uq_bookings_id_property`: `UNIQUE (id, property_id)` (requisito aprobado en Bloque B para la FK compuesta de `property_reviews`).
  - `uq_bookings_id_unit`: `UNIQUE (id, unit_id)` (para coherencia opcional en `operational_tasks` / `incidents`).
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
  - `chk_bookings_pending_expiration`: `(source = 'direct' AND status = 'pending' AND expires_at IS NOT NULL) OR (source <> 'direct' OR status <> 'pending')` (toda solicitud directa `pending` tiene obligatoriamente vencimiento a 48 h; reservas `pending` de otros canales no lo reciben automáticamente si no corresponde).
  - `chk_bookings_status_timestamps`: coherencia estricta de timestamps por estado:
    - `pending`: `confirmed_at IS NULL AND checked_in_at IS NULL AND checked_out_at IS NULL AND cancelled_at IS NULL AND expired_at IS NULL`
    - `confirmed`: `confirmed_at IS NOT NULL AND checked_in_at IS NULL AND checked_out_at IS NULL AND cancelled_at IS NULL AND expired_at IS NULL`
    - `checked_in`: `confirmed_at IS NOT NULL AND checked_in_at IS NOT NULL AND checked_out_at IS NULL AND cancelled_at IS NULL AND expired_at IS NULL`
    - `checked_out`: `confirmed_at IS NOT NULL AND checked_in_at IS NOT NULL AND checked_out_at IS NOT NULL AND cancelled_at IS NULL AND expired_at IS NULL`
    - `cancelled`: `cancelled_at IS NOT NULL AND expired_at IS NULL` *(conservando `confirmed_at` si se canceló tras confirmar, o `NULL` si se canceló desde `pending`)*
    - `expired`: `expired_at IS NOT NULL AND confirmed_at IS NULL AND checked_in_at IS NULL AND checked_out_at IS NULL AND cancelled_at IS NULL`
- **Transiciones válidas de estado (trigger `BEFORE UPDATE OF status` + RPCs transaccionales):**
  - `pending` → `confirmed` | `cancelled` | `expired`
  - `confirmed` → `checked_in` | `cancelled`
  - `checked_in` → `checked_out`
  - `checked_out`, `cancelled`, `expired` → estados finales inmutables (no admiten transición posterior).
- **Coherencia de `guests_count` (validación transaccional / trigger, sin `CHECK` entre tablas):**
  - `guests_count` representa el total de personas de la reserva y debe cumplir `1 <= guests_count <= units.max_guests` (validado en trigger/RPC al crear o modificar `bookings` o `guests_count`).
  - La sincronización con `booking_guests` (1 titular obligatorio + acompañantes opcionales) se mantiene mediante funciones transaccionales y trigger: `COUNT(booking_guests)` nunca puede exceder `bookings.guests_count`; si se agregan acompañantes por encima del `guests_count` inicial, la operación incrementa `guests_count` siempre que no supere `units.max_guests`.
- **Restricción de exclusión GiST (solapamiento dentro de `bookings`):**
  - `excl_bookings_no_overlap`: `EXCLUDE USING gist (unit_id WITH =, daterange(check_in_date, check_out_date, '[)') WITH &&) WHERE (status IN ('confirmed', 'checked_in'))` (requiere extensión `btree_gist`).
  - Permite múltiples solicitudes `pending` sobre las mismas fechas (ya que `pending` no bloquea), pero **impide a nivel de motor** dos reservas `confirmed`/`checked_in` solapadas en la misma unidad, admitiendo check-out y check-in el mismo día gracias al intervalo semiabierto `[)`.

### 2.6 Índices necesarios
- `excl_bookings_no_overlap` (índice GiST implícito sobre `(unit_id, daterange)` `WHERE status IN ('confirmed', 'checked_in')`).
- `idx_bookings_org_dates` sobre `(organization_id, check_in_date, check_out_date)` `WHERE status IN ('pending', 'confirmed', 'checked_in')`.
- `idx_bookings_pending_expires` sobre `(expires_at)` `WHERE status = 'pending'` (acelera el proceso de expiración a 48 horas).
- `idx_bookings_unit_status` sobre `(unit_id, status, check_in_date)`.

### 2.7 Relaciones con otras entidades
- `N:1` con `organizations`, `properties` y `units`.
- `N:M` con `guests` vía `booking_guests`.
- `1:N` con `guest_access_tokens`, `operational_tasks`, `incidents` y `concierge_conversations`.
- `1:1` opcional con `property_reviews`.

### 2.8 Expiración a 48 h, borrado e historial
- **No se borran físicamente** las reservas; las canceladas o vencidas conservan estado `cancelled` o `expired`.
- Al crear una solicitud directa (`source = 'direct'`, `status = 'pending'`), el backend fija `expires_at = created_at + interval '48 hours'`.
- **Mecanismo dual de expiración (sin depender exclusivamente de n8n):**
  1. **Validación en tiempo real:** al intentar confirmar una solicitud `pending`, la RPC verifica `expires_at IS NULL OR expires_at > now()`; si está vencida, ejecuta la transición `status = 'expired'`, `expired_at = now()` y rechaza la confirmación.
  2. **Barrido programado en base de datos (`pg_cron`):** una tarea programada en PostgreSQL marca periódicamente como `expired` las solicitudes vencidas (complementada por n8n únicamente para enviar avisos por email si aplica).

### 2.9 Seguridad, RLS e integridad multi-tenant
- `anon`: **sin acceso directo** a `public.bookings`. La disponibilidad pública de `/p/[slug]` se consulta vía función `SECURITY DEFINER` que devuelve únicamente rangos `[check_in_date, check_out_date)` de reservas `confirmed`/`checked_in` y `availability_blocks` activos, sin PII. Las solicitudes directas de huéspedes se crean desde Route Handler server-side (validando Zod + capacidad `guests_count <= units.max_guests`).
- `authenticated`:
  - `SELECT`: miembros activos de `organization_id` (`owner`, `admin`, `manager`; para `housekeeping`/`maintenance` se restringe vía vista/consulta operativa sin importes financieros ni PII completa).
  - `INSERT` / `UPDATE`: `owner`, `admin`, `manager` mediante RPC transaccional cuando implique confirmar o cambiar fechas.

---

## 3. Tabla: `booking_guests`

### 3.1 Propósito y responsabilidad
Tabla puente N:M entre `bookings` y `guests` que permite asociar un huésped titular (`is_primary = true`) y múltiples acompañantes a una misma reserva, garantizando pertenencia a la misma organización.

### 3.2 Clave primaria
- `id` (`uuid`, generada con `gen_random_uuid()`).

### 3.3 Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del vínculo. |
| `organization_id` | `uuid` | NO | — | Organización (para FK compuestas). |
| `booking_id` | `uuid` | NO | — | Reserva asociada. |
| `guest_id` | `uuid` | NO | — | Huésped asociado. |
| `is_primary` | `boolean` | NO | `false` | Indica si es el huésped titular de la reserva. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de asociación. |

### 3.4 Claves foráneas y `ON DELETE`
- **Claves foráneas compuestas:**
  - `(booking_id, organization_id)` → `bookings(id, organization_id)` `ON DELETE CASCADE`
  - `(guest_id, organization_id)` → `guests(id, organization_id)` `ON DELETE RESTRICT`
  *(Imposible vincular un huésped de la Organización A a una reserva de la Organización B).*

### 3.5 Restricciones y validaciones
- `uq_booking_guests_pair`: `UNIQUE (booking_id, guest_id)` (evita duplicar el mismo huésped en la misma reserva).
- **Como máximo 1 huésped principal:** índice único parcial `idx_booking_guests_one_primary`: `UNIQUE (booking_id) WHERE is_primary = true`.
- **Como mínimo 1 huésped principal y cambio controlado (regla transaccional):**
  - La creación de una reserva (`bookings`) y su huésped titular (`booking_guests` con `is_primary = true`) ocurre siempre dentro de la **misma transacción/RPC**.
  - Un `CONSTRAINT TRIGGER DEFERRABLE INITIALLY DEFERRED` (y validación en la RPC de confirmación) impide que una reserva quede sin huésped principal tras un `UPDATE` o `DELETE`, y bloquea confirmar una reserva si no tiene titular.
  - Para cambiar el huésped principal se utiliza una RPC transaccional dedicada que desmarca el titular actual y marca o inserta el nuevo titular dentro de la misma transacción.
- **Sincronización con `bookings.guests_count`:** un trigger/RPC en `booking_guests` verifica que el total de filas asociadas no exceda `units.max_guests` ni quede por debajo de los acompañantes cargados (ajustando `bookings.guests_count` de forma controlada cuando se agregan o quitan acompañantes si corresponde).

### 3.6 Índices necesarios
- `idx_booking_guests_guest` sobre `(guest_id)` (historial de estadías de un huésped en el CRM).

### 3.7–3.10 Relaciones, conservación, RLS e integridad
- `N:1` con `bookings` y `guests`.
- RLS: acceso denegado a `anon`; `authenticated` limitado a `owner`, `admin`, `manager` de `organization_id`.

---

## 4. Tabla: `availability_blocks`

### 4.1 Propósito y responsabilidad
Representa bloqueos de calendario sobre una `Unit` que **no** son reservas comerciales: bloqueos manuales del propietario, bloqueos por mantenimiento y eventos importados desde feeds **iCal** externos (Airbnb, Booking.com). Se mantiene separada de `bookings` para no contaminar métricas de ingresos/reservas ni exigir datos de huéspedes en bloqueos opacos.

### 4.2 Clave primaria
- `id` (`uuid`, generada con `gen_random_uuid()`).

### 4.3 Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del bloqueo. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `property_id` | `uuid` | NO | — | Propiedad correspondiente. |
| `unit_id` | `uuid` | NO | — | Unidad bloqueada. |
| `block_type` | `text` | NO | `'manual'` | Motivo/tipo (`manual`, `maintenance`, `ical`, `other`). |
| `source` | `text` | NO | `'manual'` | Origen (`manual`, `airbnb_ical`, `booking_ical`, `other_ical`). |
| `status` | `text` | NO | `'active'` | Estado (`active`, `released`). |
| `start_date` | `date` | NO | — | Fecha de inicio del bloqueo (inclusive). |
| `end_date` | `date` | NO | — | Fecha de fin del bloqueo (exclusiva en `[start_date, end_date)`). |
| `calendar_connection_id` | `uuid` | SÍ | `NULL` | Conexión iCal origen (Bloque D, `NULL` en bloqueos manuales). |
| `external_uid` | `text` | SÍ | `NULL` | `UID` del evento VEVENT en iCal para upsert idempotente. |
| `summary` | `text` | SÍ | `NULL` | Motivo o `SUMMARY` del evento iCal. |
| `created_by` | `uuid` | SÍ | `NULL` | Usuario que creó el bloqueo manual/mantenimiento. |
| `released_at` | `timestamptz` | SÍ | `NULL` | Fecha de liberación del bloqueo. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

### 4.4 Claves foráneas y `ON DELETE`
- `organization_id` → `organizations(id)` `ON DELETE RESTRICT`.
- `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`.
- `(unit_id, organization_id)` → `units(id, organization_id)` `ON DELETE RESTRICT`.
- `(unit_id, property_id)` → `units(id, property_id)` `ON DELETE RESTRICT`.
- `calendar_connection_id` → `calendar_connections(id)` `ON DELETE SET NULL` *(definida en Bloque D)*.
- `created_by` → `user_profiles(id)` `ON DELETE SET NULL`.

### 4.5 Restricciones `UNIQUE`, `CHECK` y exclusión
- **Restricciones UNIQUE:**
  - Índice único parcial `idx_avail_blocks_ical_uid`: `UNIQUE (calendar_connection_id, external_uid) WHERE calendar_connection_id IS NOT NULL AND external_uid IS NOT NULL AND status = 'active'`.
- **Restricciones CHECK:**
  - `chk_avail_blocks_type`: `block_type IN ('manual', 'maintenance', 'ical', 'other')`
  - `chk_avail_blocks_source`: `source IN ('manual', 'airbnb_ical', 'booking_ical', 'other_ical')`
  - `chk_avail_blocks_status`: `status IN ('active', 'released')`
  - `chk_avail_blocks_dates`: `end_date > start_date`
  - `chk_avail_blocks_status_released`: `(status = 'released' AND released_at IS NOT NULL) OR (status = 'active' AND released_at IS NULL)`
  - `chk_avail_blocks_type_source_coherence`: matriz estricta de combinaciones válidas entre `block_type`, `source` y `calendar_connection_id`:
    - `block_type = 'manual'` → `source = 'manual' AND calendar_connection_id IS NULL`
    - `block_type = 'maintenance'` → `source = 'manual' AND calendar_connection_id IS NULL`
    - `block_type = 'ical'` → `source IN ('airbnb_ical', 'booking_ical', 'other_ical') AND calendar_connection_id IS NOT NULL`
    - `block_type = 'other'` → `(source = 'manual' AND calendar_connection_id IS NULL) OR (source = 'other_ical' AND calendar_connection_id IS NOT NULL)`
- **Restricción de exclusión GiST (dentro de `availability_blocks`):**
  - `excl_avail_blocks_no_overlap`: `EXCLUDE USING gist (unit_id WITH =, daterange(start_date, end_date, '[)') WITH &&) WHERE (status = 'active' AND block_type IN ('manual', 'maintenance'))`.

### 4.6 Sincronización iCal, conflictos y concurrencia
1. **Concurrencia obligatoria (`SELECT ... FOR UPDATE` sobre `units`):** toda operación que altere disponibilidad (confirmación de reserva, creación/edición de bloqueo `manual`/`maintenance`, o sincronización `ical`) bloquea primero la fila de la `unit` padre (`SELECT 1 FROM public.units WHERE id = p_unit_id FOR UPDATE`) y verifica solapamientos contra **ambas tablas** (`bookings` en `confirmed`/`checked_in` y `availability_blocks` en `active`) dentro de la misma transacción.
2. **Idempotencia y actualizaciones iCal:** cada evento entrante se identifica por `(calendar_connection_id, external_uid)`. Si ya existe un bloqueo `active`, actualiza `start_date`, `end_date` y `summary` si cambiaron en el feed.
3. **Eventos desaparecidos del feed:** cuando una sincronización completa exitosa finaliza, los bloqueos `ical` activos de esa `calendar_connection_id` cuyo `external_uid` ya no figura en el feed pasan a `status = 'released'`, `released_at = now()`, conservando el registro histórico.
4. **Conflictos con reservas confirmadas:** si un evento iCal nuevo o actualizado solapa con una reserva `confirmed`/`checked_in` existente en `bookings`, **no se aborta la sincronización completa**: el lote continúa con los demás eventos, ese conflicto se registra explícitamente en `calendar_sync_logs` (Bloque D) con detalle de fechas y `external_uid`, y se emite un `IntegrationEvent` para alertar al anfitrión sobre posible overbooking.

### 4.7–4.10 Índices, conservación y RLS
- `idx_avail_blocks_unit_active` sobre `(unit_id, start_date, end_date)` `WHERE status = 'active'`.
- Los bloqueos liberados pasan a `status = 'released'`, `released_at = now()` para conservar trazabilidad.
- RLS: `anon` sin acceso directo (consume disponibilidad agregada vía función pública sin PII); `authenticated` (`owner`, `admin`, `manager`) gestiona bloqueos de su organización.

---

## 5. Tabla: `guest_access_tokens`

### 5.1 Propósito y responsabilidad
Gestiona los enlaces únicos sin contraseña para que un huésped acceda exclusivamente a su reserva (`/p/[slug]/booking/[token]`) y al Conserje IA con contexto de su estadía. Nunca almacena el token en texto plano.

### 5.2 Clave primaria
- `id` (`uuid`, generada con `gen_random_uuid()`).

### 5.3 Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del registro de token. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `booking_id` | `uuid` | NO | — | Reserva única a la que da acceso. |
| `token_hash` | `text` | NO | — | Hash SHA-256 del token aleatorio criptográfico (256 bits). |
| `token_prefix` | `text` | NO | — | Primeros 8 caracteres del identificador/hash para soporte sin exponer el secreto. |
| `status` | `text` | NO | `'active'` | Estado (`active`, `revoked`, `expired`). |
| `expires_at` | `timestamptz` | NO | — | Vencimiento (ej. `check_out_date + interval '7 days'` o configurable). |
| `revoked_at` | `timestamptz` | SÍ | `NULL` | Fecha de revocación manual o por rotación. |
| `revoked_by` | `uuid` | SÍ | `NULL` | Usuario que revocó el token (cuando aplique). |
| `last_used_at` | `timestamptz` | SÍ | `NULL` | Último acceso validado del huésped. |
| `use_count` | `integer` | NO | `0` | Contador de accesos validados. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de emisión. |

### 5.4 Claves foráneas y `ON DELETE`
- `(booking_id, organization_id)` → `bookings(id, organization_id)` `ON DELETE CASCADE`.
- `revoked_by` → `user_profiles(id)` `ON DELETE SET NULL`.

### 5.5 Restricciones `UNIQUE` y `CHECK`
- `uq_guest_access_tokens_hash`: `UNIQUE (token_hash)` (búsqueda O(1) e imposibilidad de colisión).
- Índice único parcial `idx_guest_tokens_one_active_per_booking`: `UNIQUE (booking_id) WHERE status = 'active'` (asegura que cada reserva tenga como máximo 1 token activo; emitir uno nuevo revoca el anterior atómicamente).
- `chk_guest_tokens_status`: `status IN ('active', 'revoked', 'expired')`
- `chk_guest_tokens_hash_format`: `token_hash ~ '^[a-f0-9]{64}$'` (SHA-256 hexadecimal)
- `chk_guest_tokens_revoked_coherence`: `(status = 'revoked' AND revoked_at IS NOT NULL) OR (status <> 'revoked' AND revoked_at IS NULL)`
- `chk_guest_tokens_use_count`: `use_count >= 0`

### 5.6–5.10 Emisión, vencimiento, revocación, rotación y RLS
- `idx_guest_tokens_booking` sobre `(booking_id, created_at DESC)`.
- **Política de emisión:** prohibido emitir tokens para reservas en estado `pending`, `cancelled` o `expired`. Solo se emiten cuando `bookings.status IN ('confirmed', 'checked_in', 'checked_out')`.
- **Vencimiento:** por defecto `expires_at = (booking.check_out_date + interval '7 days')`, manteniendo la posibilidad de parametrizar el margen de días en `organizations` o `properties` a futuro sin alterar `guest_access_tokens`.
- **Revocación automática transaccional:** un trigger `AFTER UPDATE OF status` sobre `bookings` revoca inmediatamente (`status = 'revoked'`, `revoked_at = now()`) cualquier token `active` de esa reserva en el instante en que pase a `cancelled` o `expired` (o ante invalidación administrativa), sin depender de procesos periódicos.
- **Rotación:** una RPC transaccional marca `status = 'revoked', revoked_at = now()` en cualquier token `active` previo de esa `booking_id` e inserta el nuevo `token_hash`.
- **Validación server-side y alcance de acceso por estado de reserva:**
  - `anon` **no tiene ningún acceso** (`SELECT`/`INSERT`/`UPDATE`/`DELETE`) sobre `guest_access_tokens`.
  - La validación ocurre exclusivamente en servidor calculando `SHA-256(raw_token)` y verificando `status = 'active' AND expires_at > now()` y `booking.status IN ('confirmed', 'checked_in', 'checked_out')` (nunca se expone `token_hash` ni se usa como credencial pública).
  - **Alcance estricto de datos devueltos (únicamente de esa `booking_id`):**
    - `confirmed`: fechas, unidad asignada, estado de reserva/pago, reglas, `address_private` e instrucciones de check-in (según ventana configurada) y Conserje IA contextual.
    - `checked_in`: acceso completo a estadía actual, `address_private`, check-in/out y Conserje IA contextual.
    - `checked_out`: resumen histórico de estadía y acceso a dejar reseña (mientras el token siga vigente).
  - `authenticated`: `owner`, `admin`, `manager` de `organization_id` pueden listar metadatos (`token_prefix`, `status`, `expires_at`, `last_used_at`, nunca `token_hash`) y revocar/rotar tokens.

---

## 6. Revisión de consistencia (Bloque C ↔ Bloques A y B)

### 6.1 Mecanismo unificado anti-overbooking y concurrencia
Como una restricción `EXCLUDE` en PostgreSQL opera sobre una sola tabla, la coherencia entre `bookings` y `availability_blocks` se garantiza combinando:
1. **`EXCLUDE USING gist` en `bookings`** (`WHERE status IN ('confirmed', 'checked_in')`).
2. **`EXCLUDE USING gist` en `availability_blocks`** (`WHERE status = 'active' AND block_type IN ('manual', 'maintenance')`).
3. **Bloqueo de fila sobre `units` (`SELECT 1 FROM public.units WHERE id = p_unit_id FOR UPDATE`)**: toda operación transaccional que confirme una reserva `pending`, cree una reserva `confirmed` o cree/active un bloqueo en `availability_blocks` bloquea primero la fila de la `unit` padre, revalida solapamientos contra **ambas tablas** (`bookings` en `confirmed`/`checked_in` y `availability_blocks` en `active`) usando `daterange(..., '[)') && daterange(..., '[)')`, y recién entonces escribe y hace `COMMIT`. Esto serializa peticiones concurrentes sobre la misma unidad.

### 6.2 Dependencias de claves foráneas compuestas y seguridad multi-tenant (`organizations` ↔ `organization_memberships` ↔ Bloque C)
- `guests`, `bookings`, `booking_guests`, `availability_blocks` y `guest_access_tokens` propagan `organization_id` directo con `ON DELETE RESTRICT` hacia `organizations(id)` (y `ON DELETE CASCADE` solo en hijos estrictos como `booking_guests` y `guest_access_tokens` desde `bookings`).
- **Integridad cruzada entre tenants:**
  - `bookings` valida `(property_id, organization_id)` → `properties`, `(unit_id, organization_id)` → `units`, `(unit_id, property_id)` → `units` y `(confirmed_by_membership_id, organization_id)` → `organization_memberships`.
  - `booking_guests` valida `(booking_id, organization_id)` → `bookings` y `(guest_id, organization_id)` → `guests`.
  - `availability_blocks` valida `(property_id, organization_id)`, `(unit_id, organization_id)` y `(unit_id, property_id)`.
  - `guest_access_tokens` valida `(booking_id, organization_id)` → `bookings`.
- **Aislamiento RLS por rol (`organization_memberships`):**
  - `anon`: **cero acceso directo** a las 5 tablas del Bloque C (solo consume rangos agregados sin PII vía RPC segura y crea solicitudes `pending` vía Route Handler validado).
  - `owner`, `admin`, `manager`: acceso completo a su `organization_id` mediante las funciones `app_private.has_active_org_role`.
  - `housekeeping` y `maintenance`: sin acceso a `guests`, `guest_access_tokens` ni datos financieros de `bookings` (solo consultarán lo estrictamente operativo a través de `operational_tasks` en Bloque E).
- **Compatibilidad con Bloque B:** `bookings` expone `UNIQUE (id, property_id)` para `property_reviews (booking_id, property_id)`.

### 6.3 Índices clave (parciales y no únicos)
- `idx_guests_org_email` y `idx_guests_org_phone` (índices no únicos de búsqueda y detección de posibles duplicados `WHERE ... AND status = 'active'`).
- `idx_bookings_external_ref_unique` (`UNIQUE WHERE external_reference IS NOT NULL`).
- `idx_bookings_pending_expires` (`WHERE status = 'pending'`).
- `idx_booking_guests_one_primary` (`UNIQUE WHERE is_primary = true`).
- `idx_avail_blocks_ical_uid` (`UNIQUE WHERE calendar_connection_id IS NOT NULL AND external_uid IS NOT NULL AND status = 'active'`).
- `idx_guest_tokens_one_active_per_booking` (`UNIQUE WHERE status = 'active'`).

### 6.4 Operaciones que requieren triggers o funciones transaccionales
1. **Creación atómica de reserva + huésped principal**: inserta `bookings` y `booking_guests (is_primary = true)` en una única transacción, validando `1 <= guests_count <= units.max_guests`.
2. **Confirmación atómica `pending` → `confirmed`**: bloquea `units` (`FOR UPDATE`), verifica expiración (`48 h`), membresía activa autorizada (`confirmed_by_membership_id`), presencia de titular en `booking_guests` y no solapamiento contra `bookings` + `availability_blocks`.
3. **Integridad de huésped principal y `guests_count`**: trigger `DEFERRABLE` que impide dejar una reserva sin titular + RPC para cambiar titular + sincronización de acompañantes.
4. **Creación/edición de bloqueos y sincronización iCal**: bloquea `units` (`FOR UPDATE`), valida solapamientos, realiza upsert idempotente por `external_uid`, libera eventos ausentes y registra conflictos iCal en `calendar_sync_logs`.
5. **Emisión, rotación y revocación automática de `guest_access_tokens`**: trigger en `bookings` al cancelar/expirar + RPC de rotación.
6. **Expiración de `pending` a 48 h**: `pg_cron` + validación perezosa al confirmar.

---

## 7. Decisiones del Bloque C actualizadas para aprobación

1. **Detección de duplicados en `guests` sin unicidad rígida**: se eliminan los `UNIQUE` sobre email y teléfono para permitir contactos compartidos, manteniendo índices de búsqueda y advertencia en UI sin fusión automática.
2. **Bloqueos iCal vs. `EXCLUDE` estricto**: `EXCLUDE` estricto solo en `manual`/`maintenance`; los eventos `ical` se validan transaccionalmente registrando conflictos en `calendar_sync_logs` sin abortar toda la sincronización.
3. **Vencimiento de `guest_access_tokens`**: `check_out_date + interval '7 days'` por defecto, extensible por configuración futura sin cambiar el modelo.

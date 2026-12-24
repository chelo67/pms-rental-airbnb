# FASE 2.3.2 — BLOQUE F: FAQs, Conserje IA, Integraciones, Auditoría y Suscripciones

**Proyecto:** PMS SaaS multi-tenant `pms-rental-airbnb`  
**Versión:** Especificación técnica 1.0 (lista para revisión consolidada)  
**Referencias:** `docs/ARCHITECTURE.md` (Fase 2.2), `docs/PHASE_2_3_1_ENTITIES_RELATIONSHIPS.md` (Fase 2.3.1), `docs/PHASE_2_3_2_DATABASE_SCHEMA.md` (Bloques A y B), `docs/PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_C_PRD.md` (Bloque C), `docs/PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_D_PRD.md` (Bloque D, *en revisión*), `docs/PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_E.md` (Bloque E, *en revisión*).

---

## 1. Objetivo y alcance

Este documento especifica de forma completa las siete tablas del **Bloque F** en PostgreSQL / Supabase:

1. `property_faqs`
2. `concierge_conversations`
3. `concierge_messages`
4. `integration_events`
5. `audit_logs`
6. `plans`
7. `subscriptions`

> **Restricción de alcance:** Diseño exclusivamente documental. No contiene SQL ejecutable ni migraciones, no modifica tablas existentes, no altera bloques aprobados ni implementa código de aplicación.

---

## 2. Especificación detallada de tablas

### 2.1 Tabla: `property_faqs`

- **Propósito:** Almacena preguntas frecuentes y respuestas localizadas (`ES`/`EN`/`PT`) por propiedad para alimentar el Conserje IA y la sección pública de información útil. No contiene datos privados de huéspedes ni reservas.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la FAQ. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `property_id` | `uuid` | NO | — | Propiedad asociada. |
| `question` | `jsonb` | NO | — | Pregunta localizada (`{es, en, pt}`). |
| `answer` | `jsonb` | NO | — | Respuesta localizada (`{es, en, pt}`). |
| `category` | `text` | NO | `'general'` | Categoría (`general`, `checkin`, `checkout`, `amenities`, `rules`, `location`, `transport`, `payment`, `other`). |
| `display_order` | `integer` | NO | `0` | Orden de presentación. |
| `is_active` | `boolean` | NO | `true` | Solo las activas alimentan el conserje y la web pública. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |
| `deleted_at` | `timestamptz` | SÍ | `NULL` | Baja lógica. |

#### Claves foráneas, restricciones e índices
- **FKs:**
  - `organization_id` → `organizations(id)` `ON DELETE RESTRICT`
  - `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`
- **UNIQUE parciales (anti-duplicado por idioma normalizado):**
  - `uq_property_faqs_q_es`: `UNIQUE (property_id, lower(trim(question->>'es'))) WHERE is_active = true AND deleted_at IS NULL AND question ? 'es'`
  - `uq_property_faqs_q_en`: `UNIQUE (property_id, lower(trim(question->>'en'))) WHERE is_active = true AND deleted_at IS NULL AND question ? 'en'`
  - `uq_property_faqs_q_pt`: `UNIQUE (property_id, lower(trim(question->>'pt'))) WHERE is_active = true AND deleted_at IS NULL AND question ? 'pt'`
- **CHECK:**
  - `chk_property_faqs_question_jsonb`: `app_private.is_valid_localized_text(question, true)` (misma función del Bloque B: solo claves `es`/`en`/`pt`, valores `string` no vacíos tras `trim`, al menos 1 idioma).
  - `chk_property_faqs_answer_jsonb`: `app_private.is_valid_localized_text(answer, true)`.
  - `chk_property_faqs_category`: `category IN ('general', 'checkin', 'checkout', 'amenities', 'rules', 'location', 'transport', 'payment', 'other')`.
  - `chk_property_faqs_display_order`: `display_order >= 0`.
  - `chk_property_faqs_deleted_active`: `deleted_at IS NULL OR is_active = false` (una FAQ eliminada lógicamente no puede permanecer activa).
- **Índices:**
  - `idx_property_faqs_org_prop_order` sobre `(organization_id, property_id, is_active, display_order)`.
  - `idx_property_faqs_public_active` sobre `(property_id, display_order)` `WHERE is_active = true AND deleted_at IS NULL`.
- **RLS y acceso:**
  - `anon`: **sin `SELECT` directo** sobre la tabla. La lectura pública pasa por RPC controlada `public.get_public_property_faqs(p_property_id)` (`SECURITY DEFINER`, `SET search_path = ''`, propietario `postgres`, `EXECUTE` solo a `anon` y `authenticated`, sin columnas privadas) validando `app_private.is_published_property(p_property_id)` y filtrando `is_active = true AND deleted_at IS NULL`.
  - `authenticated`: `SELECT` para miembros activos de `organization_id` (`owner`, `admin`, `manager`); `INSERT`/`UPDATE` (incluyendo baja lógica) solo para `owner`, `admin` y `manager`. `housekeeping` y `maintenance` sin permisos de escritura. `DELETE` físico revocado.

---

### 2.2 Tabla: `concierge_conversations`

- **Propósito:** Registra sesiones de conversación entre huéspedes y el Conserje IA, vinculadas a una propiedad y opcionalmente a una reserva, huésped y `guest_access_token` del Bloque C.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la conversación. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `property_id` | `uuid` | NO | — | Propiedad consultada. |
| `booking_id` | `uuid` | SÍ | `NULL` | Reserva asociada (`NULL` en consultas públicas generales). |
| `guest_id` | `uuid` | SÍ | `NULL` | Huésped asociado (opcional). |
| `guest_access_token_id` | `uuid` | SÍ | `NULL` | Token de acceso del Bloque C que originó/autoriza la sesión. |
| `conversation_token_hash` | `text` | SÍ | `NULL` | Hash SHA-256 del token propio de conversación (nunca texto plano). |
| `status` | `text` | NO | `'active'` | Estado (`active`, `closed`, `expired`, `revoked`). |
| `language` | `text` | NO | `'es'` | Idioma activo de la conversación (`es`, `en`, `pt`). |
| `started_at` | `timestamptz` | NO | `now()` | Inicio de la conversación. |
| `last_message_at` | `timestamptz` | SÍ | `NULL` | Último mensaje registrado. |
| `closed_at` | `timestamptz` | SÍ | `NULL` | Fecha de cierre o revocación. |
| `expires_at` | `timestamptz` | SÍ | `NULL` | Fecha límite de vigencia de la sesión. |
| `metadata` | `jsonb` | NO | `'{}'::jsonb` | Metadatos no sensibles (canal, estado de handoff, flags de UI). |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Claves foráneas, restricciones e índices
- **FKs compuestas:**
  - `organization_id` → `organizations(id)` `ON DELETE RESTRICT`
  - `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`
  - `(booking_id, organization_id)` → `bookings(id, organization_id)` `ON DELETE RESTRICT`
  - `(guest_id, organization_id)` → `guests(id, organization_id)` `ON DELETE RESTRICT`
  - `(guest_access_token_id, organization_id, booking_id)` → `guest_access_tokens(id, organization_id, booking_id)` `ON DELETE RESTRICT` *(clave candidata `UNIQUE (id, organization_id, booking_id)` documentada formalmente en `PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_C_PRD.md` como ajuste de compatibilidad previo a migraciones; garantiza que el token pertenezca a la misma organización y a la misma reserva sin rediseñar el Bloque C)*.
- **Coherencia adicional (trigger/RPC):** cuando `booking_id IS NOT NULL`, verificar que `bookings.property_id = property_id`; y cuando además `guest_id IS NOT NULL`, verificar que exista vínculo en `booking_guests` entre `booking_id` y `guest_id`. Si `guest_access_token_id IS NOT NULL`, `booking_id` es obligatorio (`CHECK`).
- **UNIQUE:**
  - `uq_concierge_conv_id_org`: `UNIQUE (id, organization_id)` (consumida por `concierge_messages`).
  - `uq_concierge_conv_token_hash`: índice único parcial `UNIQUE (conversation_token_hash) WHERE conversation_token_hash IS NOT NULL`.
- **CHECK:**
  - `chk_concierge_conv_status`: `status IN ('active', 'closed', 'expired', 'revoked')`
  - `chk_concierge_conv_language`: `language IN ('es', 'en', 'pt')`
  - `chk_concierge_conv_token_hash`: `conversation_token_hash IS NULL OR conversation_token_hash ~ '^[a-f0-9]{64}$'`
  - `chk_concierge_conv_token_requires_booking`: `guest_access_token_id IS NULL OR booking_id IS NOT NULL`
  - `chk_concierge_conv_dates`: `(last_message_at IS NULL OR last_message_at >= started_at) AND (closed_at IS NULL OR closed_at >= started_at) AND (expires_at IS NULL OR expires_at >= started_at)`
  - `chk_concierge_conv_closed_status`: `(status = 'closed' AND closed_at IS NOT NULL) OR (status <> 'closed')`
  - `chk_concierge_conv_metadata_obj`: `jsonb_typeof(metadata) = 'object'`
- **Índices:**
  - `idx_concierge_conv_org_prop` sobre `(organization_id, property_id, started_at DESC)`
  - `idx_concierge_conv_booking` sobre `(booking_id)` `WHERE booking_id IS NOT NULL`
  - `idx_concierge_conv_guest` sobre `(guest_id)` `WHERE guest_id IS NOT NULL`
  - `idx_concierge_conv_status_expires` sobre `(status, expires_at)` `WHERE status = 'active'`
- **Reglas y seguridad:**
  - Un trigger sobre `guest_access_tokens` revoca en cascada (`status = 'revoked'`, `closed_at = now()`) toda conversación vinculada cuando el token del huésped pasa a `revoked` o `expired`.
  - Conversaciones en `closed`, `expired` o `revoked` no aceptan nuevos mensajes (validado en backend y trigger `BEFORE INSERT` en `concierge_messages`).
  - Rate limiting por IP / token aplicado en Next.js (`/api/concierge`) para evitar creación abusiva de sesiones.
  - **RLS:** `anon` **sin acceso directo** (`SELECT`/`INSERT`/`UPDATE`/`DELETE` denegados; todo pasa por `/api/concierge` server-side). `authenticated`: `SELECT` solo para `owner`, `admin` y `manager` de `organization_id` (prohibido para `housekeeping` y `maintenance`). Escrituras directas revocadas.

---

### 2.3 Tabla: `concierge_messages`

- **Propósito:** Almacena en orden cronológico los mensajes individuales (públicos e internos) de cada conversación del Conserje IA. Registros estrictamente **inmutables**.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del mensaje. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `conversation_id` | `uuid` | NO | — | Conversación a la que pertenece. |
| `role` | `text` | NO | — | Rol (`user`, `assistant`, `system`, `tool`). |
| `content` | `text` | NO | — | Contenido del mensaje (sin claves API ni secretos). |
| `content_type` | `text` | NO | `'text'` | Tipo (`text`, `tool_call`, `tool_result`, `handoff`). |
| `language` | `text` | SÍ | `NULL` | Idioma del mensaje (`es`, `en`, `pt`). |
| `model` | `text` | SÍ | `NULL` | Identificador del modelo OpenAI (si aplica). |
| `prompt_tokens` | `integer` | SÍ | `NULL` | Tokens de entrada reportados por el proveedor. |
| `completion_tokens` | `integer` | SÍ | `NULL` | Tokens de salida reportados por el proveedor. |
| `total_tokens` | `integer` | SÍ | `NULL` | Total de tokens consumidos. |
| `metadata` | `jsonb` | NO | `'{}'::jsonb` | Metadatos no sensibles (latencia, ids de tool call, flags). |
| `created_at` | `timestamptz` | NO | `now()` | Fecha/hora de registro. |

#### Claves foráneas, restricciones e índices
- **FK:** `(conversation_id, organization_id)` → `concierge_conversations(id, organization_id)` `ON DELETE RESTRICT`.
- **CHECK:**
  - `chk_concierge_msg_role`: `role IN ('user', 'assistant', 'system', 'tool')`
  - `chk_concierge_msg_content_type`: `content_type IN ('text', 'tool_call', 'tool_result', 'handoff')`
  - `chk_concierge_msg_language`: `language IS NULL OR language IN ('es', 'en', 'pt')`
  - `chk_concierge_msg_content_non_empty`: `char_length(trim(content)) > 0`
  - `chk_concierge_msg_tokens_non_negative`: `(prompt_tokens IS NULL OR prompt_tokens >= 0) AND (completion_tokens IS NULL OR completion_tokens >= 0) AND (total_tokens IS NULL OR total_tokens >= 0)`
  - `chk_concierge_msg_total_tokens`: `prompt_tokens IS NULL OR completion_tokens IS NULL OR total_tokens IS NULL OR total_tokens = (prompt_tokens + completion_tokens)`
  - `chk_concierge_msg_metadata_obj`: `jsonb_typeof(metadata) = 'object'`
- **Índices:**
  - `idx_concierge_msg_conv_created` sobre `(conversation_id, created_at ASC, id ASC)` (paginación por cursor cronológica).
  - `idx_concierge_msg_org_created` sobre `(organization_id, created_at DESC)`.
- **Inmutabilidad y seguridad:**
  - Trigger `BEFORE UPDATE OR DELETE` que aborta cualquier modificación o borrado ordinario.
  - `anon`: sin acceso directo; el endpoint `/api/concierge` devuelve al huésped **únicamente** mensajes `role IN ('user', 'assistant')` de su conversación validada. Mensajes `system` y `tool` **jamás** se exponen al cliente.
  - `authenticated`: `SELECT` filtrado por `organization_id` para `owner`, `admin` y `manager` (`housekeeping` y `maintenance` denegados). `INSERT`, `UPDATE`, `DELETE` directos revocados para `anon` y `authenticated` (solo backend autorizado `service_role`).

---

### 2.4 Tabla: `integration_events`

- **Propósito:** Cola transaccional (*outbox*) y registro operativo de eventos de integración entre Next.js, n8n y servicios externos (distinto de `calendar_sync_logs` del Bloque D, que audita específicamente sincronizaciones `.ics`).
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del evento. |
| `organization_id` | `uuid` | SÍ | `NULL` | Organización (`NULL` solo para eventos globales del sistema). |
| `event_type` | `text` | NO | — | Tipo de evento (ej. `booking.requested`, `booking.confirmed`, `concierge.handoff`, `ical.conflict`). |
| `source` | `text` | NO | — | Origen (`nextjs`, `n8n`, `supabase`, `external`). |
| `destination` | `text` | SÍ | `NULL` | Destino esperado (ej. `n8n`, `email`, `webhook`). |
| `entity_type` | `text` | SÍ | `NULL` | Entidad relacionada (`booking`, `incident`, `operational_task`, `conversation`, etc.). |
| `entity_id` | `uuid` | SÍ | `NULL` | UUID de la entidad relacionada. |
| `idempotency_key` | `text` | SÍ | `NULL` | Clave de idempotencia (obligatoria en eventos idempotentes). |
| `payload` | `jsonb` | NO | `'{}'::jsonb` | Payload validado y minimizado (sin secretos ni credenciales). |
| `status` | `text` | NO | `'pending'` | Estado (`pending`, `processing`, `success`, `failed`, `retrying`, `cancelled`). |
| `attempts` | `integer` | NO | `0` | Intentos ejecutados. |
| `max_attempts` | `integer` | NO | `5` | Límite máximo de reintentos. |
| `next_retry_at` | `timestamptz` | SÍ | `NULL` | Próximo intento programado (backoff exponencial). |
| `locked_until` | `timestamptz` | SÍ | `NULL` | Lease para recuperar eventos `processing` abandonados. |
| `processed_at` | `timestamptz` | SÍ | `NULL` | Fecha de cierre exitoso/definitivo. |
| `last_error` | `text` | SÍ | `NULL` | Error resumido y sanitizado del último intento. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Claves foráneas, restricciones e índices
- **FK:** `organization_id` → `organizations(id)` `ON DELETE RESTRICT`.
- **UNIQUE parcial (idempotencia):** `uq_integration_events_idempotency`: `UNIQUE (source, idempotency_key) WHERE idempotency_key IS NOT NULL`.
- **CHECK:**
  - `chk_int_events_status`: `status IN ('pending', 'processing', 'success', 'failed', 'retrying', 'cancelled')`
  - `chk_int_events_source`: `source IN ('nextjs', 'n8n', 'supabase', 'external')`
  - `chk_int_events_attempts`: `attempts >= 0 AND max_attempts >= 1 AND attempts <= max_attempts`
  - `chk_int_events_payload_obj`: `jsonb_typeof(payload) = 'object'`
  - `chk_int_events_type_non_blank`: `char_length(trim(event_type)) > 0`
- **Índices:**
  - `idx_int_events_pending_retry` sobre `(status, next_retry_at)` `WHERE status IN ('pending', 'retrying')` (consumo rápido del worker/outbox).
  - `idx_int_events_processing_lease` sobre `(locked_until)` `WHERE status = 'processing'` (recuperación de leases expirados).
  - `idx_int_events_org_created` sobre `(organization_id, created_at DESC)` `WHERE organization_id IS NOT NULL`.
  - `idx_int_events_type_created` sobre `(event_type, created_at DESC)`.
- **Seguridad y retención:**
  - `anon`: denegado totalmente.
  - `authenticated`: sin acceso directo de escritura (`INSERT`/`UPDATE`/`DELETE` revocados). Lectura administrativa futura restringida a `owner`/`admin` de `organization_id` mediante RPC/vista sanitizada; eventos globales (`organization_id IS NULL`) exclusivos de `service_role`.
  - Webhooks entrantes verifican firma HMAC + timestamp anti-replay.
  - **Retención:** payloads detallados y `last_error` de eventos `success` pueden archivarse/depurarse tras 90 días (conservando metadatos o resumen); eventos `failed` se conservan al menos 180 días.

---

### 2.5 Tabla: `audit_logs`

- **Propósito:** Registro histórico inmutable (*append-only*) de acciones críticas realizadas por usuarios, procesos automáticos e integraciones.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del registro. |
| `organization_id` | `uuid` | SÍ | `NULL` | Organización (`NULL` solo para acciones globales de plataforma). |
| `actor_type` | `text` | NO | — | Tipo de actor (`user`, `system`, `integration`). |
| `actor_user_id` | `uuid` | SÍ | `NULL` | Usuario (`user_profiles.id`) cuando `actor_type = 'user'`. |
| `actor_membership_id` | `uuid` | SÍ | `NULL` | Membresía que ejecutó la acción dentro de `organization_id`. |
| `action` | `text` | NO | — | Acción en formato `entidad.verbo` (ej. `booking.confirmed`, `task.reopened`). |
| `entity_type` | `text` | NO | — | Entidad afectada. |
| `entity_id` | `uuid` | SÍ | `NULL` | UUID de la entidad afectada. |
| `description` | `text` | SÍ | `NULL` | Descripción legible opcional. |
| `old_values` | `jsonb` | SÍ | `NULL` | Campos relevantes previos (minimizados, sin PII excesiva ni secretos). |
| `new_values` | `jsonb` | SÍ | `NULL` | Campos relevantes nuevos. |
| `metadata` | `jsonb` | NO | `'{}'::jsonb` | Contexto adicional no sensible (ej. `source`, `request_id`). |
| `ip_address` | `inet` | SÍ | `NULL` | IP de origen cuando exista. |
| `user_agent` | `text` | SÍ | `NULL` | User-Agent truncado cuando exista. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha/hora inmutable del evento. |

#### Claves foráneas, restricciones e índices
- **FKs:**
  - `organization_id` → `organizations(id)` `ON DELETE RESTRICT`
  - `actor_user_id` → `user_profiles(id)` `ON DELETE SET NULL`
  - `(actor_membership_id, organization_id)` → `organization_memberships(id, organization_id)` `ON DELETE RESTRICT`
- **CHECK:**
  - `chk_audit_actor_type`: `actor_type IN ('user', 'system', 'integration')`
  - `chk_audit_actor_coherence`: `(actor_type = 'user' AND actor_user_id IS NOT NULL) OR (actor_type IN ('system', 'integration') AND actor_user_id IS NULL AND actor_membership_id IS NULL)`
  - `chk_audit_membership_requires_org`: `actor_membership_id IS NULL OR organization_id IS NOT NULL` *(cuando `actor_membership_id` no es `NULL`, `organization_id` es obligatorio; los eventos globales `system` o `integration` conservan `organization_id = NULL`)*
  - `chk_audit_action_non_blank`: `char_length(trim(action)) > 0 AND char_length(trim(entity_type)) > 0`
  - `chk_audit_jsonb_objects`: `(old_values IS NULL OR jsonb_typeof(old_values) = 'object') AND (new_values IS NULL OR jsonb_typeof(new_values) = 'object') AND jsonb_typeof(metadata) = 'object'`
- **Integridad de correspondencia `actor_user_id` ↔ `actor_membership_id` (trigger `BEFORE INSERT`):**
  - La FK compuesta `(actor_membership_id, organization_id)` → `organization_memberships(id, organization_id)` garantiza que la membresía pertenezca a `organization_id`.
  - Adicionalmente, un trigger `BEFORE INSERT` verifica que, cuando `actor_type = 'user'` y `actor_membership_id IS NOT NULL`, el `user_id` de esa fila en `organization_memberships` coincida exactamente con `NEW.actor_user_id` (sin requerir modificar el Bloque A para añadir una nueva clave única). Los eventos `system` e `integration` se insertan libremente sin membresía de usuario.
- **Índices:**
  - `idx_audit_org_created` sobre `(organization_id, created_at DESC)` `WHERE organization_id IS NOT NULL`
  - `idx_audit_entity_created` sobre `(entity_type, entity_id, created_at DESC)`
  - `idx_audit_actor_created` sobre `(actor_user_id, created_at DESC)` `WHERE actor_user_id IS NOT NULL`
- **Inmutabilidad y seguridad:**
  - Trigger `BEFORE UPDATE OR DELETE` que **siempre aborta** cualquier modificación o borrado (protegiendo también contra errores accidentales de procesos de aplicación).
  - `anon`: denegado. `authenticated`: `SELECT` solo para `owner`, `admin` y `manager` sobre su `organization_id` (`organization_id IS NOT NULL`); `housekeeping` y `maintenance` denegados. `INSERT`/`UPDATE`/`DELETE` directos revocados para `anon` y `authenticated` (solo backend controlado / triggers internos).
  - Estrategia futura: preparada para particionamiento mensual por `created_at` si el volumen crece, sin añadir complejidad en el MVP.

---

### 2.6 Tabla: `plans`

- **Propósito:** Catálogo global de planes comerciales del SaaS (sin `organization_id`).
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del plan. |
| `code` | `text` | NO | — | Código estable y único (`free`, `starter`, `pro`, `enterprise`). |
| `name` | `jsonb` | NO | — | Nombre localizado (`{es, en, pt}`). |
| `description` | `jsonb` | SÍ | `NULL` | Descripción localizada (`{es, en, pt}`). |
| `price_monthly` | `numeric(12,2)` | NO | `0.00` | Precio mensual de referencia. |
| `price_yearly` | `numeric(12,2)` | SÍ | `NULL` | Precio anual de referencia. |
| `currency` | `text` | NO | `'USD'` | Código ISO 4217 (3 letras mayúsculas). |
| `max_properties` | `integer` | SÍ | `NULL` | Límite de propiedades (`NULL` = ilimitado). |
| `max_units` | `integer` | SÍ | `NULL` | Límite de unidades (`NULL` = ilimitado). |
| `max_users` | `integer` | SÍ | `NULL` | Límite de usuarios/membresías (`NULL` = ilimitado). |
| `max_bookings_per_month` | `integer` | SÍ | `NULL` | Límite mensual de reservas (`NULL` = ilimitado). |
| `features` | `jsonb` | NO | `'{}'::jsonb` | Flags de funcionalidades (ej. `ai_concierge`, `ical_sync`). |
| `is_active` | `boolean` | NO | `true` | Disponible para nuevas suscripciones. |
| `is_public` | `boolean` | NO | `true` | Visible en la landing comercial `/`. |
| `display_order` | `integer` | NO | `0` | Orden de exhibición. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Restricciones, índices y seguridad
- **UNIQUE:** `uq_plans_code`: `UNIQUE (code)`.
- **CHECK:**
  - `chk_plans_code_format`: `code ~ '^[a-z0-9]+(?:_[a-z0-9]+)*$'`
  - `chk_plans_prices`: `price_monthly >= 0 AND (price_yearly IS NULL OR price_yearly >= 0)`
  - `chk_plans_currency`: `currency ~ '^[A-Z]{3}$'`
  - `chk_plans_limits`: `(max_properties IS NULL OR max_properties >= 1) AND (max_units IS NULL OR max_units >= 1) AND (max_users IS NULL OR max_users >= 1) AND (max_bookings_per_month IS NULL OR max_bookings_per_month >= 1)`
  - `chk_plans_jsonb`: `app_private.is_valid_localized_text(name, true) AND (description IS NULL OR app_private.is_valid_localized_text(description, true)) AND jsonb_typeof(features) = 'object'`
  - `chk_plans_display_order`: `display_order >= 0`
- **Índice:** `idx_plans_active_public` sobre `(is_active, is_public, display_order)`.
- **RLS:** `SELECT` para `authenticated` limitado a `is_active = true AND is_public = true` (y lectura pública de `/` mediante RPC `get_public_plans()` con columnas comerciales explícitas). Escritura denegada a `anon` y `authenticated` (exclusiva de administración de plataforma / `service_role`).

---

### 2.7 Tabla: `subscriptions`

- **Propósito:** Registra el historial y la suscripción vigente de cada organización a un plan del SaaS, congelando importe y moneda al momento de la contratación.
- **Clave primaria:** `id` (`uuid`, `DEFAULT gen_random_uuid()`).

#### Campos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la suscripción. |
| `organization_id` | `uuid` | NO | — | Organización suscriptora. |
| `plan_id` | `uuid` | NO | — | Plan contratado. |
| `status` | `text` | NO | `'trialing'` | Estado (`trialing`, `active`, `past_due`, `cancelled`, `expired`, `suspended`). |
| `billing_period` | `text` | NO | `'monthly'` | Período (`monthly`, `yearly`, `custom`). |
| `currency` | `text` | NO | `'USD'` | Moneda congelada ISO 4217. |
| `amount` | `numeric(12,2)` | NO | `0.00` | Importe congelado (snapshot comercial). |
| `plan_snapshot` | `jsonb` | NO | — | Snapshot inmutable de las condiciones del plan al crear la suscripción (límites, funcionalidades, restricciones y versión/identificación comercial). |
| `trial_starts_at` | `timestamptz` | SÍ | `NULL` | Inicio de prueba. |
| `trial_ends_at` | `timestamptz` | SÍ | `NULL` | Fin de prueba. |
| `current_period_starts_at` | `timestamptz` | SÍ | `NULL` | Inicio del período actual. |
| `current_period_ends_at` | `timestamptz` | SÍ | `NULL` | Fin del período actual. |
| `cancel_at_period_end` | `boolean` | NO | `false` | Indica cancelación diferida al cierre del período. |
| `cancelled_at` | `timestamptz` | SÍ | `NULL` | Fecha en que se solicitó la cancelación. |
| `ended_at` | `timestamptz` | SÍ | `NULL` | Fecha efectiva de finalización (`cancelled`/`expired`). |
| `external_provider` | `text` | SÍ | `NULL` | Proveedor futuro (ej. `stripe`, `mercadopago`). |
| `external_customer_id` | `text` | SÍ | `NULL` | ID externo de cliente. |
| `external_subscription_id` | `text` | SÍ | `NULL` | ID externo de suscripción. |
| `metadata` | `jsonb` | NO | `'{}'::jsonb` | Metadatos no sensibles. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Claves foráneas, restricciones e índices
- **FKs:**
  - `organization_id` → `organizations(id)` `ON DELETE RESTRICT`
  - `plan_id` → `plans(id)` `ON DELETE RESTRICT`
- **Restricción única parcial (una sola suscripción vigente por organización en el MVP):**
  - `uq_subscriptions_one_current`: `UNIQUE (organization_id) WHERE status IN ('trialing', 'active', 'past_due', 'suspended')`.
- **UNIQUE parcial para ID externo:** `uq_subscriptions_external`: `UNIQUE (external_provider, external_subscription_id) WHERE external_provider IS NOT NULL AND external_subscription_id IS NOT NULL`.
- **CHECK:**
  - `chk_subscriptions_status`: `status IN ('trialing', 'active', 'past_due', 'cancelled', 'expired', 'suspended')`
  - `chk_subscriptions_period`: `billing_period IN ('monthly', 'yearly', 'custom')`
  - `chk_subscriptions_currency`: `currency ~ '^[A-Z]{3}$'`
  - `chk_subscriptions_amount`: `amount >= 0`
  - `chk_subscriptions_trial_dates`: `trial_starts_at IS NULL OR trial_ends_at IS NULL OR trial_ends_at >= trial_starts_at`
  - `chk_subscriptions_period_dates`: `current_period_starts_at IS NULL OR current_period_ends_at IS NULL OR current_period_ends_at >= current_period_starts_at`
  - `chk_subscriptions_cancelled_coherence`: `(status = 'cancelled' AND cancelled_at IS NOT NULL) OR (status <> 'cancelled' AND (cancel_at_period_end = true OR cancelled_at IS NULL))`
  - `chk_subscriptions_plan_snapshot_obj`: `jsonb_typeof(plan_snapshot) = 'object'`
  - `chk_subscriptions_metadata_obj`: `jsonb_typeof(metadata) = 'object'`
- **Estructura y uso de `plan_snapshot` (snapshot comercial en el MVP):**
  - Se genera **una sola vez al crear la suscripción** copiando la configuración vigente de `plans` (sin sistema complejo de versionado de planes):
    ```json
    {
      "plan_code": "pro",
      "plan_name": { "es": "Pro", "en": "Pro", "pt": "Pro" },
      "limits": {
        "max_properties": 10,
        "max_units": 30,
        "max_users": 10,
        "max_bookings_per_month": null
      },
      "features": { "ai_concierge": true, "ical_sync": true },
      "restrictions": {},
      "config_version": "2026-12-22",
      "captured_at": "2026-12-22T16:40:00Z"
    }
    ```
  - **Inmutabilidad histórica:** no se actualiza automáticamente cuando cambie `plans`; un trigger o política de backend impide sobrescribir `plan_snapshot` en actualizaciones ordinarias.
  - **Consulta de condiciones contratadas:** para evaluar límites, funcionalidades habilitadas y condiciones históricas de una suscripción existente, el backend consulta `subscriptions.plan_snapshot` (junto con `amount` y `currency`) en lugar de leer los valores actuales de `plans`.
- **Índices:**
  - `idx_subscriptions_org_status` sobre `(organization_id, status)`
  - `idx_subscriptions_period_ends` sobre `(current_period_ends_at)` `WHERE status IN ('trialing', 'active', 'past_due')`
  - `idx_subscriptions_external_ref` sobre `(external_provider, external_subscription_id)` `WHERE external_subscription_id IS NOT NULL`
- **RLS:** `anon` denegado; `authenticated` (`owner`, `admin`) con `SELECT` sobre su `organization_id` (resto de roles sin acceso financiero); `INSERT`, `UPDATE`, `DELETE` directos **revocados** (los cambios de plan/estado se ejecutan exclusivamente desde backend autorizado y se registran en `audit_logs`).

---

## 3. Matriz resumida de permisos RLS (Bloque F)

| Tabla | `anon` | `owner` / `admin` | `manager` | `housekeeping` / `maintenance` | Backend (`service_role` / RPC) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `property_faqs` | Solo vía RPC pública | `SELECT`, `INSERT`, `UPDATE` | `SELECT`, `INSERT`, `UPDATE` | Sin escritura | Lectura/gestión autorizada |
| `concierge_conversations` | Denegado | `SELECT` | `SELECT` | Denegado | Control completo (`/api/concierge`) |
| `concierge_messages` | Denegado | `SELECT` | `SELECT` | Denegado | `INSERT` + lectura filtrada (inmutable) |
| `integration_events` | Denegado | Lectura sanitizada (opcional RPC) | Denegado | Denegado | Control completo (outbox / n8n) |
| `audit_logs` | Denegado | `SELECT` (org) | `SELECT` (org) | Denegado | `INSERT` inmutable únicamente |
| `plans` | Solo vía RPC pública | `SELECT` (públicos activos) | `SELECT` (públicos activos) | `SELECT` (públicos activos) | Gestión global |
| `subscriptions` | Denegado | `SELECT` (propia org) | Denegado | Denegado | Control completo + `audit_logs` |

---

## 4. Compatibilidad, incompatibilidades detectadas y decisiones precisadas

### Verificación contra Bloques A–E
- **Bloque A (aprobado):** compatibilidad completa con `organizations(id)`, `user_profiles(id)` y `organization_memberships(id, organization_id)`.
- **Bloque B (aprobado):** compatibilidad completa con `properties(id, organization_id)` y la función `app_private.is_published_property` / `app_private.is_valid_localized_text`.
- **Bloque C (aprobado):** compatibilidad con `guests(id, organization_id)`, `bookings(id, organization_id)` y `guest_access_tokens(id, organization_id, booking_id)`.
  - **Ajuste de compatibilidad documentado en Bloque C:** se agregó formalmente la clave candidata `UNIQUE (id, organization_id, booking_id)` en `guest_access_tokens` dentro de `PHASE_2_3_2_DATABASE_SCHEMA_BLOCK_C_PRD.md` para soportar la FK compuesta de `concierge_conversations`, sin alterar reglas de negocio ni estructura funcional del Bloque C.
- **Bloques D y E (*en revisión, no asumidos como aprobados*):** `integration_events` está claramente separado de `calendar_sync_logs` (Bloque D), y `audit_logs` puede registrar eventos sobre `operational_tasks` e `incidents` (Bloque E) vía `(entity_type, entity_id)`.

### Decisiones técnicas precisadas en este documento
1. **Unicidad de FAQs por idioma:** tres índices únicos parciales independientes sobre `lower(trim(question->>'es'|'en'|'pt'))` para evitar preguntas duplicadas activas sin crear una tabla de traducciones extra.
2. **Lease en `integration_events`:** se añade `locked_until` (`timestamptz`) para recuperar automáticamente eventos que queden en `processing` por caídas de n8n o timeouts.
3. **Suscripción vigente única en el MVP:** `UNIQUE (organization_id) WHERE status IN ('trialing', 'active', 'past_due', 'suspended')`, conservando el historial previo en `cancelled`/`expired`.

# FASE 2.3.2 — Diseño Detallado de Tablas y Campos (PostgreSQL / Supabase)

**Proyecto:** PMS SaaS multi-tenant para gestión de alojamientos turísticos (`pms-rental-airbnb`)  
**Referencias:** `docs/ARCHITECTURE.md` (Fase 2.2) y `docs/PHASE_2_3_1_ENTITIES_RELATIONSHIPS.md` (Fase 2.3.1).  
**Estado:** En progreso por bloques. **Bloque A: Aprobado. Actualmente completado: Bloque B** (pendiente de revisión y aprobación antes de continuar con el Bloque C).

---

## Estado de avance por bloques

| Bloque | Tablas incluidas | Estado |
| :--- | :--- | :--- |
| **Bloque A** | `organizations`, `user_profiles`, `organization_memberships` | **Aprobado** |
| **Bloque B** | `properties`, `units`, `property_media`, `amenities`, `property_amenities`, `property_rules`, `property_reviews` | **Completado (en revisión)** |
| **Bloque C** | `guests`, `bookings`, `booking_guests`, `availability_blocks`, `guest_access_tokens` | Pendiente |
| **Bloque D** | `unit_rate_rules`, `calendar_connections`, `calendar_sync_logs` | Pendiente |
| **Bloque E** | `operational_tasks`, `incidents` | Pendiente |
| **Bloque F** | `property_faqs`, `concierge_conversations`, `concierge_messages`, `integration_events`, `audit_logs`, `plans`, `subscriptions` | Pendiente |

---

## BLOQUE A — Núcleo SaaS, Usuarios y Multi-Tenancy

### 1. Tabla: `organizations`

- **Nombre definitivo:** `organizations`
- **Propósito:** Raíz de aislamiento multi-tenant del sistema. Representa a cada anfitrión independiente, gestor o agencia que administra uno o más alojamientos, concentrando su configuración general (moneda, zona horaria, contacto y estado).
- **Clave primaria:** `id` (`uuid`, generada con `gen_random_uuid()`).

#### Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la organización. |
| `name` | `text` | NO | — | Nombre comercial o visible de la organización. |
| `slug` | `text` | NO | — | Identificador URL-safe único de la organización. |
| `default_currency` | `text` | NO | `'USD'` | Código ISO 4217 de 3 letras (ej. `USD`, `ARS`, `BRL`, `EUR`). |
| `timezone` | `text` | NO | `'America/Argentina/Buenos_Aires'` | Zona horaria IANA válida predeterminada para operación y reportes. |
| `contact_email` | `text` | SÍ | `NULL` | Email administrativo de la organización. |
| `contact_phone` | `text` | SÍ | `NULL` | Teléfono/WhatsApp general de la organización. |
| `status` | `text` | NO | `'active'` | Estado operativo (`active`, `suspended`, `archived`). |
| `created_by` | `uuid` | SÍ | `NULL` | Usuario fundador (`user_profiles.id`). |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización (mantenida por trigger). |
| `deleted_at` | `timestamptz` | SÍ | `NULL` | Marca temporal de baja lógica (`archived`). |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:**
  - `created_by` → `user_profiles(id)` `ON DELETE SET NULL` (garantiza que la organización conserve su historial aunque el perfil fundador se anonimice o desvincule).
- **Restricciones UNIQUE:**
  - `uq_organizations_slug`: `UNIQUE (slug)`
- **Restricciones CHECK:**
  - `chk_organizations_name_not_blank`: `char_length(trim(name)) > 0`
  - `chk_organizations_slug_format`: `slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`
  - `chk_organizations_currency_iso`: `default_currency ~ '^[A-Z]{3}$'`
  - `chk_organizations_status`: `status IN ('active', 'suspended', 'archived')`
  - `chk_organizations_status_deleted_coherence`: `(status = 'archived' AND deleted_at IS NOT NULL) OR (status IN ('active', 'suspended') AND deleted_at IS NULL)` — garantiza coherencia estricta entre el estado y la marca de baja lógica.
- **Validación de `timezone` (IANA):**
  - Un regex no valida identificadores reales (ej. aceptaría `"Foo/Bar"`). Por ello, la validez de `timezone` se comprobará mediante trigger `BEFORE INSERT OR UPDATE OF timezone` consultando el catálogo nativo de PostgreSQL `pg_timezone_names` (verificando existencia como zona IANA canónica), complementado con validación Zod en Next.js.
- **Índices recomendados:**
  - Índice único implícito sobre `slug`.
  - Índice parcial `idx_organizations_active` sobre `(id)` `WHERE deleted_at IS NULL AND status = 'active'`.
- **Relación con otras entidades:**
  - `1:N` con `organization_memberships`, `properties`, `units`, `guests`, `bookings`, `availability_blocks`, `calendar_connections`, `operational_tasks`, `incidents`, `concierge_conversations`, `integration_events`, `audit_logs` y `subscriptions`.
- **Proceso transaccional de creación (Organización + Creador + Primera Membresía):**
  - La creación de una organización **debe ejecutarse de forma atómica** mediante una función/RPC transaccional en PostgreSQL (invocada por usuario autenticado):
    1. Verifica que exista `(select auth.uid())` y su `user_profiles`.
    2. Inserta el registro en `organizations` con `created_by = auth.uid()`, `status = 'active'`, `deleted_at = NULL`.
    3. En la misma transacción inserta al creador en `organization_memberships` con `role = 'owner'`, `status = 'active'`, `joined_at = now()`, `invited_by_membership_id = NULL`.
  - Esto evita estados huérfanos (organizaciones sin `owner`) y resuelve el problema de `INSERT ... RETURNING` bajo RLS antes de que exista la primera membresía.
- **Criterios de eliminación y conservación histórica:**
  - **Borrado físico prohibido** desde la aplicación: no se define política RLS de `DELETE` para `anon` ni `authenticated`.
  - **Baja lógica:** archivar una organización implica establecer de forma atómica `status = 'archived'` y `deleted_at = now()`, bloqueando operaciones nuevas mientras se preserva el historial completo de reservas, auditoría y facturación. Una suspensión temporal usa `status = 'suspended'` manteniendo `deleted_at = NULL`.
- **Consideraciones de seguridad y RLS:**
  - RLS habilitado; acceso denegado a `anon`.
  - `SELECT` permitido a `authenticated` únicamente si posee membresía activa (`status = 'active'`) en `organization_memberships` para esa organización (evaluado vía función auxiliar no recursiva).
  - `UPDATE` restringido a miembros activos con rol `owner` o `admin` (y nunca sobre organizaciones archivadas, salvo reactivación controlada).
  - `INSERT` directo bloqueado o canalizado exclusivamente por la función transaccional de creación de organización.

---

### 2. Tabla: `user_profiles`

- **Nombre definitivo:** `user_profiles`
- **Propósito:** Perfil de usuario en el esquema `public` vinculado 1:1 con `Supabase Auth`, permitiendo gestionar datos operativos y de visualización sin exponer `auth.users` ni perder trazabilidad histórica si la cuenta de autenticación se desactiva o elimina.
- **Clave primaria:** `id` (`uuid`, asignada al crear el perfil con el mismo UUID inicial de `auth.users.id`).

#### Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | — | Identificador estable del perfil en el PMS (inicialmente igual a `auth.users.id`). |
| `auth_user_id` | `uuid` | SÍ | `NULL` | Vínculo a `auth.users(id)`. Pasa a `NULL` si la cuenta Auth se purga tras anonimización. |
| `email` | `text` | NO | — | Correo normalizado en minúsculas (sincronizado desde `auth.users`). |
| `full_name` | `text` | NO | `''` | Nombre visible en el PMS y asignaciones. |
| `avatar_url` | `text` | SÍ | `NULL` | URL o path en Storage del avatar. |
| `phone` | `text` | SÍ | `NULL` | Teléfono de contacto operativo. |
| `preferred_language` | `text` | NO | `'es'` | Idioma preferido (`es`, `en`, `pt`). |
| `status` | `text` | NO | `'active'` | Estado del perfil (`active`, `deactivated`, `anonymized`). |
| `deactivated_at` | `timestamptz` | SÍ | `NULL` | Fecha de desactivación o anonimización. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de alta del perfil. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:**
  - `auth_user_id` → `auth.users(id)` `ON DELETE SET NULL` (evita que un borrado en `auth.users` destruya por cascada perfiles referenciados en auditoría, tareas u organizaciones).
- **Restricciones UNIQUE:**
  - `uq_user_profiles_auth_user_id`: `UNIQUE (auth_user_id)` (garantiza relación 1:1 mientras el usuario Auth exista).
  - **Sin `UNIQUE(email)` redundante:** se elimina la restricción `UNIQUE(email)` literal y se conserva únicamente el índice único funcional sobre `lower(email)` para evitar redundancia y duplicados por mayúsculas/minúsculas.
- **Restricciones CHECK:**
  - `chk_user_profiles_language`: `preferred_language IN ('es', 'en', 'pt')`
  - `chk_user_profiles_email_normalized`: `email = lower(trim(email))`
  - `chk_user_profiles_status`: `status IN ('active', 'deactivated', 'anonymized')`
  - `chk_user_profiles_status_deactivated_coherence`: `(status = 'active' AND deactivated_at IS NULL) OR (status IN ('deactivated', 'anonymized') AND deactivated_at IS NOT NULL)`
- **Índices recomendados:**
  - `idx_user_profiles_email_lower` (`UNIQUE` sobre `(lower(email))` `WHERE status <> 'anonymized'`).
- **Relación con otras entidades:**
  - `1:1` opcional con `auth.users` (vía `auth_user_id`).
  - `1:N` con `organization_memberships`.
  - `1:N` opcional con `organizations` (como `created_by`).
- **Estrategia de eliminación, desactivación y anonimización de usuarios:**
  - **No se usa `ON DELETE CASCADE` desde `auth.users`:** en un PMS con historial de auditoría, reservas y tareas operativas, un borrado en cascada destruiría trazabilidad crítica.
  - **Flujo estándar (Desactivación):** se deshabilita el login en Supabase Auth y se actualiza `user_profiles.status = 'deactivated'`, `deactivated_at = now()`, suspendiendo sus membresías activas.
  - **Flujo legal / GDPR (Anonimización de `email` sin recuperación ni colisiones):** si una cuenta debe purgarse de `auth.users`, un proceso backend ejecuta primero la anonimización del perfil:
    - `email` se reemplaza por un identificador sintético irreversible derivado del propio `id` del perfil (ej. `'anonymized+' || id::text || '@anonymized.local'`), cumpliendo:
      1. No conserva ni deriva del email personal original (imposible recuperarlo desde datos históricos).
      2. Mantiene `email` como `NOT NULL`.
      3. Cumple la normalización (`email = lower(trim(email))`).
      4. Evita colisiones con cualquier otro perfil existente o futuro (ya que `id` es UUID único y el índice único parcial `idx_user_profiles_email_lower` excluye además `status = 'anonymized'`, permitiendo que esa persona vuelva a registrarse con su email real en el futuro).
    - Se limpian/redacta `full_name = 'Usuario anonimizado'`, `phone = NULL`, `avatar_url = NULL`, se fija `status = 'anonymized'`, `deactivated_at = now()`, y recién entonces se elimina el registro en `auth.users` dejando `auth_user_id = NULL` sin romper ninguna clave foránea histórica.
- **Consideraciones de seguridad y RLS (exposición de PII y directorio operativo):**
  - RLS habilitado; acceso denegado a `anon`.
  - PostgreSQL RLS controla acceso por **fila** y no por columna; por ello, exponer toda la fila de `user_profiles` a cualquier co-miembro expondría `email` y `phone` innecesariamente a roles operativos básicos (`housekeeping`, `maintenance`).
  - **Por qué NO es viable una vista `security_invoker`:** una vista `WITH (security_invoker = true)` evalúa las políticas RLS de `user_profiles` con los permisos del usuario que la consulta; si RLS deniega `SELECT` directo sobre `user_profiles` a `housekeeping` y `maintenance`, la vista devolvería 0 filas para sus compañeros de equipo.
  - **Solución segura (función de lectura controlada):**
    - `SELECT` directo sobre `user_profiles`: permitido únicamente para el **propio usuario** (`(select auth.uid()) = auth_user_id`) y para roles de gestión (`owner`, `admin`, `manager`) de organizaciones compartidas activas.
    - **Directorio acotado para personal operativo:** se expone una función controlada de solo lectura (`public.get_organization_member_directory(p_organization_id uuid)`) marcada `SECURITY DEFINER` con `SET search_path = ''`, que:
      1. Verifica internamente mediante `(select auth.uid())` que el solicitante sea miembro activo de `p_organization_id` (si no lo es, devuelve vacío o error).
      2. Proyecta **exclusivamente** `id`, `full_name` y `avatar_url` (junto con `role` de la membresía), **nunca** `email` ni `phone`.
      3. Otorga `EXECUTE` únicamente a `authenticated` (revocado de `PUBLIC` y `anon`).
    - `UPDATE`: permitido únicamente al propio usuario sobre campos no sensibles de perfil (sin permitirle alterar `status`, `auth_user_id` ni `deactivated_at`). Nunca usar `user_metadata` para decisiones de autorización.

---

### 3. Tabla: `organization_memberships`

- **Nombre definitivo:** `organization_memberships`
- **Propósito:** Tabla puente N:M entre `organizations` y `user_profiles`. Gestiona pertenencia, **rol**, estado operativo e **invitaciones** dentro de una organización.
- **Clave primaria:** `id` (`uuid`, generada con `gen_random_uuid()`).

#### Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la membresía. |
| `organization_id` | `uuid` | NO | — | Organización a la que pertenece. |
| `user_id` | `uuid` | SÍ | `NULL` | Usuario miembro (`user_profiles.id`). Es `NULL` solo mientras `status = 'invited'` para usuarios aún no registrados. |
| `role` | `text` | NO | — | Rol (`owner`, `admin`, `manager`, `housekeeping`, `maintenance`). |
| `status` | `text` | NO | `'invited'` | Estado (`invited`, `active`, `suspended`, `cancelled`, `expired`). |
| `invited_email` | `text` | SÍ | `NULL` | Email destinatario cuando se crea una invitación (normalizado en minúsculas). |
| `invited_by_membership_id` | `uuid` | SÍ | `NULL` | Membresía del usuario que invitó (misma organización). |
| `invitation_token_hash` | `text` | SÍ | `NULL` | Hash SHA-256 del token de invitación (nunca texto plano). |
| `invited_at` | `timestamptz` | SÍ | `NULL` | Fecha de envío/reenvío de invitación. |
| `invitation_expires_at` | `timestamptz` | SÍ | `NULL` | Fecha de vencimiento de la invitación. |
| `joined_at` | `timestamptz` | SÍ | `NULL` | Momento de aceptación/activación. |
| `cancelled_at` | `timestamptz` | SÍ | `NULL` | Fecha de cancelación de la invitación. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:**
  - `organization_id` → `organizations(id)` `ON DELETE RESTRICT` (impide borrado físico en cascada accidental).
  - `user_id` → `user_profiles(id)` `ON DELETE RESTRICT` (se prioriza suspensión/anonimización sobre borrado físico).
  - **Clave foránea compuesta para `invited_by` (compatibilidad PostgreSQL):** `(invited_by_membership_id, organization_id)` → `organization_memberships(id, organization_id)` usando **`ON DELETE SET NULL (invited_by_membership_id)`** (sintaxis soportada desde PostgreSQL 15+, estándar en Supabase). Un `ON DELETE SET NULL` genérico sobre clave compuesta intentaría poner `organization_id` en `NULL` y fallaría por `NOT NULL`; especificar `(invited_by_membership_id)` pone en `NULL` únicamente la columna anulable manteniendo intacto `organization_id` y la integridad multi-tenant. *(Como política operativa, además, se deshabilita el borrado físico de membresías y se prioriza `status = 'suspended'`).*
- **Restricciones UNIQUE:**
  - `uq_org_memberships_org_user`: `UNIQUE (organization_id, user_id)` — garantiza que un usuario no pueda tener más de una membresía por organización (en PostgreSQL los valores `NULL` en `user_id` durante invitaciones no colisionan entre sí).
  - `uq_org_memberships_id_org`: `UNIQUE (id, organization_id)` — soporta claves foráneas compuestas tanto autorreferenciales (`invited_by_membership_id`) como desde `operational_tasks` (Bloque E).
- **Restricciones CHECK (combinaciones estrictas por estado):**
  - `chk_org_memberships_role`: `role IN ('owner', 'admin', 'manager', 'housekeeping', 'maintenance')`
  - `chk_org_memberships_status`: `status IN ('invited', 'active', 'suspended', 'cancelled', 'expired')`
  - `chk_org_memberships_user_presence`: define de forma estricta la combinación válida de `user_id`, `joined_at` y `cancelled_at` para cada uno de los cinco estados:
    - `invited`: `user_id IS NULL AND joined_at IS NULL AND cancelled_at IS NULL`
    - `active`: `user_id IS NOT NULL AND joined_at IS NOT NULL AND cancelled_at IS NULL`
    - `suspended`: `user_id IS NOT NULL AND joined_at IS NOT NULL AND cancelled_at IS NULL`
    - `cancelled`: `user_id IS NULL AND joined_at IS NULL AND cancelled_at IS NOT NULL` *(solo se cancelan invitaciones pendientes; las membresías activas pasan a `suspended`)*
    - `expired`: `user_id IS NULL AND joined_at IS NULL AND cancelled_at IS NULL`
  - `chk_org_memberships_invite_fields`: `(status = 'invited' AND invited_email IS NOT NULL AND invitation_token_hash IS NOT NULL AND invitation_expires_at IS NOT NULL) OR (status <> 'invited' AND invitation_token_hash IS NULL)` — asegura que no queden hashes activos en invitaciones canceladas, expiradas o ya aceptadas.
  - `chk_org_memberships_invited_email_lower`: `invited_email IS NULL OR invited_email = lower(trim(invited_email))`
- **Índices recomendados:**
  - `idx_org_memberships_user_active` sobre `(user_id, organization_id, role)` `WHERE status = 'active'`.
  - `idx_org_memberships_org_role` sobre `(organization_id, role)` `WHERE status = 'active'`.
  - `idx_org_memberships_active_invite_email` (`UNIQUE` sobre `(organization_id, lower(invited_email))` `WHERE status = 'invited'`) — impide duplicar invitaciones vigentes al mismo correo dentro de la organización, pero **permite volver a invitar al mismo email tras cancelar o expirar** una invitación previa.
  - `idx_org_memberships_invite_token_hash` sobre `(invitation_token_hash)` `WHERE status = 'invited'`.

#### Ciclo de vida de invitaciones y re-invitación al mismo email
Mantener las invitaciones dentro de `organization_memberships` evita crear una tabla paralela en el MVP y conserva la trazabilidad histórica completa:
1. **Creación:** un `owner` o `admin` crea la fila con `status = 'invited'`, `user_id = NULL`, `invited_email` normalizado, `role`, `invited_by_membership_id`, `invitation_token_hash` (hash del token aleatorio enviado por email vía n8n), `invited_at = now()` e `invitation_expires_at = now() + interval '7 days'`.
2. **Reenvío:** sobre la misma fila `invited`, actualiza `invitation_token_hash` (rotando el token anterior), `invited_at = now()` y renueva `invitation_expires_at`.
3. **Cancelación:** marca `status = 'cancelled'`, `cancelled_at = now()` y limpia únicamente `invitation_token_hash = NULL`, **conservando intactos los datos históricos de la invitación** (`invited_email`, `invited_at`, `invitation_expires_at`, `invited_by_membership_id`) junto con `user_id = NULL`.
4. **Vencimiento:** al intentar aceptar con `invitation_expires_at <= now()` (o mediante barrido periódico), marca `status = 'expired'` y limpia únicamente `invitation_token_hash = NULL`, **conservando los datos históricos de la invitación** (`invited_email`, `invited_at`, `invitation_expires_at`, `invited_by_membership_id`).
5. **Nueva invitación al mismo email tras cancelar o expirar:** como el índice único `idx_org_memberships_active_invite_email` aplica **solo** `WHERE status = 'invited'` y las filas `cancelled`/`expired` tienen `user_id IS NULL`, las invitaciones históricas permanecen intactas para auditoría y el sistema puede insertar una **nueva fila** `status = 'invited'` para ese mismo `invited_email` con un nuevo `id`, nuevo `invitation_token_hash` y nueva fecha de vencimiento.
6. **Aceptación:** una función/RPC transaccional valida el hash del token, comprueba `status = 'invited'` y vigencia, verifica que el email autenticado en Supabase Auth coincida con `invited_email` (y que ese `user_id` no tenga ya otra membresía en la misma organización), asigna `user_id`, pasa a `status = 'active'`, `joined_at = now()` y limpia `invitation_token_hash = NULL`.
7. **Reactivación de membresía suspendida:** una membresía en estado `suspended` puede volver a `active` mediante una operación autorizada (por `owner`/`admin`), manteniendo su `user_id` y **conservando el `joined_at` original** de ingreso.

#### Protección transaccional de último `owner` activo (con control de concurrencia)
- **Riesgo de concurrencia bajo `READ COMMITTED`:** si una organización tiene 2 propietarios activos y dos transacciones simultáneas (`T1` y `T2`) intentan degradar o suspender a uno cada una al mismo tiempo, una simple lectura `COUNT(*)` sin bloqueo vería `2` en ambas transacciones y permitiría que ambas confirmen, dejando la organización con `0` propietarios activos.
- **Mecanismo seguro con bloqueo de fila padre (`SELECT ... FOR UPDATE`):**
  - **Todas las operaciones** que degraden el rol de un `owner` activo, lo suspendan (`status <> 'active'`) o eliminen su fila de `organization_memberships` pasan obligatoriamente por el trigger `BEFORE UPDATE OR DELETE` sobre `organization_memberships` (incluyendo operaciones vía RPC o SQL directo).
  - Cuando la operación afecta a un `owner` activo (`OLD.role = 'owner' AND OLD.status = 'active'`), el mecanismo ejecuta estrictamente en este orden **dentro de la misma transacción**:
    1. **Adquiere primero el bloqueo:** ejecuta `SELECT 1 FROM public.organizations WHERE id = OLD.organization_id FOR UPDATE` **antes** de consultar la cantidad de `owner` activos.
    2. Si `organizations.status = 'archived'`, permite la operación (cierre controlado de la organización).
    3. **Comprueba después del bloqueo:** una vez adquirido el `FOR UPDATE`, consulta el conteo de otros registros en `public.organization_memberships` para `OLD.organization_id` con `role = 'owner' AND status = 'active' AND id <> OLD.id`.
    4. Con la fila de la organización bloqueada, las transacciones concurrentes `T1` y `T2` quedan **serializadas**: `T1` verifica que exista al menos otro `owner` activo y confirma (`COMMIT`, liberando el lock); `T2` despierta después, ve el estado ya confirmado por `T1` (solo queda `1` `owner` activo) y aborta con error explícito.

#### Consideraciones de seguridad, RLS y funciones `SECURITY DEFINER`
- **Problema de recursión RLS:** si una política `SELECT` sobre `organization_memberships` consulta directamente a `organization_memberships`, PostgreSQL entra en recursión infinita.
- **Arquitectura de funciones auxiliares `SECURITY DEFINER`:**
  - **Esquema privado no expuesto:** residen exclusivamente en un esquema interno (ej. `app_private`), excluido de los esquemas expuestos por la Data API de Supabase.
  - **Propietario de las funciones:** creadas y poseídas por el rol privilegiado de migración/administración de base de datos (ej. `postgres`), **nunca** por `authenticated` ni `anon`.
  - **Protección contra modificaciones:** ni `authenticated` ni `anon` tienen permisos `CREATE`, `ALTER` ni `DROP` sobre `app_private` ni sobre sus funciones.
  - **Restricción de `search_path`:** todas las funciones fijan explícitamente `SET search_path = ''` y califican cada tabla (`public.organization_memberships`, `public.user_profiles`), impidiendo ataques de resolución de objetos por `search_path`.
  - **Permisos `EXECUTE`:** `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon;` y `GRANT EXECUTE ... TO authenticated;` exclusivamente (nunca accesibles a `anon`).
  - **Validación interna estricta de `auth.uid()`:** ninguna función autoriza acceso por el simple hecho de recibir un `p_organization_id` como parámetro. Internamente siempre:
    1. Obtienen `v_uid := (select auth.uid())` y retornan `false` de inmediato si `v_uid IS NULL`.
    2. Verifican que exista un `user_profiles` activo (`auth_user_id = v_uid AND status = 'active'`) y una fila en `public.organization_memberships` para `(p_organization_id, user_id)` con `status = 'active'` (y el rol requerido en `has_active_org_role`).
- **Políticas sobre `organization_memberships`:**
  - Acceso totalmente denegado a `anon`.
  - `SELECT`: un usuario autenticado ve sus propias membresías, y miembros activos con rol `owner`, `admin` o `manager` pueden ver todas las membresías de su organización.
  - `INSERT` / `UPDATE` / `DELETE`: restringidos a `owner` y `admin` de esa organización (y solo el `owner` puede asignar, modificar o revocar el rol `owner`). La aceptación de invitaciones por token se canaliza mediante RPC transaccional controlada en servidor.

---

### Decisiones del Bloque A para aprobación

1. **Vínculo `user_profiles` ↔ `auth.users`**: usar `auth_user_id` con `ON DELETE SET NULL` + estado `active / deactivated / anonymized` y email sintético `anonymized+<id>@anonymized.local`, preservando integridad histórica sin conservar PII.
2. **Invitaciones dentro de `organization_memberships`**: resolver el ciclo completo (`invited`, `active`, `suspended`, `cancelled`, `expired`) con `user_id` anulable solo en invitaciones y re-invitación permitida tras cancelar/expirar mediante índice único parcial.
3. **Directorio de perfiles para personal operativo**: reemplazar la vista `security_invoker` (inviable por RLS sobre `user_profiles`) por una función controlada de solo lectura `get_organization_member_directory(p_organization_id)` que expone únicamente `id`, `full_name`, `avatar_url` y `role`.

---

## BLOQUE B — Propiedades y Unidades

### Arquitectura uniforme de acceso público (`/p/[slug]`) y RLS del Bloque B

Dado que `anon` **no** tiene `SELECT` directo sobre `public.properties` (para proteger `address_private`), ninguna política RLS de tablas hijas (`units`, `property_media`, `property_amenities`, `property_rules`, `property_reviews`) puede consultar `public.properties` bajo los permisos del invocador `anon`. Para resolverlo de forma uniforme y segura:

1. **Funciones auxiliares `SECURITY DEFINER` en esquema privado (`app_private`):**
   - `app_private.is_published_property(p_property_id uuid)` → retorna `boolean`: verifica si existe en `public.properties` un registro con `id = p_property_id AND status = 'published' AND deleted_at IS NULL`.
   - `app_private.is_public_active_unit(p_unit_id uuid, p_property_id uuid)` → retorna `boolean`: verifica que exista en `public.units` un registro `id = p_unit_id AND property_id = p_property_id AND status = 'active' AND deleted_at IS NULL` perteneciente a una propiedad que cumpla `status = 'published' AND deleted_at IS NULL`.
   - **Condiciones de seguridad obligatorias de estas funciones:**
     - **Esquema privado:** residen en `app_private` (excluido de la Data API de Supabase).
     - **Propietario privilegiado:** creadas y poseídas por `postgres` (rol de migración), nunca por `authenticated` ni `anon`.
     - **Restricción de `search_path`:** fijan `SET search_path = ''` y califican cada tabla (`public.properties`, `public.units`).
     - **Permisos `EXECUTE`:** `REVOKE ALL FROM PUBLIC;` y `GRANT EXECUTE ... TO anon, authenticated;`.
     - **Seguridad frente a manipulación de parámetros:** solo devuelven un `boolean` (`true`/`false`) sobre si una propiedad/unidad es pública; nunca retornan filas ni columnas (jamás exponen `address_private`) ni permiten leer datos privados de otra organización.
2. **Estrategia uniforme de entrega y permisos explícitos de las RPC públicas para `/p/[slug]`:**
   - **Para `properties`:** `anon` consume exclusivamente la RPC `public.get_public_property_by_slug(p_slug text)` (sin `SELECT` directo sobre `public.properties`).
   - **Para `units`, `property_media`, `property_amenities` (+ `amenities`), `property_rules` y `property_reviews`:**
     - Sus políticas RLS de `SELECT` para `anon` evalúan `app_private.is_published_property(property_id)` (y en `property_media`, además `unit_id IS NULL OR app_private.is_public_active_unit(unit_id, property_id)`; y en `property_reviews`, además `is_published = true`).
     - Adicionalmente, para optimizar la carga SSR de `/p/[slug]` en un único viaje, se expone la RPC pública de solo lectura `public.get_public_property_bundle(p_slug text)`.
   - **Seguridad y permisos obligatorios sobre ambas RPC (`get_public_property_by_slug` y `get_public_property_bundle`):**
     - `SECURITY DEFINER`, `SET search_path = ''`, poseídas por el rol privilegiado `postgres` (nunca `authenticated` ni `anon`). El propietario (`postgres`) conserva sus facultades inherentes como propietario de la función.
     - **Permisos `EXECUTE` estrictos:**
       1. Primero se revocan todos los permisos previos: `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated, service_role;`
       2. Luego se concede `EXECUTE` **exclusivamente** a `anon` y `authenticated`: `GRANT EXECUTE ON FUNCTION ... TO anon, authenticated;` (garantizando que ningún otro rol no autorizado tenga `EXECUTE` explícito).
     - **Proyección explícita de columnas (prohibido `SELECT *`):** ambas funciones listan explícitamente únicamente las columnas públicas permitidas, **excluyendo `address_private`**, `organization_id`, `deleted_at`, `booking_id` de reseñas y cualquier dato privado o interno.
     - **Filtros explícitos por colección en `get_public_property_bundle(p_slug)`:**
       1. *Propiedad:* `slug = p_slug AND status = 'published' AND deleted_at IS NULL` (si no existe, retorna nulo/vacío sin filtrar ni inferir borradores/archivadas).
       2. *Unidades:* `property_id = v_property_id AND status = 'active' AND deleted_at IS NULL` (ordenadas por `sort_order`).
       3. *Medios:* `property_id = v_property_id AND (unit_id IS NULL OR unit_id IN (unidades activas y no eliminadas de v_property_id))` (ordenados por `sort_order`).
       4. *Amenities:* `property_amenities` de `v_property_id` unidos a `amenities` con `amenities.is_active = true` (ordenados por `property_amenities.sort_order`).
       5. *Reglas:* `property_id = v_property_id AND is_active = true` (ordenadas por `sort_order`).
       6. *Reseñas:* `property_id = v_property_id AND is_published = true` (ordenadas por `published_at DESC`).
   - En ningún caso `anon` recibe permisos directos que permitan leer `address_private`, borradores, unidades inactivas/archivadas, reseñas no publicadas ni registros de otras organizaciones.

---

### Convención y matriz completa de validación JSONB multilingüe (Bloque B)

- **Regla estricta de objetos localizados (`app_private.is_valid_localized_text(val jsonb, require_non_empty boolean)`):**
  - El valor principal debe ser un objeto JSONB (`jsonb_typeof(val) = 'object'`).
  - Se permiten **únicamente** las claves `'es'`, `'en'` y `'pt'` (`(val - array['es','en','pt']) = '{}'::jsonb`).
  - **Toda clave presente** debe tener valor de tipo `string` (`jsonb_typeof(value) = 'string'`) **y** contenido válido no vacío tras aplicar `trim` (`char_length(trim(value)) > 0`). **No se admiten** traducciones presentes vacías (`""`) ni compuestas únicamente por espacios (`"   "`).
  - Los idiomas secundarios pueden omitirse (sin obligar a completar los tres idiomas).
  - Cuando el objeto completo es opcional (`require_non_empty = false`), se permite `{}` (o `NULL` si la columna admite `NULL`, ej. `custom_detail`, `author_origin`, `stay_date_label`).
  - Cuando el objeto es obligatorio (`require_non_empty = true`), debe existir **al menos un idioma** presente con contenido válido.
- **Arreglos de párrafos localizados (`app_private.is_valid_localized_text_array(val jsonb)`):**
  - Valida `jsonb_typeof(val) = 'array'` y que cada elemento cumpla `is_valid_localized_text(elem, true)` (al menos un idioma no vacío y ninguna clave presente vacía o con espacios).
- **Validación estricta de `properties.nearby_places` (`app_private.is_valid_nearby_places(val jsonb)`):**
  - Valida `jsonb_typeof(val) = 'array'` y que **cada elemento** sea un objeto JSONB con **exactamente estas tres propiedades obligatorias** (sin claves adicionales, faltantes ni `null`):
    1. `icon`: valor `string` (`jsonb_typeof(icon) = 'string'`) perteneciente al enum `('subway', 'market', 'cafe', 'bar', 'park')`.
    2. `place`: objeto localizado válido (`is_valid_localized_text(place, true)`), con al menos un idioma no vacío y sin traducciones vacías o solo espacios.
    3. `walk_minutes`: valor JSONB de tipo `number` (`jsonb_typeof(walk_minutes) = 'number'`) mayor o igual a cero (`>= 0`).
  - Rechaza explícitamente propiedades faltantes, tipos incorrectos, claves adicionales, cadenas vacías o valores `null` en cualquiera de las tres propiedades. Se mantiene como JSONB dentro de `properties` (sin tabla adicional).
- **Paridad PostgreSQL ↔ Next.js/Zod y pre-publicación (`draft` → `published`):** los esquemas Zod en Next.js aplican exactamente las mismas reglas (`z.string().trim().min(1)` en claves presentes, `.strict()` en objetos para rechazar claves extra, y `z.number().min(0)` en `walk_minutes`). Antes de publicar, el trigger/función valida que los campos obligatorios tengan contenido `string` no vacío en `properties.default_language` (sin exigir los tres idiomas completos).

| Tabla.Campo | Estructura esperada | Tipos permitidos | Claves permitidas | Obligatoriedad y blancos | Validación PostgreSQL | Validación Next.js / Zod |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `properties.name` | Objeto localizado | `object` con valores `string` | `es`, `en`, `pt` | **Obligatorio** (al menos 1 idioma no vacío en `draft`; `default_language` no vacío al publicar) | `CHECK (is_valid_localized_text(name, true))` + trigger publish | Zod localized string no vacío + longitud max |
| `properties.tagline` | Objeto localizado | `object` con valores `string` | `es`, `en`, `pt` | Opcional en `draft`; **obligatorio en `default_language` al publicar** | `CHECK (is_valid_localized_text(tagline, false))` + trigger publish | Zod localized string + trim |
| `properties.location_label` | Objeto localizado | `object` con valores `string` | `es`, `en`, `pt` | Opcional en `draft`; **obligatorio en `default_language` al publicar** | `CHECK (is_valid_localized_text(location_label, false))` + trigger publish | Zod localized string + trim |
| `properties.area_label` | Objeto localizado | `object` con valores `string` | `es`, `en`, `pt` | Opcional | `CHECK (is_valid_localized_text(area_label, false))` | Zod localized string |
| `properties.description_space` | Arreglo de objetos localizados | `array` de `object` (`string`) | `es`, `en`, `pt` por ítem | Opcional en `draft`; **al menos 1 párrafo no vacío en `default_language` al publicar** | `CHECK (is_valid_localized_text_array(description_space))` + trigger publish | Zod array de localized strings no vacíos |
| `properties.description_neighborhood` | Arreglo de objetos localizados | `array` de `object` (`string`) | `es`, `en`, `pt` por ítem | Opcional | `CHECK (is_valid_localized_text_array(description_neighborhood))` | Zod array de localized strings no vacíos |
| `properties.nearby_places` | Arreglo de objetos estructurados | `array` de `{icon, place, walk_minutes}` | `icon`, `place` (`es`/`en`/`pt`), `walk_minutes` | Opcional (ítems con `place` no vacío y `walk_minutes >= 0`) | `CHECK (is_valid_nearby_places(nearby_places))` | Zod enum `icon`, localized `place`, `number >= 0` |
| `units.name` | Objeto localizado | `object` con valores `string` | `es`, `en`, `pt` | **Obligatorio** (al menos 1 idioma no vacío; `default_language` al publicar) | `CHECK (is_valid_localized_text(name, true))` | Zod localized string no vacío |
| `units.beds_summary` | Objeto localizado | `object` con valores `string` | `es`, `en`, `pt` | Opcional | `CHECK (is_valid_localized_text(beds_summary, false))` | Zod localized string |
| `property_media.alt_text` | Objeto localizado | `object` con valores `string` | `es`, `en`, `pt` | Opcional | `CHECK (is_valid_localized_text(alt_text, false))` | Zod localized string |
| `amenities.label` | Objeto localizado | `object` con valores `string` | `es`, `en`, `pt` | **Obligatorio** (al menos 1 idioma no vacío) | `CHECK (is_valid_localized_text(label, true))` | Zod localized string no vacío |
| `property_amenities.custom_detail` | Objeto localizado | `object` con valores `string` (o `NULL`) | `es`, `en`, `pt` | Opcional | `CHECK (custom_detail IS NULL OR is_valid_localized_text(custom_detail, true))` | Zod optional localized string |
| `property_rules.title` | Objeto localizado | `object` con valores `string` | `es`, `en`, `pt` | **Obligatorio** (al menos 1 idioma no vacío) | `CHECK (is_valid_localized_text(title, true))` | Zod localized string no vacío |
| `property_rules.detail` | Objeto localizado | `object` con valores `string` | `es`, `en`, `pt` | **Obligatorio** (al menos 1 idioma no vacío) | `CHECK (is_valid_localized_text(detail, true))` | Zod localized string no vacío |
| `property_reviews.comment` | Objeto localizado | `object` con valores `string` | `es`, `en`, `pt` | **Obligatorio** (al menos 1 idioma no vacío) | `CHECK (is_valid_localized_text(comment, true))` | Zod localized string no vacío |
| `property_reviews.author_origin` | Objeto localizado | `object` con valores `string` (o `NULL`) | `es`, `en`, `pt` | Opcional | `CHECK (author_origin IS NULL OR is_valid_localized_text(author_origin, true))` | Zod optional localized string |
| `property_reviews.stay_date_label` | Objeto localizado | `object` con valores `string` (o `NULL`) | `es`, `en`, `pt` | Opcional | `CHECK (stay_date_label IS NULL OR is_valid_localized_text(stay_date_label, true))` | Zod optional localized string |

### 1. Tabla: `properties`

- **Nombre definitivo:** `properties`
- **Propósito:** Representa cada alojamiento o edificio administrado por una organización y da origen a su landing pública en `/p/[slug]`. Concentra la identidad pública, descripción multilingüe, ubicación, políticas generales y canales de contacto directo, evitando duplicar estos datos en cada unidad reservable.
- **Clave primaria:** `id` (`uuid`, generada con `gen_random_uuid()`).

#### Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la propiedad. |
| `organization_id` | `uuid` | NO | — | Organización propietaria. |
| `slug` | `text` | NO | — | Slug público único global para `/p/[slug]`. |
| `short_name` | `text` | NO | — | Nombre corto de marca (ej. `Loft Botánico`). |
| `name` | `jsonb` | NO | — | Título multilingüe (`{es, en, pt}`). |
| `tagline` | `jsonb` | NO | `'{}'::jsonb` | Subtítulo multilingüe (`{es, en, pt}`). |
| `description_space` | `jsonb` | NO | `'[]'::jsonb` | Arreglo de párrafos localizados sobre el espacio. |
| `description_neighborhood` | `jsonb` | NO | `'[]'::jsonb` | Arreglo de párrafos localizados sobre el barrio. |
| `location_label` | `jsonb` | NO | `'{}'::jsonb` | Etiqueta pública de ubicación (`Palermo Soho · Buenos Aires, Argentina`). |
| `area_label` | `jsonb` | NO | `'{}'::jsonb` | Etiqueta de zona (`Zona Plaza Serrano, Palermo Soho`). |
| `address_private` | `text` | SÍ | `NULL` | Dirección exacta (solo visible tras confirmar reserva o en PMS privado; nunca para `anon`). |
| `map_embed_url` | `text` | SÍ | `NULL` | URL pública aproximada de mapa embebido. |
| `nearby_places` | `jsonb` | NO | `'[]'::jsonb` | Puntos cercanos (`[{icon, place: {es,en,pt}, walk_minutes}]`). |
| `check_in_from` | `time` | NO | `'15:00'` | Hora estándar de check-in. |
| `check_out_until` | `time` | NO | `'11:00'` | Hora estándar de check-out. |
| `whatsapp_number` | `text` | SÍ | `NULL` | Teléfono WhatsApp para enlaces `wa.me` de contacto directo. |
| `instagram_handle` | `text` | SÍ | `NULL` | Usuario de Instagram (ej. `@loftbotanico.ba`). |
| `instagram_url` | `text` | SÍ | `NULL` | URL pública de Instagram. |
| `default_language` | `text` | NO | `'es'` | Idioma de respaldo de la propiedad (`es`, `en`, `pt`). |
| `status` | `text` | NO | `'draft'` | Estado de publicación (`draft`, `published`, `archived`). |
| `published_at` | `timestamptz` | SÍ | `NULL` | Marca temporal de la última publicación efectiva (`draft`/`archived` → `published`). |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |
| `deleted_at` | `timestamptz` | SÍ | `NULL` | Marca de baja lógica (`archived`). |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:**
  - `organization_id` → `organizations(id)` `ON DELETE RESTRICT`.
- **Restricciones UNIQUE:**
  - `uq_properties_slug`: `UNIQUE (slug)` (garantiza rutas `/p/[slug]` unívocas en todo el SaaS).
  - `uq_properties_id_org`: `UNIQUE (id, organization_id)` (clave única compuesta para garantizar que `units`, `operational_tasks` e `incidents` no puedan cruzar organizaciones).
- **Restricciones CHECK:**
  - `chk_properties_slug_format`: `slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`
  - `chk_properties_short_name_not_blank`: `char_length(trim(short_name)) > 0`
  - `chk_properties_default_language`: `default_language IN ('es', 'en', 'pt')`
  - `chk_properties_status`: `status IN ('draft', 'published', 'archived')`
  - `chk_properties_status_deleted_coherence`: `(status = 'archived' AND deleted_at IS NOT NULL) OR (status IN ('draft', 'published') AND deleted_at IS NULL)`
  - `chk_properties_jsonb_validation`: valida `name` (no vacío), `tagline`, `location_label`, `area_label`, `description_space`, `description_neighborhood` y `nearby_places` mediante las funciones `IMMUTABLE` definidas en la matriz JSONB del Bloque B (garantizando claves válidas y valores `string` reales).
  - `chk_properties_map_embed_url`: `map_embed_url IS NULL OR map_embed_url ~ '^https://(www\.)?(google\.com/maps|maps\.google\.com|openstreetmap\.org)/'` (exige HTTPS y proveedores de mapas permitidos).
  - `chk_properties_contact_non_empty`: `(whatsapp_number IS NULL OR char_length(trim(whatsapp_number)) > 0) AND (instagram_handle IS NULL OR char_length(trim(instagram_handle)) > 0)`
- **Índices recomendados:**
  - Índice único implícito sobre `slug` (resolución de `/p/[slug]`).
  - `idx_properties_org_status` sobre `(organization_id, status)` `WHERE deleted_at IS NULL` (cubre consultas de organización y estado).
- **Ciclo de publicación de propiedades y significado de `published_at`:**
  - **`published_at`:** representa la fecha/hora de la **última publicación efectiva** (permanece `NULL` mientras nunca haya sido publicada).
  - **Transiciones válidas:**
    - `draft` → `published`: valida requisitos mínimos mediante trigger/RPC antes de persistir: (1) `name`, `tagline`, `location_label` y al menos 1 párrafo de `description_space` completos en `default_language`; (2) al menos 1 unidad `active` en `units`; (3) al menos 1 recurso `image` en `property_media`. Fija `published_at = now()` y `deleted_at = NULL`.
    - `published` → `draft`: despublica `/p/[slug]` sin borrar datos ni afectar reservas existentes (`deleted_at` se mantiene `NULL` y `published_at` conserva la última fecha de publicación).
    - `published` / `draft` → `archived`: baja lógica (`deleted_at = now()`), retira la propiedad de `/p/[slug]` y conserva todo el historial.
    - `archived` → `draft` / `published`: reactivación permitida únicamente para `owner` y `admin` (limpia `deleted_at = NULL`; si pasa directamente a `published`, re-ejecuta todas las validaciones mínimas de publicación y actualiza `published_at = now()`).
- **Relaciones:** `N:1` con `organizations`; `1:N` con `units`, `property_media`, `property_amenities`, `property_rules`, `property_reviews`, `property_faqs`, `concierge_conversations`, `operational_tasks`.
- **Criterios de eliminación y conservación histórica:**
  - Borrado físico prohibido cuando existan unidades o reservas históricas (`ON DELETE RESTRICT`). Se archiva con `status = 'archived'` y `deleted_at = now()`, retirando la propiedad de la web pública.
- **Seguridad y RLS (protección obligatoria de `address_private`):**
  - PostgreSQL RLS opera por **fila** y no por columna; por ello, otorgar `SELECT` directo sobre `public.properties` al rol `anon` expondría `address_private` vía Data API.
  - **Arquitectura obligatoria aplicada:**
    1. **Sin `SELECT` directo para `anon` sobre `public.properties`:** se revoca `SELECT` de `anon` sobre `public.properties` (y no existe política RLS `anon` en la tabla base).
    2. **Proyección pública controlada:** la landing `/p/[slug]` consume una función/RPC `SECURITY DEFINER` controlada (`public.get_public_property_by_slug(p_slug text)`, `SET search_path = ''`, propiedad de `postgres`) o una vista pública propiedad de `postgres` (sin `security_invoker`) que filtra estrictamente `WHERE status = 'published' AND deleted_at IS NULL` y proyecta **únicamente** las columnas públicas, **excluyendo `address_private`**. Solo esta proyección tiene `GRANT` para `anon` y `authenticated`.
    3. **Personal autorizado (`authenticated`):** `SELECT` directo sobre `public.properties` permitido por RLS a miembros activos de `organization_id` (incluyendo `address_private` para operación); `INSERT`/`UPDATE` restringidos a `owner`, `admin` y `manager`.
    4. **Huésped con reserva confirmada:** recibe `address_private` exclusivamente desde un Route Handler / Server Component en Next.js tras validar `GuestAccessToken` (no revocado, vigente) y comprobar `booking.status IN ('confirmed', 'checked_in')`.

---

### 2. Tabla: `units`

- **Nombre definitivo:** `units`
- **Propósito:** Unidad física reservable dentro de una `Property` (ej. un departamento específico, una cabaña o una habitación; si la propiedad es un loft único como *Loft Botánico*, posee exactamente 1 unidad). Toda disponibilidad, tarifa base, calendario iCal, reserva y tarea operativa se vincula a `units`.
- **Clave primaria:** `id` (`uuid`, generada con `gen_random_uuid()`).

#### Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la unidad. |
| `organization_id` | `uuid` | NO | — | Organización propietaria (propagada para RLS directo e integridad). |
| `property_id` | `uuid` | NO | — | Propiedad a la que pertenece. |
| `code` | `text` | NO | — | Código interno/slug de unidad dentro de la propiedad (ej. `main`, `depto-3b`). |
| `name` | `jsonb` | NO | — | Nombre visible multilingüe (`{es, en, pt}`). |
| `unit_type` | `text` | NO | `'entire_place'` | Tipo (`entire_place`, `apartment`, `room`, `studio`, `cabin`). |
| `max_guests` | `smallint` | NO | `2` | Capacidad máxima de huéspedes. |
| `bedrooms` | `smallint` | NO | `1` | Cantidad de dormitorios. |
| `beds_summary` | `jsonb` | NO | `'{}'::jsonb` | Resumen multilingüe de camas (ej. `1 cama Queen + 1 sofá cama`). |
| `bathrooms` | `numeric(3,1)` | NO | `1.0` | Cantidad de baños (permite medios baños como `1.5`). |
| `base_nightly_rate` | `numeric(10,2)` | NO | — | Tarifa base por noche. |
| `cleaning_fee` | `numeric(10,2)` | NO | `0.00` | Tarifa única de limpieza. |
| `currency` | `text` | NO | `'USD'` | Moneda ISO 4217 (3 letras). |
| `min_nights` | `smallint` | NO | `1` | Estadía mínima por defecto. |
| `max_nights` | `smallint` | SÍ | `NULL` | Estadía máxima permitida (si aplica). |
| `sort_order` | `integer` | NO | `0` | Orden de presentación en propiedades multi-unidad. |
| `status` | `text` | NO | `'active'` | Estado operativo (`active`, `inactive`, `archived`). |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |
| `deleted_at` | `timestamptz` | SÍ | `NULL` | Marca de baja lógica (`archived`). |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:**
  - `organization_id` → `organizations(id)` `ON DELETE RESTRICT`.
  - **Clave foránea compuesta:** `(property_id, organization_id)` → `properties(id, organization_id)` `ON DELETE RESTRICT`. Garantiza en base de datos que una unidad nunca pueda asociarse a una propiedad de otra organización.
- **Restricciones UNIQUE:**
  - `uq_units_property_code`: `UNIQUE (property_id, code)`
  - `uq_units_id_org`: `UNIQUE (id, organization_id)` (clave compuesta usada por `bookings`, `availability_blocks`, `unit_rate_rules`, `calendar_connections`, `operational_tasks`, `incidents`).
  - `uq_units_id_property`: `UNIQUE (id, property_id)` (clave compuesta usada por `property_media` para evitar vincular medios a unidades de otra propiedad).
- **Restricciones CHECK:**
  - `chk_units_code_format`: `code ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`
  - `chk_units_type`: `unit_type IN ('entire_place', 'apartment', 'room', 'studio', 'cabin')`
  - `chk_units_capacity`: `max_guests >= 1 AND bedrooms >= 0 AND bathrooms >= 0`
  - `chk_units_rates`: `base_nightly_rate >= 0 AND cleaning_fee >= 0`
  - `chk_units_currency_iso`: `currency ~ '^[A-Z]{3}$'`
  - `chk_units_nights`: `min_nights >= 1 AND (max_nights IS NULL OR max_nights >= min_nights)`
  - `chk_units_status`: `status IN ('active', 'inactive', 'archived')`
  - `chk_units_status_deleted_coherence`: `(status = 'archived' AND deleted_at IS NOT NULL) OR (status IN ('active', 'inactive') AND deleted_at IS NULL)`
  - `chk_units_jsonb_validation`: `is_valid_localized_text(name, true) AND is_valid_localized_text(beds_summary, false)`
- **Índices recomendados:**
  - `idx_units_property_active` sobre `(property_id, sort_order)` `WHERE status = 'active' AND deleted_at IS NULL`.
  - `idx_units_org_active` sobre `(organization_id)` `WHERE status = 'active' AND deleted_at IS NULL`.
- **Relaciones:** `N:1` con `properties` y `organizations`; `1:N` con `bookings`, `availability_blocks`, `unit_rate_rules`, `calendar_connections`, `operational_tasks`, `incidents`, `property_media` (opcional).
- **Eliminación y conservación:** baja lógica (`archived` + `deleted_at`) para preservar reservas pasadas y métricas de ocupación.
- **Seguridad y RLS:**
  - `anon`: `SELECT` solo si `status = 'active' AND deleted_at IS NULL` y `app_private.is_published_property(property_id)` (sin requerir `SELECT` directo sobre `properties`).
  - `authenticated`: `SELECT` para miembros activos de `organization_id`; escritura (`INSERT`/`UPDATE`) para `owner`, `admin` y `manager`.

---

### 3. Tabla: `property_media`

- **Nombre definitivo:** `property_media`
- **Propósito:** Gestiona fotografías y videos (galería bento, lightbox y tour en video) almacenados en Supabase Storage, incluyendo foto de portada, orden de visualización y textos alternativos multilingües.
- **Clave primaria:** `id` (`uuid`, generada con `gen_random_uuid()`).

#### Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del recurso multimedia. |
| `property_id` | `uuid` | NO | — | Propiedad a la que pertenece. |
| `unit_id` | `uuid` | SÍ | `NULL` | Unidad específica (opcional, en propiedades multi-unidad). |
| `media_type` | `text` | NO | `'image'` | Tipo de medio (`image`, `video`). |
| `storage_bucket` | `text` | NO | `'property-media'` | Bucket en Supabase Storage. |
| `storage_path` | `text` | NO | — | Ruta del archivo dentro del bucket (o referencia controlada). |
| `poster_storage_path` | `text` | SÍ | `NULL` | Miniatura/póster opcional cuando `media_type = 'video'`. |
| `alt_text` | `jsonb` | NO | `'{}'::jsonb` | Descripción accesible multilingüe (`{es, en, pt}`). |
| `is_cover` | `boolean` | NO | `false` | Indica si es la imagen principal de portada. |
| `sort_order` | `integer` | NO | `0` | Posición en la galería. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de carga. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:**
  - `property_id` → `properties(id)` `ON DELETE CASCADE` (si se purga una propiedad sin historial, sus medios se limpian).
  - **Clave foránea compuesta opcional:** `(unit_id, property_id)` → `units(id, property_id)` `ON DELETE SET NULL (unit_id)` (PG 15+), impidiendo asignar una foto a una unidad de otra propiedad.
- **Restricciones UNIQUE:**
  - `uq_property_media_cover_property` (índice único parcial): `UNIQUE (property_id) WHERE is_cover = true AND unit_id IS NULL AND media_type = 'image'` (garantiza una única foto de portada por propiedad).
  - `uq_property_media_cover_unit` (índice único parcial): `UNIQUE (unit_id) WHERE is_cover = true AND unit_id IS NOT NULL AND media_type = 'image'` (garantiza una única foto de portada por unidad).
- **Restricciones CHECK:**
  - `chk_property_media_type`: `media_type IN ('image', 'video')`
  - `chk_property_media_cover_image_only`: `NOT is_cover OR media_type = 'image'`
  - `chk_property_media_poster_video_only`: `poster_storage_path IS NULL OR media_type = 'video'` (solo los videos admiten póster).
  - `chk_property_media_paths_non_empty`: `char_length(trim(storage_bucket)) > 0 AND char_length(trim(storage_path)) > 0 AND (poster_storage_path IS NULL OR char_length(trim(poster_storage_path)) > 0)`
  - `chk_property_media_sort_order`: `sort_order >= 0`
  - `chk_property_media_alt_jsonb`: `is_valid_localized_text(alt_text, false)`
- **Índices recomendados:**
  - `idx_property_media_gallery` sobre `(property_id, unit_id, sort_order)`.
  - `idx_property_media_unit_id` sobre `(unit_id)` `WHERE unit_id IS NOT NULL` (soporte de joins y cascada por unidad sin duplicar el índice por `property_id`).
- **Relaciones:** `N:1` con `properties` y `N:1` opcional con `units`. Hereda contexto de organización vía `properties`.
- **Seguridad y RLS:**
  - `anon`: `SELECT` solo si `app_private.is_published_property(property_id)` **y**, cuando `unit_id IS NOT NULL`, `app_private.is_public_active_unit(unit_id, property_id)` (medios de unidades inactivas o archivadas no se exponen públicamente y no depende de `SELECT` directo en `properties`).
  - `authenticated`: CRUD para `owner`, `admin`, `manager` de la organización propietaria (alineado con políticas del bucket `property-media` en Supabase Storage).

---

### 4. Tabla: `amenities`

- **Nombre definitivo:** `amenities`
- **Propósito:** Catálogo global y reutilizable de servicios/comodidades del SaaS (ej. `wifi`, `air`, `kitchen`, `lock`, `balcony`, `tv`, `coffee`, `elevator`), manteniendo íconos y nombres estandarizados en `ES`/`EN`/`PT`.
- **Clave primaria:** `id` (`uuid`, generada con `gen_random_uuid()`).

#### Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del amenity. |
| `code` | `text` | NO | — | Clave técnica única (mapea a `src/components/icons.ts`, ej. `wifi`). |
| `icon_key` | `text` | NO | — | Nombre del ícono Lucide/UI asociado. |
| `category` | `text` | NO | `'general'` | Categoría (`connectivity`, `climate`, `kitchen`, `access`, `outdoor`, `entertainment`, `general`). |
| `label` | `jsonb` | NO | — | Nombre base multilingüe (`{es, en, pt}`). |
| `sort_order` | `integer` | NO | `0` | Orden sugerido en catálogos y filtros. |
| `is_active` | `boolean` | NO | `true` | Permite ocultar amenities obsoletos sin romper referencias. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:** Ninguna (catálogo global del sistema).
- **Restricciones UNIQUE:** `uq_amenities_code`: `UNIQUE (code)`.
- **Restricciones CHECK:**
  - `chk_amenities_code_format`: `code ~ '^[a-z0-9]+(?:_[a-z0-9]+)*$'`
  - `chk_amenities_icon_non_empty`: `char_length(trim(icon_key)) > 0`
  - `chk_amenities_category`: `category IN ('connectivity', 'climate', 'kitchen', 'access', 'outdoor', 'entertainment', 'general')`
  - `chk_amenities_sort_order`: `sort_order >= 0`
  - `chk_amenities_label_jsonb`: `is_valid_localized_text(label, true)`
- **Relaciones:** `1:N` con `property_amenities`.
- **Seguridad y RLS:**
  - `SELECT` permitido a `anon` y `authenticated` (`WHERE is_active = true`).
  - Escritura (`INSERT`/`UPDATE`/`DELETE`) denegada a clientes; gestionada únicamente mediante migraciones o administración de plataforma (`service_role`).

---

### 5. Tabla: `property_amenities`

- **Nombre definitivo:** `property_amenities`
- **Propósito:** Tabla puente N:M entre `properties` y `amenities`. Permite activar comodidades del catálogo global para una propiedad y añadir un detalle personalizado multilingüe (ej. *"Ideal para home office"*, *"50\" con Netflix y YouTube"*).
- **Clave primaria:** `id` (`uuid`, generada con `gen_random_uuid()`).

#### Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único del vínculo. |
| `property_id` | `uuid` | NO | — | Propiedad asociada. |
| `amenity_id` | `uuid` | NO | — | Amenity del catálogo global. |
| `custom_detail` | `jsonb` | SÍ | `NULL` | Detalle opcional multilingüe específico de la propiedad (`{es, en, pt}`). |
| `sort_order` | `integer` | NO | `0` | Orden de visualización en la propiedad. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de asociación. |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:**
  - `property_id` → `properties(id)` `ON DELETE CASCADE`
  - `amenity_id` → `amenities(id)` `ON DELETE RESTRICT`
- **Restricciones UNIQUE:** `uq_property_amenities_prop_amenity`: `UNIQUE (property_id, amenity_id)`.
- **Restricciones CHECK:**
  - `chk_property_amenities_sort_order`: `sort_order >= 0`
  - `chk_property_amenities_detail_jsonb`: `custom_detail IS NULL OR is_valid_localized_text(custom_detail, true)`
- **Índices recomendados:**
  - `idx_property_amenities_prop_order` sobre `(property_id, sort_order)` (cubre también FK `property_id`).
  - `idx_property_amenities_amenity_id` sobre `(amenity_id)` (soporte de FK `amenity_id` y consultas por amenity).
- **Seguridad y RLS:** `anon` lee únicamente cuando `app_private.is_published_property(property_id)`; `owner`/`admin`/`manager` gestionan sus propiedades.

---

### 6. Tabla: `property_rules`

- **Nombre definitivo:** `property_rules`
- **Propósito:** Almacena las reglas de la casa configurables por cada propiedad (ej. horarios de silencio, política de humo, fiestas, mascotas) con ícono y texto multilingüe.
- **Clave primaria:** `id` (`uuid`, generada con `gen_random_uuid()`).

#### Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la regla. |
| `property_id` | `uuid` | NO | — | Propiedad a la que aplica. |
| `icon_key` | `text` | NO | `'info'` | Clave de ícono (`checkin`, `checkout`, `smoking`, `parties`, `pets`, `info`). |
| `title` | `jsonb` | NO | — | Título corto multilingüe (`{es, en, pt}`). |
| `detail` | `jsonb` | NO | — | Descripción multilingüe (`{es, en, pt}`). |
| `sort_order` | `integer` | NO | `0` | Orden de presentación. |
| `is_active` | `boolean` | NO | `true` | Permite desactivar temporalmente una regla sin borrarla. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:** `property_id` → `properties(id)` `ON DELETE CASCADE`.
- **Restricciones CHECK:**
  - `chk_property_rules_icon_key`: `icon_key IN ('checkin', 'checkout', 'smoking', 'parties', 'pets', 'info')`
  - `chk_property_rules_sort_order`: `sort_order >= 0`
  - `chk_property_rules_jsonb`: `is_valid_localized_text(title, true) AND is_valid_localized_text(detail, true)`
- **Índices recomendados:** `idx_property_rules_prop_order` sobre `(property_id, sort_order)` (cubre joins/borrados de FK `property_id` además del ordenamiento público).
- **Seguridad y RLS:** `anon` lee únicamente cuando `is_active = true` y `app_private.is_published_property(property_id)`; escritura para `owner`/`admin`/`manager`.

---

### 7. Tabla: `property_reviews`

- **Nombre definitivo:** `property_reviews`
- **Propósito:** Almacena reseñas exhibidas en la landing pública de cada propiedad, soportando tanto reseñas verificadas vinculadas a una reserva real del PMS (`booking_id`) como reseñas importadas de canales externos (`Airbnb`, `Google`, `Booking`).
- **Clave primaria:** `id` (`uuid`, generada con `gen_random_uuid()`).

#### Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la reseña. |
| `property_id` | `uuid` | NO | — | Propiedad reseñada. |
| `booking_id` | `uuid` | SÍ | `NULL` | Reserva verificada del PMS (Bloque C). `NULL` para reseñas importadas externamente. |
| `author_name` | `text` | NO | — | Nombre público del autor (ej. `Emily R.`). |
| `author_origin` | `jsonb` | SÍ | `NULL` | Ciudad/país localizado (`{es, en, pt}`). |
| `stay_date_label` | `jsonb` | SÍ | `NULL` | Mes/año de estadía localizado (`{es, en, pt}`). |
| `rating` | `smallint` | NO | — | Puntuación de 1 a 5. |
| `source` | `text` | NO | `'direct'` | Origen (`direct`, `airbnb`, `google`, `booking`). |
| `comment` | `jsonb` | NO | — | Texto de la reseña (`{es, en, pt}` o idioma original con fallback). |
| `is_verified` | `boolean` | NO | `false` | `true` cuando proviene de una estadía verificada (`booking_id IS NOT NULL`) o canal externo verificado. |
| `is_published` | `boolean` | NO | `false` | Controla visibilidad pública (inicia en `false` para requerir moderación). |
| `reviewed_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora en que un moderador revisó la reseña (`NULL` si aún no fue revisada). |
| `published_at` | `timestamptz` | SÍ | `NULL` | Fecha/hora efectiva de publicación (`NOT NULL` cuando `is_published = true`). |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación/importación del registro. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:**
  - `property_id` → `properties(id)` `ON DELETE CASCADE`.
  - **Clave foránea compuesta hacia `bookings` (Bloque C):** `(booking_id, property_id)` → `bookings(id, property_id)` `ON DELETE RESTRICT`. Garantiza en base de datos que una reseña **jamás** pueda vincularse a una reserva de otra propiedad (requiere definir `UNIQUE (id, property_id)` en `bookings` en el Bloque C). Se usa `ON DELETE RESTRICT` (coherente con que `bookings` no utiliza borrado físico) para evitar que `ON DELETE SET NULL` deje una reseña `direct` marcada como `is_verified = true` sin `booking_id`, lo que rompería la integridad del CHECK.
- **Restricciones UNIQUE:**
  - `uq_property_reviews_booking`: índice único parcial `UNIQUE (booking_id) WHERE booking_id IS NOT NULL` (impide que una misma reserva genere más de una reseña verificada).
- **Restricciones CHECK:**
  - `chk_property_reviews_author_non_empty`: `char_length(trim(author_name)) > 0`
  - `chk_property_reviews_rating`: `rating BETWEEN 1 AND 5`
  - `chk_property_reviews_source`: `source IN ('direct', 'airbnb', 'google', 'booking')`
  - `chk_property_reviews_booking_verified`: `booking_id IS NULL OR is_verified = true` (toda reseña vinculada a una reserva del PMS es obligatoriamente verificada).
  - `chk_property_reviews_verified_source`: `NOT is_verified OR booking_id IS NOT NULL OR source IN ('airbnb', 'google', 'booking')` (reseñas `direct` verificadas exigen `booking_id`; reseñas externas verificadas de `airbnb`, `google` o `booking` pueden existir sin `booking_id`; reseñas no verificadas se admiten con `is_verified = false`).
  - `chk_property_reviews_published_coherence`: `(is_published = true AND published_at IS NOT NULL) OR (is_published = false)`
  - `chk_property_reviews_jsonb`: `is_valid_localized_text(comment, true) AND (author_origin IS NULL OR is_valid_localized_text(author_origin, true)) AND (stay_date_label IS NULL OR is_valid_localized_text(stay_date_label, true))`
- **Índices recomendados:**
  - `idx_property_reviews_public` sobre `(property_id, published_at DESC)` `WHERE is_published = true`.
  - `idx_property_reviews_prop_created` sobre `(property_id, created_at DESC)` (soporte de moderación en PMS y FK `property_id`).
- **Seguridad y RLS:**
  - `anon`: `SELECT` solo si `property_reviews.is_published = true` **y** `app_private.is_published_property(property_id)`.
  - `authenticated`: gestión (`INSERT`/`UPDATE`/`DELETE`) para `owner`, `admin`, `manager` de la organización propietaria. Las futuras reseñas enviadas por huéspedes con token de reserva se validarán en Route Handler server-side verificando que la reserva esté `checked_out`, entrando con `is_published = false` y `is_verified = true` hasta su moderación.

---

### Decisiones del Bloque B actualizadas para aprobación

1. **Protección estricta de `address_private`**: se revoca `SELECT` directo de `anon` sobre `properties`; la landing pública consume una proyección/RPC controlada sin `address_private`, y el huésped recibe la dirección exacta solo en el portal por token tras confirmar su reserva.
2. **Integridad de `property_reviews` (`ON DELETE RESTRICT` + FK compuesta)**: exige `UNIQUE (id, property_id)` en `bookings` (Bloque C) y FK compuesta `(booking_id, property_id)` con `ON DELETE RESTRICT` para impedir reseñas cruzadas entre propiedades y contradicciones con `is_verified`.
3. **Moderación de reseñas**: `is_published` inicia en `false`, `reviewed_at` en `NULL` (solo se completa al moderar) y `published_at` registra la fecha efectiva de publicación.
4. **Ciclo de publicación de `properties`**: `published_at` registra la última publicación efectiva y `draft` → `published` (o `archived` → `published`) exige contenido completo en `default_language`, al menos 1 unidad activa y al menos 1 imagen.
5. **`nearby_places` como JSONB en `properties`**: se mantiene como arreglo JSONB localizado en `properties` para el MVP.

---

## BLOQUES PENDIENTES DE DISEÑO

- **Bloque C:** `guests`, `bookings`, `booking_guests`, `availability_blocks`, `guest_access_tokens` *(pendiente)*.
- **Bloque D:** `unit_rate_rules`, `calendar_connections`, `calendar_sync_logs` *(pendiente)*.
- **Bloque E:** `operational_tasks`, `incidents` *(pendiente)*.
- **Bloque F:** `property_faqs`, `concierge_conversations`, `concierge_messages`, `integration_events`, `audit_logs`, `plans`, `subscriptions` *(pendiente)*.
- **Sección final consolidada:** Convenciones de nomenclatura, criterios de tipos de datos, resumen de FKs, índices, restricciones, decisiones pendientes y riesgos *(se completará al cerrar el Bloque F)*.

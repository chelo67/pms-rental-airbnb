# FASE 2.3.2 — Diseño Detallado de Tablas y Campos (PostgreSQL / Supabase)

**Proyecto:** PMS SaaS multi-tenant para gestión de alojamientos turísticos (`pms-rental-airbnb`)  
**Referencias:** `docs/ARCHITECTURE.md` (Fase 2.2) y `docs/PHASE_2_3_1_ENTITIES_RELATIONSHIPS.md` (Fase 2.3.1).  
**Estado:** En progreso por bloques. **Actualmente completado: Bloque A** (pendiente de revisión y aprobación antes de continuar con el Bloque B).

---

## Estado de avance por bloques

| Bloque | Tablas incluidas | Estado |
| :--- | :--- | :--- |
| **Bloque A** | `organizations`, `user_profiles`, `organization_memberships` | **Completado (en revisión)** |
| **Bloque B** | `properties`, `units`, `property_media`, `amenities`, `property_amenities`, `property_rules`, `property_reviews` | Pendiente |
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
| `timezone` | `text` | NO | `'America/Argentina/Buenos_Aires'` | Zona horaria IANA predeterminada para operación y reportes. |
| `contact_email` | `text` | SÍ | `NULL` | Email administrativo de la organización. |
| `contact_phone` | `text` | SÍ | `NULL` | Teléfono/WhatsApp general de la organización. |
| `status` | `text` | NO | `'active'` | Estado operativo de la cuenta (`active`, `suspended`, `archived`). |
| `created_by` | `uuid` | SÍ | `NULL` | Usuario creador inicial. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización (mantenida por trigger). |
| `deleted_at` | `timestamptz` | SÍ | `NULL` | Marca de baja lógica para preservar historial. |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:**
  - `created_by` → `user_profiles(id)` `ON DELETE SET NULL` (si se elimina el usuario creador, la organización conserva su historial).
- **Restricciones UNIQUE:**
  - `uq_organizations_slug`: `UNIQUE (slug)`
- **Restricciones CHECK:**
  - `chk_organizations_name_not_blank`: `char_length(trim(name)) > 0`
  - `chk_organizations_slug_format`: `slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`
  - `chk_organizations_currency_iso`: `default_currency ~ '^[A-Z]{3}$'`
  - `chk_organizations_status`: `status IN ('active', 'suspended', 'archived')`
- **Índices recomendados:**
  - Índice único implícito sobre `slug` (para resolución rápida).
  - Índice parcial `idx_organizations_active` sobre `(id)` `WHERE deleted_at IS NULL AND status = 'active'`.
- **Relación con otras entidades:**
  - `1:N` con `organization_memberships`, `properties`, `units`, `guests`, `bookings`, `availability_blocks`, `calendar_connections`, `operational_tasks`, `incidents`, `concierge_conversations`, `integration_events`, `audit_logs` y `subscriptions`.
- **Criterios de eliminación y conservación histórica:**
  - Se prohíbe el borrado físico (`DELETE`) desde la aplicación; se utiliza baja lógica (`status = 'archived'` y `deleted_at = now()`) para conservar trazabilidad de reservas, auditoría y facturación.
- **Consideraciones de seguridad y RLS:**
  - RLS habilitado; acceso denegado a `anon`.
  - `SELECT` permitido a `authenticated` únicamente si el usuario tiene una membresía activa en `organization_memberships` para esa organización (`deleted_at IS NULL`).
  - `UPDATE` restringido a miembros con rol `owner` o `admin`.
  - `INSERT` ejecutado mediante flujo autenticado controlado o servicio backend al registrar una nueva organización (asignando automáticamente al creador como `owner` en `organization_memberships`).

---

### 2. Tabla: `user_profiles`

- **Nombre definitivo:** `user_profiles`
- **Propósito:** Perfil de usuario en el esquema `public` sincronizado 1:1 con `auth.users` de Supabase Auth. Permite mostrar nombre, email, teléfono e idioma de los miembros dentro del PMS sin exponer directamente la tabla interna `auth.users`.
- **Clave primaria:** `id` (`uuid`, heredada de `auth.users(id)`).

#### Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | — | Mismo UUID que `auth.users.id`. |
| `email` | `text` | NO | — | Correo del usuario (sincronizado desde `auth.users`). |
| `full_name` | `text` | NO | `''` | Nombre completo para mostrar en el PMS y asignaciones. |
| `avatar_url` | `text` | SÍ | `NULL` | URL o path en Storage del avatar del usuario. |
| `phone` | `text` | SÍ | `NULL` | Teléfono de contacto operativo (útil para limpieza/mantenimiento). |
| `preferred_language` | `text` | NO | `'es'` | Idioma preferido de la interfaz (`es`, `en`, `pt`). |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de alta del perfil. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:**
  - `id` → `auth.users(id)` `ON DELETE CASCADE` (al eliminar una cuenta en Supabase Auth se elimina su perfil).
- **Restricciones UNIQUE:**
  - `uq_user_profiles_email`: `UNIQUE (email)` *(o índice único sobre `lower(email)` para evitar duplicados por mayúsculas)*.
- **Restricciones CHECK:**
  - `chk_user_profiles_language`: `preferred_language IN ('es', 'en', 'pt')`
- **Índices recomendados:**
  - `idx_user_profiles_email_lower` único sobre `(lower(email))`.
- **Relación con otras entidades:**
  - `1:1` con `auth.users`.
  - `1:N` con `organization_memberships` (como miembro y opcionalmente como `invited_by`).
  - `1:N` opcional con `organizations` (como `created_by`).
- **Criterios de eliminación y conservación histórica:**
  - El borrado en `auth.users` propaga por `ON DELETE CASCADE` a `user_profiles` y `organization_memberships`, mientras que las referencias históricas (`organizations.created_by`, `audit_logs`, asignaciones) conservan integridad mediante `ON DELETE SET NULL` o snapshots donde corresponda.
- **Consideraciones de seguridad y RLS:**
  - RLS habilitado; acceso denegado a `anon`.
  - `SELECT` permitido a `authenticated` únicamente sobre su propio registro (`(select auth.uid()) = id`) o sobre perfiles de usuarios que compartan al menos una organización activa en `organization_memberships`.
  - `UPDATE` permitido únicamente al propio usuario (`(select auth.uid()) = id`). Nunca usar `user_metadata` editable por el usuario para decisiones de autorización.

---

### 3. Tabla: `organization_memberships`

- **Nombre definitivo:** `organization_memberships`
- **Propósito:** Tabla puente N:M entre `organizations` y `user_profiles`. Define el **rol** y estado de cada usuario dentro de cada organización, siendo la pieza central para el control de acceso multi-tenant (RBAC + RLS).
- **Clave primaria:** `id` (`uuid`, generada con `gen_random_uuid()`).

#### Campos propuestos

| Campo | Tipo PostgreSQL | NULL | Valor predeterminado | Descripción |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `uuid` | NO | `gen_random_uuid()` | Identificador único de la membresía. |
| `organization_id` | `uuid` | NO | — | Organización a la que pertenece la membresía. |
| `user_id` | `uuid` | NO | — | Usuario miembro (`user_profiles.id`). |
| `role` | `text` | NO | — | Rol dentro de la organización (`owner`, `admin`, `manager`, `housekeeping`, `maintenance`). |
| `status` | `text` | NO | `'active'` | Estado de la membresía (`invited`, `active`, `suspended`). |
| `invited_by` | `uuid` | SÍ | `NULL` | Usuario que emitió la invitación. |
| `joined_at` | `timestamptz` | SÍ | `NULL` | Momento en que aceptó/activó su ingreso. |
| `created_at` | `timestamptz` | NO | `now()` | Fecha de creación. |
| `updated_at` | `timestamptz` | NO | `now()` | Última actualización. |

#### Claves foráneas, restricciones e índices
- **Claves foráneas:**
  - `organization_id` → `organizations(id)` `ON DELETE CASCADE`
  - `user_id` → `user_profiles(id)` `ON DELETE CASCADE`
  - `invited_by` → `user_profiles(id)` `ON DELETE SET NULL`
- **Restricciones UNIQUE:**
  - `uq_org_memberships_org_user`: `UNIQUE (organization_id, user_id)` (un usuario tiene un único rol/membresía por organización).
  - `uq_org_memberships_id_org`: `UNIQUE (id, organization_id)` (clave única compuesta para garantizar integridad multi-tenant cuando `operational_tasks` referencie al miembro asignado junto con `organization_id`).
- **Restricciones CHECK:**
  - `chk_org_memberships_role`: `role IN ('owner', 'admin', 'manager', 'housekeeping', 'maintenance')`
  - `chk_org_memberships_status`: `status IN ('invited', 'active', 'suspended')`
- **Índices recomendados:**
  - `idx_org_memberships_user_active` sobre `(user_id, organization_id, role)` `WHERE status = 'active'` (acelera todas las evaluaciones RLS).
  - `idx_org_memberships_org_role` sobre `(organization_id, role)` `WHERE status = 'active'`.
- **Relación con otras entidades:**
  - `N:1` con `organizations`.
  - `N:1` con `user_profiles`.
  - `1:N` con `operational_tasks` (asignación de tareas de limpieza/mantenimiento a un miembro de la misma organización).
- **Criterios de eliminación y conservación histórica:**
  - Para revocar acceso sin perder trazabilidad de quién ejecutó tareas, se recomienda pasar `status = 'suspended'` antes que eliminar la fila. Si se elimina la membresía, las tareas asignadas quedan sin asignatario (`ON DELETE SET NULL`).
- **Consideraciones de seguridad y RLS:**
  - RLS habilitado; acceso denegado a `anon`.
  - **Evitar recursión RLS:** Las políticas sobre `organization_memberships` (y sobre las demás tablas del PMS) no deben consultar directamente a `organization_memberships` en un loop infinito; se resolverán mediante una función auxiliar `SECURITY DEFINER` ubicada en un esquema privado **no expuesto** por la Data API (verificando siempre `(select auth.uid())` en su interior).
  - `SELECT`: un usuario puede ver sus propias membresías y los `owner`/`admin`/`manager` pueden listar los miembros de su organización.
  - `INSERT` / `UPDATE` / `DELETE`: restringidos a `owner` y `admin` de la misma organización (con regla de negocio adicional en backend/trigger para impedir que una organización quede sin al menos un `owner` activo).

---

## BLOQUES PENDIENTES DE DISEÑO

- **Bloque B:** `properties`, `units`, `property_media`, `amenities`, `property_amenities`, `property_rules`, `property_reviews` *(pendiente)*.
- **Bloque C:** `guests`, `bookings`, `booking_guests`, `availability_blocks`, `guest_access_tokens` *(pendiente)*.
- **Bloque D:** `unit_rate_rules`, `calendar_connections`, `calendar_sync_logs` *(pendiente)*.
- **Bloque E:** `operational_tasks`, `incidents` *(pendiente)*.
- **Bloque F:** `property_faqs`, `concierge_conversations`, `concierge_messages`, `integration_events`, `audit_logs`, `plans`, `subscriptions` *(pendiente)*.
- **Sección final consolidada:** Convenciones de nomenclatura, criterios de tipos de datos, resumen de FKs, índices, restricciones, decisiones pendientes y riesgos *(se completará al cerrar el Bloque F)*.

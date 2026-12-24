# FASE 2.3.1 — Identificación de Entidades Principales y Relaciones

**Proyecto:** PMS SaaS multi-tenant para gestión de alojamientos turísticos (`pms-rental-airbnb`)  
**Base de partida:** `docs/ARCHITECTURE.md` (Fase 2.2 cerrada y aprobada).  
**Alcance:** Modelo conceptual de entidades, cardinalidades, criterios de aislamiento multi-tenant y decisiones de diseño previas a la definición detallada de columnas, tipos de datos y SQL (Fase 2.3.2).

---

## 1. Criterio de modelado: qué separar y qué consolidar

Antes de listar entidades, se aplicaron tres criterios para evitar tanto un esquema sobre-fragmentado como tablas sobrecargadas:

1. **Consolidación de conceptos que comparten ciclo de vida:**
   - **Check-in y check-out** no requieren tablas independientes: forman parte del ciclo de vida y registro operativo de `Booking` (fechas programadas, horarios reales de ingreso/egreso, instrucciones y estado).
   - **Configuración de organización y propiedad** no requieren tablas aparte: pertenecen a `Organization` y `Property`.
   - **Tareas de limpieza y mantenimiento** comparten asignación, estados, prioridad, fechas límite y vínculo con `Property`/`Unit`, por lo que se consolidan en `OperationalTask` diferenciada por tipo (`cleaning` | `maintenance`), mientras que las **incidencias** reportadas por huéspedes o personal se modelan en `Incident` (que puede originar una tarea de mantenimiento).
2. **Separación de reservas reales vs. bloqueos opacos / iCal:**
   - `Booking` representa estadías con ciclo comercial/operativo (`pending`, `confirmed`, `checked_in`, `checked_out`, `cancelled`, `expired`).
   - `AvailabilityBlock` representa bloqueos manuales del anfitrión, bloqueos por mantenimiento y eventos importados desde feeds **iCal** externos (que suelen carecer de datos reales de huésped y tarifa).
3. **Catálogos reutilizables y entidades multi-idioma:**
   - Los textos de propiedad, reglas y FAQs que hoy viven en `src/data/property.ts` en `ES`/`EN`/`PT` se modelan de forma que soporten múltiples idiomas sin duplicar filas por cada idioma.

---

## 2. Listado y descripción de entidades propuestas

### A. Núcleo SaaS y Multi-Tenancy

| Entidad | Clasificación | Responsabilidad |
| :--- | :--- | :--- |
| **`Plan`** | Secundaria (Catálogo SaaS) | Define los planes comerciales del SaaS (límites de propiedades, unidades, usuarios y funcionalidades habilitadas). |
| **`Subscription`** | Secundaria | Registra el plan contratado por una `Organization`, su estado de vigencia y período. |
| **`Organization`** | **Principal** | Raíz del aislamiento multi-tenant. Representa al anfitrión, gestor o agencia administradora, junto con su configuración general (moneda base, zona horaria, datos de contacto). |
| **`UserProfile`** | Secundaria | Perfil de usuario de aplicación vinculado 1:1 con la identidad de `Supabase Auth` (nombre visible, teléfono, idioma preferido). |
| **`OrganizationMembership`** | **Principal** | Vincula `UserProfile` con `Organization` asignando un **rol** (`owner`, `admin`, `manager`, `housekeeping`, `maintenance`) y estado de acceso. |

### B. Alojamientos, Unidades y Catálogo Público

| Entidad | Clasificación | Responsabilidad |
| :--- | :--- | :--- |
| **`Property`** | **Principal** | Alojamiento o edificio administrado por una organización (`slug` público único, estado de publicación, ubicación/mapa, descripción multilingüe, políticas de check-in/out y contacto WhatsApp/Instagram). |
| **`Unit`** | **Principal** | Unidad reservable dentro de una `Property` (departamento, loft, habitación). Una propiedad completa tiene 1 unidad; un complejo tiene *N*. Posee capacidad máxima, tarifa base por noche y tarifa de limpieza. |
| **`PropertyMedia`** | Secundaria | Fotos y videos almacenados en Supabase Storage, con orden de visualización, portada y texto alternativo. Puede pertenecer a la `Property` o a una `Unit` específica. |
| **`Amenity`** | Secundaria (Catálogo) | Catálogo normalizado de servicios/comodidades (ícono y nombre base en `ES`/`EN`/`PT`). |
| **`PropertyAmenity`** | Secundaria (Puente) | Asocia `Property` con `Amenity`, permitiendo detalle personalizado por alojamiento. |
| **`PropertyRule`** | Secundaria | Reglas del alojamiento (ícono, título y detalle multilingüe, orden) mostradas en la landing pública. |
| **`PropertyReview`** | Secundaria | Reseñas verificadas o curadas (`Airbnb`, `Google`, `Direct`) vinculadas a una `Property` para su exhibición pública. |
| **`UnitRateRule`** | Secundaria | Reglas de tarifas y precios especiales por temporada, fin de semana o estadía mínima que sobrescriben el precio base de una `Unit`. |

### C. Reservas, Huéspedes y Disponibilidad

| Entidad | Clasificación | Responsabilidad |
| :--- | :--- | :--- |
| **`Guest`** | **Principal** | Ficha CRM del huésped dentro de una `Organization` (nombre, email, teléfono, documento, idioma, notas). |
| **`Booking`** | **Principal** | Solicitud o reserva concreta sobre una `Unit`, con canal de origen (`direct`, `airbnb`, `booking`, `other`), estado (`pending`, `confirmed`, `checked_in`, `checked_out`, `cancelled`, `expired`), fechas, desglose económico y registro de check-in/check-out. |
| **`BookingGuest`** | Secundaria (Puente) | Relación N:M entre `Booking` y `Guest` (permite huésped titular + acompañantes, y reutilizar el historial de un mismo huésped en múltiples estadías). |
| **`AvailabilityBlock`** | **Principal** | Bloqueos de fechas sobre una `Unit` que impiden reservas: bloqueos manuales del anfitrión, bloqueos por mantenimiento o eventos importados desde iCal externo. |
| **`GuestAccessToken`** | Secundaria | Token seguro, sin contraseña y revocable asociado a una `Booking` para acceder a `/p/[slug]/booking/[token]` y al Conserje IA con contexto de su estadía. |

### D. Canales Externos y Sincronización iCal

| Entidad | Clasificación | Responsabilidad |
| :--- | :--- | :--- |
| **`CalendarConnection`** | **Principal** | Configuración de sincronización iCal por `Unit` (plataforma `airbnb` / `booking` / `other`, URL `.ics` de importación y token/URL de exportación `.ics`). |
| **`CalendarSyncLog`** | Secundaria | Historial de ejecuciones de sincronización iCal disparadas vía n8n (resultado, cantidad de eventos procesados, errores y fecha). |

### E. Operación (Limpieza, Mantenimiento e Incidencias)

| Entidad | Clasificación | Responsabilidad |
| :--- | :--- | :--- |
| **`OperationalTask`** | **Principal** | Tareas operativas de **limpieza** (`cleaning`) y **mantenimiento** (`maintenance`) vinculadas a una `Property`/`Unit`, opcionalmente originadas por una `Booking` (check-out) o un `Incident`, asignadas a personal de la organización. |
| **`Incident`** | Secundaria | Reportes de problemas o daños detectados durante una estadía o inspección, asociados a `Unit` (y opcionalmente a `Booking` o `Guest`), con severidad y estado de resolución. |

### F. Conserje IA, Eventos y Auditoría

| Entidad | Clasificación | Responsabilidad |
| :--- | :--- | :--- |
| **`PropertyFaq`** | Secundaria | Base de conocimiento por propiedad (preguntas frecuentes y respuestas en `ES`/`EN`/`PT`, indicador de sugerida) usada por el Conserje IA. |
| **`ConciergeConversation`** | Secundaria | Sesión de chat del Conserje IA vinculada a `Property` (y opcionalmente a `Booking` si el huésped ingresó con `GuestAccessToken`), idioma activo y estado de derivación al anfitrión. |
| **`ConciergeMessage`** | Secundaria | Mensajes individuales (`user`, `assistant`, `tool`) pertenecientes a una `ConciergeConversation`. |
| **`IntegrationEvent`** | Secundaria | Cola/registro de eventos de negocio hacia y desde n8n (`booking.requested`, `booking.confirmed`, `cleaning.scheduled`, `concierge.handoff`) con clave de idempotencia, estado y reintentos. |
| **`AuditLog`** | Secundaria | Registro inmutable de acciones críticas dentro de la organización (quién realizó qué cambio, sobre qué entidad y cuándo). |

---

## 3. Relaciones y cardinalidades

| Relación | Cardinalidad | Regla de negocio clave |
| :--- | :---: | :--- |
| `Plan` — `Subscription` | **1 : N** | Un plan puede estar asociado a muchas suscripciones de organizaciones. |
| `Organization` — `Subscription` | **1 : N** | Una organización tiene un historial de suscripciones (con a lo sumo una activa vigente). |
| `Organization` — `OrganizationMembership` | **1 : N** | Una organización tiene múltiples miembros con distintos roles. |
| `UserProfile` — `OrganizationMembership` | **1 : N** | Un mismo usuario puede pertenecer a varias organizaciones (N:M entre `UserProfile` y `Organization`). |
| `Organization` — `Property` | **1 : N** | Una organización administra una o varias propiedades. |
| `Property` — `Unit` | **1 : N** | Una propiedad contiene una o varias unidades reservables. |
| `Property` — `PropertyMedia` | **1 : N** | Una propiedad tiene múltiples fotos y videos; opcionalmente cada medio puede asociarse a una `Unit` (1:N opcional). |
| `Property` — `Amenity` (vía `PropertyAmenity`) | **N : M** | Muchas propiedades comparten un catálogo común de amenities. |
| `Property` — `PropertyRule` | **1 : N** | Cada propiedad define su conjunto ordenado de reglas. |
| `Property` — `PropertyReview` | **1 : N** | Cada propiedad muestra múltiples reseñas. |
| `Property` — `PropertyFaq` | **1 : N** | Cada propiedad posee su propia base de conocimiento para el Conserje IA. |
| `Unit` — `UnitRateRule` | **1 : N** | Una unidad puede tener múltiples reglas de precios estacionales o especiales. |
| `Unit` — `Booking` | **1 : N** | Una unidad acumula múltiples reservas a lo largo del tiempo. |
| `Unit` — `AvailabilityBlock` | **1 : N** | Una unidad tiene múltiples bloqueos manuales, de mantenimiento o importados por iCal. |
| `Unit` — `CalendarConnection` | **1 : N** | Una unidad puede conectarse con varios calendarios externos (Airbnb, Booking, etc.). |
| `CalendarConnection` — `CalendarSyncLog` | **1 : N** | Cada conexión registra su historial de sincronizaciones. |
| `Organization` — `Guest` | **1 : N** | Los huéspedes pertenecen al CRM privado de cada organización. |
| `Booking` — `Guest` (vía `BookingGuest`) | **N : M** | Una reserva puede tener uno o varios huéspedes; un huésped puede tener varias reservas. |
| `Booking` — `GuestAccessToken` | **1 : N** | Una reserva puede emitir un token activo (y revocar tokens anteriores manteniendo trazabilidad). |
| `Property` / `Unit` — `OperationalTask` | **1 : N** | Las tareas de limpieza y mantenimiento pertenecen a una propiedad y unidad específica (con vínculo opcional 1:N desde `Booking` o `Incident`). |
| `OrganizationMembership` — `OperationalTask` | **1 : N** | Una tarea puede asignarse a un miembro operativo (`housekeeping` / `maintenance`). |
| `Unit` — `Incident` | **1 : N** | Una unidad puede registrar múltiples incidencias (opcionalmente ligadas a una `Booking`). |
| `Property` — `ConciergeConversation` | **1 : N** | Cada propiedad tiene múltiples conversaciones del conserje. |
| `Booking` — `ConciergeConversation` | **1 : N** *(opcional)* | Cuando el huésped accede por token, la conversación queda vinculada a su reserva concreta. |
| `ConciergeConversation` — `ConciergeMessage` | **1 : N** | Cada conversación contiene una secuencia ordenada de mensajes. |
| `Organization` — `IntegrationEvent` / `AuditLog` | **1 : N** | Eventos de automatización y auditoría quedan aislados por organización. |

---

## 4. Diagrama conceptual (Mermaid ER)

```mermaid
erDiagram
  PLAN ||--o{ SUBSCRIPTION : "defines"
  ORGANIZATION ||--o{ SUBSCRIPTION : "has"
  ORGANIZATION ||--o{ ORGANIZATION_MEMBERSHIP : "has"
  USER_PROFILE ||--o{ ORGANIZATION_MEMBERSHIP : "belongs_to"

  ORGANIZATION ||--o{ PROPERTY : "manages"
  ORGANIZATION ||--o{ GUEST : "owns_crm"
  ORGANIZATION ||--o{ INTEGRATION_EVENT : "emits"
  ORGANIZATION ||--o{ AUDIT_LOG : "records"

  PROPERTY ||--|{ UNIT : "contains"
  PROPERTY ||--o{ PROPERTY_MEDIA : "has"
  PROPERTY ||--o{ PROPERTY_AMENITY : "has"
  AMENITY ||--o{ PROPERTY_AMENITY : "referenced_by"
  PROPERTY ||--o{ PROPERTY_RULE : "defines"
  PROPERTY ||--o{ PROPERTY_REVIEW : "displays"
  PROPERTY ||--o{ PROPERTY_FAQ : "trains"
  PROPERTY ||--o{ CONCIERGE_CONVERSATION : "hosts"

  UNIT ||--o{ UNIT_RATE_RULE : "prices"
  UNIT ||--o{ BOOKING : "receives"
  UNIT ||--o{ AVAILABILITY_BLOCK : "blocks"
  UNIT ||--o{ CALENDAR_CONNECTION : "syncs"
  UNIT ||--o{ OPERATIONAL_TASK : "requires"
  UNIT ||--o{ INCIDENT : "reports"

  CALENDAR_CONNECTION ||--o{ CALENDAR_SYNC_LOG : "logs"

  BOOKING ||--o{ BOOKING_GUEST : "includes"
  GUEST ||--o{ BOOKING_GUEST : "stays_in"
  BOOKING ||--o{ GUEST_ACCESS_TOKEN : "grants"
  BOOKING ||--o{ OPERATIONAL_TASK : "triggers"
  BOOKING ||--o{ INCIDENT : "associates"
  BOOKING ||--o{ CONCIERGE_CONVERSATION : "contextualizes"

  ORGANIZATION_MEMBERSHIP ||--o{ OPERATIONAL_TASK : "assigned_to"
  INCIDENT ||--o{ OPERATIONAL_TASK : "spawns"
  CONCIERGE_CONVERSATION ||--o{ CONCIERGE_MESSAGE : "contains"
```

---

## 5. Criterios de aislamiento multi-tenant (RLS)

No se agrega `organization_id` de forma indiscriminada a todas las tablas. Se aplica la regla de **tenencia directa en agregados principales y herencia relacional en entidades hijas estrictas**:

### Entidades CON `organization_id` directo (y justificación)
- **`OrganizationMembership`**: define qué usuario pertenece a qué organización y con qué rol.
- **`Subscription`**: ciclo de facturación propio del tenant.
- **`Property`**: raíz de catálogo del tenant; evita joins profundos en cada listado público/privado.
- **`Unit`**: entidad de alta frecuencia de consulta (calendario maestro, disponibilidad); tener `organization_id` permite políticas RLS indexadas directas sin pasar por `Property`.
- **`Guest`**: el CRM es estrictamente privado de la organización (un huésped puede existir antes o entre reservas).
- **`Booking`** y **`AvailabilityBlock`**: las consultas de calendario maestro, reportes y verificación atómica de disponibilidad operan directamente sobre estas entidades; `organization_id` directo simplifica RLS y previene fugas entre tenants.
- **`CalendarConnection`**: contiene URLs/tokens externos sensibles por organización.
- **`OperationalTask`** e **`Incident`**: permiten filtrar tableros de limpieza/mantenimiento por organización y rol operativo (`housekeeping`, `maintenance`) en un solo nivel de RLS.
- **`ConciergeConversation`**, **`IntegrationEvent`** y **`AuditLog`**: registros operativos/históricos por tenant.

### Entidades SIN `organization_id` directo (herencia por relación padre o catálogo global)
- **Catálogos globales del sistema**: `Plan` y `Amenity` son compartidos por todo el SaaS (lectura pública/autenticada controlada, escritura restringida a administración de plataforma).
- **Identidad de usuario**: `UserProfile` pertenece al usuario autenticado (`auth.uid()`), no a una sola organización.
- **Entidades hijas estrictas** (heredan el tenant de su padre directo y no se consultan de forma independiente fuera de él):
  - `PropertyMedia`, `PropertyAmenity`, `PropertyRule`, `PropertyReview`, `PropertyFaq` → heredan acceso desde `Property`.
  - `UnitRateRule` → hereda desde `Unit`.
  - `BookingGuest`, `GuestAccessToken` → heredan desde `Booking`.
  - `CalendarSyncLog` → hereda desde `CalendarConnection`.
  - `ConciergeMessage` → hereda desde `ConciergeConversation`.

### Principios para RLS en Supabase (Fase 2.3.2+)
1. **Panel privado (`authenticated`)**: toda lectura o escritura verifica pertenencia activa en `OrganizationMembership` para el `organization_id` correspondiente, y las mutaciones sensibles validan además el **rol** (`owner`/`admin`/`manager` vs. `housekeeping`/`maintenance`).
2. **Área pública (`anon`)**: solo accede a `Property` publicadas y sus entidades hijas públicas (`PropertyMedia`, `PropertyAmenity`, `PropertyRule`, `PropertyReview`, `PropertyFaq`, `Unit` activas, `UnitRateRule`).
3. **Protección de PII en disponibilidad pública**: las tablas `Booking`, `Guest`, `AvailabilityBlock` y `GuestAccessToken` **no se exponen directamente** al rol `anon`; la disponibilidad pública se consultará mediante una función/vista segura que devuelva únicamente rangos de fechas ocupadas (`confirmed` / bloques activos) sin datos personales.
4. **Acceso por `GuestAccessToken`**: resuelto exclusivamente en el servidor (Route Handler / Server Component) validando hash/estado no revocado y limitando la respuesta únicamente a esa `Booking`.

---

## 6. Alineación con reglas de negocio y crecimiento futuro

- **Reservas `pending` vs `confirmed`**: solo `Booking` en estado `confirmed` (o `checked_in`) y `AvailabilityBlock` activos ocupan el calendario. Al confirmar manualmente una solicitud `pending`, una transacción atómica en PostgreSQL vuelve a verificar que no exista solapamiento antes de cambiar el estado.
- **iCal sin datos completos**: los eventos `.ics` importados por n8n se almacenan en `AvailabilityBlock` vinculados a `CalendarConnection` y `Unit` mediante identificador externo (`external_uid`), sin requerir `Guest` ni tarifas obligatorias.
- **Escalabilidad SaaS**: la separación `Property` → `Unit`, el rol granular en `OrganizationMembership`, `Plan`/`Subscription` y el campo tipado de origen en `Booking`/`CalendarConnection` dejan preparado el sistema para múltiples alojamientos, equipos operativos y futuros canales API oficiales sin alterar la estructura base.

---

## 7. Decisiones de diseño que requieren aprobación (previo a Fase 2.3.2)

1. **Separación `Booking` vs. `AvailabilityBlock` para iCal y bloqueos**:
   - Se propone guardar bloqueos manuales, de mantenimiento y eventos iCal en `AvailabilityBlock`, dejando `Booking` para reservas reales (directas o con datos de huésped).
   - *Alternativa*: unificar todo en `Booking` usando un tipo/estado especial para bloqueos sin huésped.
   - ¿Se aprueba mantener `AvailabilityBlock` separado de `Booking`?
2. **Unificación de limpieza y mantenimiento en `OperationalTask` + `Incident`**:
   - Se propone una única entidad `OperationalTask` diferenciada por tipo (`cleaning` | `maintenance`) y una entidad `Incident` para reportes de problemas.
   - ¿Se aprueba esta consolidación o se prefieren tablas separadas desde el inicio?
3. **Almacenamiento multi-idioma (`ES` / `EN` / `PT`)**:
   - Para contenido editable por el anfitrión (`Property`, `PropertyRule`, `PropertyFaq`), en la Fase 2.3.2 se puede usar estructura localizada por idioma (ej. mapa `es`/`en`/`pt` como en el frontend actual) en lugar de tablas de traducción separadas.
   - ¿Se aprueba este enfoque para mantener simplicidad en el MVP?
4. **Expiración de solicitudes `pending`**:
   - Dado que las solicitudes directas `pending` no bloquean indefinidamente las fechas, en la Fase 2.3.2 conviene definir una marca de expiración temporal (ej. `expires_at` o revisión manual) para limpiar solicitudes abandonadas.
   - ¿Qué comportamiento prefieren cuando una solicitud `pending` queda sin confirmar por varios días (mantenerla solo como historial `expired` o permitir confirmarla mientras siga libre)?

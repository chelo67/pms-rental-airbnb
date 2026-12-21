# FASE 2.2 — Arquitectura General del PMS SaaS

**Proyecto:** PMS SaaS para gestión de alojamientos turísticos (`pms-rental-airbnb`)  
**Base de partida:** Auditoría técnica del frontend (`docs/PHASE_2_1_FRONTEND_AUDIT.md`) sobre Next.js 16.5.3 (App Router + Turbopack) + TypeScript.  
**Alcance:** Documento de diseño y arquitectura técnica previo al diseño de base de datos (Fase 2.3). No incluye código ejecutable ni definiciones SQL.

---

## 1. Resumen ejecutivo

El sistema evolucionará desde una landing estática de propiedad única (*Loft Botánico – Palermo Soho*) hacia un **PMS SaaS multi-tenant** donde múltiples organizaciones puedan administrar sus propiedades, unidades, reservas, huéspedes, operaciones de limpieza/mantenimiento y canales de venta directa.

La arquitectura se apoya en un núcleo monolítico modular en **Next.js 16 (App Router)** que sirve tanto el **área pública** (landings SEO por propiedad con reservas directas y conserje IA) como el **área privada** (panel operativo del PMS), respaldado por:
- **Supabase Cloud** como plataforma de datos (PostgreSQL con Row Level Security para aislamiento multi-tenant, Supabase Auth para sesiones y Supabase Storage para multimedia).
- **n8n** en VPS dedicado para orquestación de automatizaciones asíncronas (sincronización iCal, notificaciones por email/WhatsApp, alertas de limpieza), sin delegarle nunca la validación crítica de disponibilidad o creación de reservas.
- **OpenAI API** consumida exclusivamente desde un Route Handler en Next.js para potenciar el conserje IA multilingüe (`ES` / `EN` / `PT`) con contexto dinámico por propiedad y por reserva.

---

## 2. Diagrama de arquitectura general

```mermaid
flowchart TB
  subgraph Clients["Clientes / Navegadores"]
    Guest["Huésped / Visitante<br/>(Landing Pública + Conserje IA)"]
    Staff["Anfitrión / Operador PMS<br/>(Panel Privado)"]
  end

  subgraph VPS_Next["VPS 1 — Next.js 16 (Reverse Proxy HTTPS)"]
    Proxy["Proxy / Auth Guard<br/>(proxy.ts)"]
    RSC["App Router<br/>Server & Client Components"]
    API_Public["Route Handlers Públicos<br/>(/api/public/*, /api/concierge)"]
    API_PMS["Route Handlers Privados<br/>(/api/pms/*)"]
    API_Hooks["Route Handlers Webhooks<br/>(/api/webhooks/n8n)"]
    Services["Capa de Servicios y Validación Zod"]
  end

  subgraph Supabase["Supabase Cloud"]
    Auth["Supabase Auth<br/>(JWT / Cookies SSR)"]
    DB["PostgreSQL + RLS<br/>(Multi-tenant + RPCs atómicas)"]
    Storage["Supabase Storage<br/>(Fotos, videos, adjuntos)"]
  end

  subgraph VPS_N8N["VPS 2 — n8n (HTTPS)"]
    N8N["Workflows n8n<br/>(Cron iCal, Notificaciones, Limpieza)"]
  end

  subgraph External["Servicios y Canales Externos"]
    OpenAI["OpenAI API"]
    Airbnb["Airbnb / Booking.com<br/>(Feeds .ics / APIs futuras)"]
    WhatsApp["WhatsApp<br/>(wa.me / API Business)"]
    Email["Proveedor Email Transaccional"]
  end

  Guest -->|HTTPS| Proxy
  Staff -->|HTTPS| Proxy
  Proxy --> RSC
  RSC --> Services
  Guest -->|Fetch| API_Public
  Staff -->|Fetch / Mutations| API_PMS
  API_Public --> Services
  API_PMS --> Services
  API_Hooks --> Services

  Services -->|"@supabase/ssr (anon / user JWT)"| Auth
  Services -->|"Consultas y RPCs con RLS"| DB
  Services -->|"Service Role (solo backend)"| DB
  Services --> Storage

  API_Public -->|"/api/concierge"| OpenAI
  Services -->|"Webhook firmado + Idempotency-Key"| N8N
  N8N -->|"Callback autenticado"| API_Hooks
  N8N -->|"Pull .ics"| Airbnb
  N8N --> Email
  N8N --> WhatsApp
  Guest -.->|"Derivación directa"| WhatsApp
```

---

## 3. Arquitectura frontend

El frontend se mantiene en **Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4**, corrigiendo las limitaciones detectadas en la auditoría (Fase 2.1):

1. **Server Components por defecto, Client Components como islas**:
   - En la landing pública, el layout, la carga inicial de la propiedad y las secciones informativas (`PropertySummary`, `Amenities`, `HouseRules`, `Location`, `Reviews`, `Footer`) pasan a renderizarse en el servidor (RSC) para reducir el bundle JS y mejorar SEO/LCP.
   - Permanecen como Client Components únicamente las islas con interactividad o estado de navegador: selector de idioma (`Navbar`), galería modal (`HeroGallery`, `Lightbox`, `VideoModal`), flujo de fechas/cotización (`BookingCard`, `BookingCalendar`, `MobileBookingBar`) y chat (`AiConcierge`).
   - En el panel privado del PMS (`/dashboard/**`), el shell de navegación y las páginas de detalle cargan datos iniciales en Server Components y delegan tablas, formularios, calendarios operativos y mutaciones a Client Components.
2. **Gestión de estado y cache en cliente**:
   - **TanStack React Query** (ya instalado en `providers.tsx`) gestiona lecturas dinámicas, caché, revalidación optimista y mutaciones en el panel privado y en la consulta de disponibilidad actualizada en la landing.
   - `LanguageProvider` mantiene la preferencia `ES` / `EN` / `PT` sincronizada entre cliente y diccionarios de UI.
3. **Sistema de diseño y librerías UI**:
   - Se conservan las primitivas de `shadcn/ui` ya instaladas (`sidebar`, `table`, `form`, `dialog`, `select`, `tabs`, `badge`, `sonner`, etc.) para acelerar la construcción del panel privado, combinadas con `react-hook-form` + `zod` en formularios administrativos.
   - Se habilita optimización de imágenes con `next/image` y `remotePatterns` apuntando a Supabase Storage (y dominios permitidos) en reemplazo de `unoptimized: true` cuando corresponda.

### Estructura de carpetas propuesta

```text
src/
├── app/
│   ├── (public)/                    # Grupo de rutas públicas (sin chrome del PMS)
│   │   ├── page.tsx                 # Landing comercial del PMS SaaS
│   │   └── p/[slug]/                # Landing pública individual por alojamiento (ej. Loft Botánico)
│   │       ├── page.tsx
│   │       └── booking/[token]/page.tsx  # Vista de reserva y Conserje IA por token revocable
│   ├── (auth)/                      # Login, recuperación, callback OAuth/magic link
│   │   ├── login/page.tsx
│   │   └── auth/callback/route.ts
│   ├── (pms)/                       # Grupo de rutas privadas del PMS
│   │   └── dashboard/
│   │       ├── layout.tsx           # Guard de sesión + organización activa + Sidebar
│   │       ├── page.tsx             # Resumen operativo y KPIs
│   │       ├── properties/          # Alojamientos y unidades
│   │       ├── calendar/            # Calendario maestro multi-unidad
│   │       ├── bookings/            # Reservas, check-in / check-out
│   │       ├── guests/              # Directorio / CRM de huéspedes
│   │       ├── cleaning/            # Tareas de limpieza
│   │       ├── maintenance/         # Incidencias y mantenimiento
│   │       └── settings/            # Organización, miembros, roles, canales iCal
│   ├── api/
│   │   ├── public/                  # Disponibilidad, cotización y solicitud de reserva
│   │   ├── concierge/route.ts       # Route Handler del Conserje IA (OpenAI)
│   │   ├── pms/                     # Endpoints privados del panel (cuando no aplique Server Action)
│   │   └── webhooks/n8n/route.ts    # Recepción autenticada de callbacks desde n8n
│   ├── layout.tsx
│   ├── error.tsx
│   └── not-found.tsx
├── components/
│   ├── public/                      # Componentes actuales de landing pública
│   ├── pms/                         # Componentes del backoffice (tablas, formularios, Gantt)
│   └── ui/                          # Primitivas shadcn/ui compartidas
├── lib/
│   ├── supabase/                    # Clientes server, browser y admin (service_role)
│   ├── services/                    # Lógica de negocio pura (bookings, availability, properties, concierge, n8n)
│   ├── validations/                 # Esquemas Zod compartidos entre API y formularios
│   ├── auth/                        # Resolución de sesión, membresía y permisos
│   └── utils/                       # Helpers puros (fechas UTC, moneda, formato)
├── hooks/                           # Hooks React reutilizables
├── data/                            # Diccionarios i18n estáticos de interfaz (ui.ts)
└── proxy.ts                         # Protección de rutas privadas y refresco de sesión (Next.js 16)
```

---

## 4. Arquitectura backend

Todo el backend de aplicación vive dentro de **Next.js 16** (eliminando la necesidad de un servidor separado en Laravel u otro framework):

1. **Capa de entrada (`Route Handlers` y `Server Actions`)**:
   - **Route Handlers (`src/app/api/**`)**: usados para endpoints HTTP explícitos, consumo desde el cliente público (cotización, creación de solicitud de reserva, chat `/api/concierge`), exportación de feeds `.ics` propios, y webhooks entrantes desde n8n (`/api/webhooks/n8n`).
   - **Server Actions**: utilizables en mutaciones internas del panel privado (`/dashboard/**`) cuando el formulario o acción pertenece al flujo React del PMS.
2. **Capa de servicios de negocio (`src/lib/services/`)**:
   - Encapsula las reglas de dominio independientemente del transporte HTTP/Action: cálculo de tarifas, verificación de disponibilidad sin solapamientos, transiciones de estado de reserva, generación de tareas de limpieza al confirmar/finalizar estadías y despacho de eventos hacia n8n.
3. **Validación estricta (`src/lib/validations/`)**:
   - Toda entrada externa (formularios públicos, mutaciones del PMS, payloads de webhooks y requests al conserje IA) se valida con **Zod** antes de tocar la base de datos.
4. **Protección de rutas y sesiones (`src/proxy.ts` + guards en servidor)**:
   - En Next.js 16 (`proxy.ts` reemplaza a `middleware.ts`), se refrescan cookies de sesión de Supabase Auth y se redirige a `/login` cualquier petición sin sesión hacia `/dashboard/**`.
   - Adicionalmente, cada Server Component, Server Action y Route Handler privado valida la sesión en servidor mediante `supabase.auth.getUser()` (nunca confiando únicamente en el proxy ni en datos del cliente) y verifica la membresía activa sobre la organización solicitada.

---

## 5. Arquitectura multi-tenant

El sistema es **multi-tenant desde la concepción**, usando aislamiento lógico compartido en PostgreSQL mediante `organization_id` y **Row Level Security (RLS)**.

### Jerarquía conceptual de entidades

1. **Organización (`Organization`)**: unidad raíz de aislamiento (anfitrión independiente, gestor de propiedades o agencia).
2. **Usuario (`User`)** y **Membresía (`Membership`)**: un usuario autenticado en Supabase Auth puede pertenecer a una o más organizaciones, con un **Rol** específico por membresía:
   - `owner`: control total de la organización, facturación y eliminación.
   - `admin`: gestión completa de propiedades, usuarios, integraciones y reservas.
   - `manager` / `staff`: operación diaria (reservas, calendario, huéspedes, check-in/out).
   - `housekeeping` (limpieza): acceso acotado a tareas de limpieza asignadas y estado operativo de unidades (sin acceso a facturación ni datos financieros).
   - `maintenance` (mantenimiento): acceso acotado a tickets/incidencias de mantenimiento de las unidades asignadas.
3. **Propiedad (`Property`)**: alojamiento o edificio perteneciente a una organización (ubicación, descripción, comodidades, reglas, galería, configuración pública y `slug` único).
4. **Unidad (`Unit`)**: unidad reservable dentro de una propiedad (departamento, cabaña, habitación). Una propiedad de tipo casa/loft completo tendrá 1 unidad; un complejo o edificio tendrá *N* unidades, cada una con su propia disponibilidad, tarifas, calendario iCal y tareas de limpieza.
5. **Reserva (`Booking`)**: asociada a una `Unit` (y por herencia/desnormalización controlada a `organization_id` para simplificar políticas RLS y consultas), con fechas `check_in`/`check_out`, origen (directa, Airbnb, Booking, bloqueo manual), estado y desglose económico.
6. **Huésped (`Guest`)**: registro de contacto e historial dentro de la organización (aislado por `organization_id` para evitar fugas de PII entre tenants).
7. **Personal operativo**: usuarios con rol operativo (`housekeeping`, `maintenance`) o perfiles operativos vinculados a la organización.

### Principios de aislamiento con PostgreSQL RLS

- **RLS obligatorio en todas las tablas del esquema expuesto**: ninguna tabla en `public` queda sin políticas activas.
- **Propagación de `organization_id`**: toda tabla de negocio multi-tenant referencia `organization_id` (directamente o mediante relación verificada con `memberships`) para que las políticas RLS evalúen pertenencia en una única verificación indexada.
- **Sin `user_metadata` en políticas**: las decisiones de autorización se basan en tablas de membresía (`memberships`) o claims inmutables del servidor (`app_metadata`), nunca en `raw_user_meta_data` editable por el usuario.
- **Lectura pública acotada**: las tablas públicas de catálogo (propiedades publicadas, fotos, comodidades, reglas, reseñas aprobadas) solo exponen registros marcados como publicados; la disponibilidad pública se expone únicamente como rangos de fechas ocupadas sin PII de huéspedes.
- **Escrituras sensibles atómicas**: la creación/confirmación de reservas valida solapamientos en PostgreSQL (restricción de exclusión / función transaccional) para evitar condiciones de carrera entre dos huéspedes o entre una reserva directa y una sincronización iCal. Las solicitudes directas nacen en estado `pending` y **no bloquean indefinidamente las fechas** (su expiración o confirmación manual por el anfitrión libera o consolida la disponibilidad).

---

## 6. Separación entre área privada y área pública

### Estrategia de URLs

| Área | Ruta | Propósito |
| :--- | :--- | :--- |
| **Pública** | `/` | Landing comercial del PMS SaaS para captación de anfitriones y administradores. |
| **Pública** | `/p/[slug]` | Landing individual por alojamiento (soporta `?lang=es|en|pt` o preferencia de usuario). *Loft Botánico* se conserva como propiedad de ejemplo en su ruta individual. *(Extensible en el futuro a dominios personalizados por organización mediante resolución de `Host` en `proxy.ts`)*. |
| **Pública** | `/p/[slug]/booking/[token]` | Vista acotada de estado de reserva, instrucciones de check-in y Conserje IA contextual para el huésped mediante token seguro, sin contraseña, revocable y limitado exclusivamente a esa reserva. |
| **Auth** | `/login`, `/auth/callback` | Inicio de sesión del personal y anfitriones. |
| **Privada (PMS)** | `/dashboard` | Vista general operativa (check-ins/outs del día, ocupación, alertas). |
| **Privada (PMS)** | `/dashboard/properties` | CRUD de alojamientos y sus **unidades** (`/properties/[id]`). |
| **Privada (PMS)** | `/dashboard/calendar` | Calendario maestro multi-propiedad/unidad con bloqueos manuales. |
| **Privada (PMS)** | `/dashboard/bookings` | Gestión de reservas, estados, pagos y check-in / check-out. |
| **Privada (PMS)** | `/dashboard/guests` | Directorio y CRM de huéspedes. |
| **Privada (PMS)** | `/dashboard/cleaning` | Agenda y estados de limpieza vinculados a check-outs. |
| **Privada (PMS)** | `/dashboard/maintenance` | Registro y seguimiento de incidencias de mantenimiento. |
| **Privada (PMS)** | `/dashboard/settings` | Configuración de organización, usuarios/permisos, integraciones iCal y webhooks. |

### Distribución funcional

- **Área Pública**: consume solo datos públicos de la propiedad/unidad, tarifas vigentes, rangos de fechas bloqueadas (sin PII), formulario de reserva directa (que crea una solicitud en estado `pending` para confirmación manual y coordinación de pago offline vía WhatsApp/transferencia, sin pasarelas de pago online en el MVP) y el **Conserje IA**. En la galería principal (`HeroGallery.tsx`) se mantiene únicamente el botón verde de recorrido en video en el encabezado.
- **Área Privada**: requiere sesión autenticada + membresía activa; expone todas las operaciones administrativas y operativas filtradas por organización y rol.

---

## 7. Integración con Supabase

| Componente Supabase | Responsabilidad arquitectónica |
| :--- | :--- |
| **PostgreSQL** | Almacén principal transaccional multi-tenant (organizaciones, propiedades, unidades, reservas, huéspedes, tareas, logs de auditoría/concierge). |
| **RLS (Row Level Security)** | Primera línea de aislamiento entre organizaciones y control de acceso por rol en lecturas y escrituras. |
| **Funciones PostgreSQL** | Operaciones atómicas y seguras: verificación de disponibilidad y creación de reserva sin doble reserva, cálculo agregado de disponibilidad pública sin exponer PII. Las funciones `SECURITY DEFINER` necesarias (ej. consulta pública de rangos ocupados) se restringen a esquemas no expuestos o validan estrictamente los parámetros expuestos. |
| **Supabase Auth** | Autenticación de anfitriones y personal operativo mediante `@supabase/ssr` con cookies HTTP-only. |
| **Supabase Storage** | Almacenamiento de imágenes/videos de propiedades (bucket público optimizado por CDN) y documentos o comprobantes internos (bucket privado con URLs firmadas y políticas RLS por `organization_id`). |

### Niveles de acceso desde Next.js

1. **Acceso Público (`anon` / cliente SSR sin sesión)**:
   - Lee propiedades publicadas, fotos, amenities, reglas, reseñas y disponibilidad agregada (solo fechas ocupadas).
   - No tiene acceso de lectura a `bookings` completas, `guests` ni `cleaning_tasks`.
2. **Acceso Autenticado (`authenticated` con JWT de usuario vía `@supabase/ssr`)**:
   - Opera en el panel privado `/dashboard/**` sujeto a RLS según `organization_id` y rol en `memberships`.
3. **Operaciones Administrativas Privilegiadas (`service_role` — estrictamente server-only)**:
   - Nunca se expone en variables `NEXT_PUBLIC_*` ni en Client Components.
   - Se utiliza únicamente en Route Handlers server-side concretos: creación de solicitudes de reserva pública desde visitantes anónimos (tras validación Zod y verificación atómica de disponibilidad), procesamiento de webhooks autenticados de n8n (`/api/webhooks/n8n`) y carga de contexto completo en `/api/concierge` cuando corresponda.

---

## 8. Arquitectura de n8n

**Principio rector:** **n8n es un orquestador asíncrono de automatizaciones y mensajería, nunca la fuente de verdad.** n8n **no** valida disponibilidad ni ejecuta por su cuenta lógica crítica de reservas. Toda mutación de estado pasa por Route Handlers de Next.js o funciones atómicas de PostgreSQL.

### Patrón de comunicación bidireccional

1. **Next.js → n8n (Eventos de negocio)**:
   - Ante un evento relevante (`booking.requested`, `booking.confirmed`, `booking.cancelled`, `checkin.upcoming`, `cleaning.scheduled`, `concierge.handoff`), Next.js envía un `POST` autenticado (cabecera HMAC/secreto compartido) al webhook de n8n.
   - Cada evento incluye `event_id` (UUID), `organization_id`, `occurred_at` y una **`Idempotency-Key`**.
2. **n8n → Next.js (Callbacks y sincronización)**:
   - Cuando n8n obtiene un feed `.ics` externo o completa una acción, envía los datos parseados a `/api/webhooks/n8n` en Next.js firmado con token/HMAC de servicio.
   - Next.js valida la firma, verifica idempotencia y ejecuta la actualización atómica en PostgreSQL.

### Confiabilidad, reintentos y observabilidad

- **Idempotencia**: tanto los webhooks salientes como los entrantes (`/api/webhooks/n8n`) utilizan `event_id` / `external_uid` para que un reintento no duplique emails, mensajes de WhatsApp ni bloqueos de calendario.
- **Reintentos y manejo de errores**: n8n configura reintentos con backoff exponencial para fallos transitorios (rate limits de email/WhatsApp, timeouts de `.ics`). Los fallos definitivos se derivan a un workflow de error que registra el incidente en una tabla de logs de integración en Supabase y alerta al administrador.
- **Registro de ejecuciones**: cada disparo de evento y resultado de sincronización queda trazado con estado (`pending`, `success`, `failed`), timestamp y payload resumido para diagnóstico desde `/dashboard/settings`.

---

## 9. Arquitectura del conserje IA

Evolución directa del actual `src/components/AiConcierge.tsx` y `src/lib/concierge.ts`:

1. **Endpoint dedicado en Next.js**: `POST /api/concierge` (Route Handler server-side con `OPENAI_API_KEY` privada y rate limiting básico por IP/sesión).
2. **Contexto dinámico por propiedad**:
   - Al recibir una consulta para una propiedad (`propertyId` / `slug`), el Route Handler carga desde Supabase (y caché de corta duración) la ficha de la propiedad: descripción, comodidades, reglas de la casa, horarios de check-in/out, ubicación/transporte y su **base de conocimiento (FAQs) propia**.
3. **Contexto de reserva (cuando exista acceso válido)**:
   - El huésped accede mediante un enlace único con **token seguro, sin contraseña**, revocable y limitado exclusivamente a esa reserva (`/p/[slug]/booking/[token]`). Al validar el token en servidor, el endpoint inyecta únicamente los datos de esa estadía (fechas, unidad asignada, estado, instrucciones de check-in si corresponde). **Nunca** se expone información de otras reservas ni de otros huéspedes.
4. **Soporte multilingüe (`ES` / `EN` / `PT`)**:
   - El cliente envía el idioma activo (`lang`), y el prompt del sistema instruye a OpenAI a responder en ese idioma respetando el tono del alojamiento.
5. **Historial de conversaciones**:
   - Se mantiene `conversation_id` para persistir mensajes en Supabase (asociados a `organization_id` y `property_id`), permitiendo continuidad de sesión y auditoría por parte del anfitrión.
6. **Capacidades y límites (Tool Calling / Acciones autorizadas)**:
   - **Consultas autorizadas (solo lectura)**: verificar disponibilidad para un rango de fechas y calcular cotización oficial llamando al servicio interno de `availability`/`pricing` (nunca dejando que el LLM invente precios o fechas).
   - **Acciones autorizadas**: registrar una pre-solicitud de contacto o escalamiento.
   - **Derivación al anfitrión**: cuando el huésped solicita algo fuera de políticas (ej. early check-in especial, mascota no confirmada, reclamo) o el modelo detecta baja confianza, ofrece derivación inmediata a WhatsApp y dispara un evento `concierge.handoff` hacia n8n para notificar al anfitrión con el resumen de la conversación.

---

## 10. Integraciones externas

| Integración | Estado / Disponibilidad | Enfoque técnico |
| :--- | :--- | :--- |
| **OpenAI API** | Disponible de inmediato (API key estándar) | Consumida exclusivamente desde `POST /api/concierge` en Next.js (con `OPENAI_API_KEY` en servidor). |
| **Importación y exportación iCal (`.ics`)** | Disponible de inmediato (estándar abierto) | **Importación**: n8n consulta periódicamente las URLs `.ics` configuradas por unidad (Airbnb, Booking.com u otros) y envía los bloqueos a Next.js. **Exportación**: Next.js expone un endpoint `.ics` por unidad con token secreto para que Airbnb/Booking lean las reservas directas. *(Limitación conocida de iCal: sincronización eventual con latencia de minutos/horas, solo bloqueos de fechas sin datos completos de tarifa/huésped).* |
| **Airbnb (API oficial)** | Futura / Requiere aprobación de partner | Airbnb no ofrece API pública abierta de reservas/mensajería para cualquier app; requiere programa de Connectivity Partner. Se cubre inicialmente con **iCal** y se abstrae la capa `channel_connections` para conectar API oficial a futuro. |
| **Booking.com (Connectivity API)** | Futura / Requiere acuerdo oficial | Requiere certificación como Connectivity Partner de Booking.com. Se cubre inicialmente con **iCal** manteniendo el adaptador desacoplado. |
| **Email transaccional** | Disponible de inmediato (Resend / Postmark / SMTP) | Disparado desde workflows de n8n ante eventos de reserva, recordatorios de check-in y alertas operativas. |
| **WhatsApp** | MVP: Nivel 1 / Futuro: Nivel 2 | **MVP (inmediato)**: enlaces profundos `https://wa.me/...` prellenados desde el frontend para contacto directo huésped → anfitrión, complementados con notificaciones automáticas por **email mediante n8n**. **Iteración futura**: WhatsApp Cloud API (Meta) para mensajería automatizada. |

---

## 11. Infraestructura y despliegue

```text
[Internet / DNS]
   ├── app.tudominio.com      ──▶ VPS 1 (Reverse Proxy HTTPS + Next.js 16)
   ├── n8n.tudominio.com      ──▶ VPS 2 (Reverse Proxy HTTPS + n8n)
   └── *.supabase.co          ──▶ Supabase Cloud (Postgres, Auth, Storage)
```

1. **VPS para Next.js**:
   - Ejecuta la aplicación Next.js 16 en modo servidor (`next start` gestionado con systemd/PM2 o contenedor Docker) detrás de un reverse proxy (Caddy o Nginx) con certificados TLS automáticos (Let's Encrypt).
   - Nota: Se debe contemplar que la configuración actual incluye `netlify.toml` del prototipo inicial; al migrar al VPS propio, el build y runtime pasarán a ejecutarse en el VPS con Node 22 LTS.
2. **VPS para n8n**:
   - Instancia aislada con Docker Compose + PostgreSQL propio (o SQLite según volumen inicial) para el estado interno de n8n, detrás de reverse proxy HTTPS (`n8n.tudominio.com`), acceso restringido por autenticación y firewall solo permitiendo puertos 80/443 y SSH.
3. **Supabase Cloud**:
   - Proyectos separados por entorno (**Staging** y **Producción**), aprovechando los backups automáticos diarios de Supabase Cloud (y snapshots periódicos de configuración).
4. **Dominio y subdominios**:
   - Producción: `app.<dominio>` (o `<dominio>`) para Next.js, `n8n.<dominio>` para automatizaciones.
   - Staging: `staging.<dominio>` y `n8n-staging.<dominio>` apuntando al proyecto Supabase de Staging.
5. **Variables de entorno**:
   - **Públicas (`NEXT_PUBLIC_*`)**: únicamente URL del proyecto Supabase y clave pública/publishable (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` / publishable key), URL pública de la app.
   - **Privadas (solo servidor en VPS)**: `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`, `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`, secretos de firma de tokens. Nunca comiteadas al repositorio.
6. **Logs y backups**:
   - Logs estructurados de Next.js (stdout/journald o plataforma de logs) y logs de ejecuciones en n8n + tabla de auditoría de eventos en Postgres.
   - Backups automáticos en Supabase Cloud (DB) y respaldo diario de volúmenes/workflows de n8n en el VPS 2.
7. **Separación Staging vs. Producción**:
   - Dos ramas/despliegues independientes en GitHub, variables de entorno aisladas, proyectos Supabase separados y workflows n8n duplicados por entorno para evitar enviar notificaciones reales o pisar calendarios productivos durante pruebas.

---

## 12. Decisiones arquitectónicas clave (ADR resumido)

| ID | Decisión | Justificación |
| :--- | :--- | :--- |
| **ADR-01** | Monolito modular en Next.js 16 (App Router + Route Handlers + Services) | Evita mantener dos codebases (ej. Next + Laravel), comparte tipos TypeScript/Zod entre UI y API y simplifica el despliegue en un único VPS de aplicación. |
| **ADR-02** | Multi-tenancy con PostgreSQL + `organization_id` + RLS | Aislamiento fuerte a nivel de motor de base de datos, compatible nativamente con Supabase Auth y escalable sin gestionar múltiples bases de datos por cliente. |
| **ADR-03** | Modelo `Property` → `Unit` desde el inicio | Permite soportar tanto alojamientos únicos (1 propiedad = 1 unidad) como edificios o complejos con múltiples departamentos sin reescribir reservas ni calendarios. |
| **ADR-04** | n8n como orquestador asíncrono, nunca como motor de reservas | Mantiene la integridad transaccional y las reglas de disponibilidad dentro de Next.js + PostgreSQL, evitando condiciones de carrera y lógica duplicada en workflows visuales. |
| **ADR-05** | iCal como sincronización inicial con OTAs + capa desacoplada | Permite salir a producción con Airbnb/Booking sin esperar certificaciones de partner oficial, dejando lista la arquitectura para APIs directas en el futuro. |
| **ADR-06** | Conserje IA vía Route Handler `/api/concierge` con datos reales | Protege `OPENAI_API_KEY`, permite inyectar contexto actualizado de Supabase y evita alucinaciones en precios/fechas mediante consultas deterministas al backend. |

---

## 13. Riesgos técnicos y mitigaciones

| Riesgo | Impacto | Mitigación |
| :--- | :--- | :--- |
| **Overbooking por latencia de iCal** | Alto | Aplicar validación atómica en PostgreSQL al crear reservas directas, configurar polling frecuente en n8n con margen de seguridad y mantener bloqueos inmediatos al confirmar cualquier reserva. |
| **Fuga de datos entre tenants (RLS mal configurado)** | Crítico | Habilitar RLS en todas las tablas de `public`, evitar `user_metadata` en políticas, usar `service_role` solo en endpoints puntuales validados y probar políticas con tests automatizados por rol/organización. |
| **Alucinaciones del Conserje IA en tarifas o disponibilidad** | Medio | No incluir reglas de cálculo en texto libre como única fuente; exponer funciones deterministas (`quote`, `checkAvailability`) como herramientas del asistente y exigir derivación al anfitrión ante dudas. |
| **Exposición accidental de secretos (`service_role`, `OPENAI_API_KEY`)** | Crítico | Separar estrictamente módulos `server-only`, nunca prefijar secretos con `NEXT_PUBLIC_` y auditar bundles/variables en CI. |
| **Pérdida de eventos entre Next.js y n8n por caídas de red** | Medio | Persistir registro de eventos salientes (`outbox` / log de webhooks), firmar peticiones, usar `Idempotency-Key` y habilitar reintentos con backoff. |

---

## 14. Cuestiones definidas y aprobadas (Cierre Fase 2.2)

Todas las definiciones clave de producto y arquitectura para iniciar la **Fase 2.3 (Diseño de Base de Datos en Supabase)** quedaron **resueltas y aprobadas**:

1. **Reserva directa (`[RESUELTO]`):** En el MVP se implementará una solicitud de reserva con estado `pending`, que el anfitrión confirmará manualmente después de revisar la disponibilidad y coordinar el pago por WhatsApp, transferencia u otro medio offline. No se incorporarán pasarelas de pago online en esta primera etapa. Las solicitudes pendientes no bloquearán indefinidamente las fechas.
2. **Ruta raíz `/` (`[RESUELTO]`):** Será la landing comercial del PMS SaaS. Las páginas individuales de los alojamientos estarán disponibles en `/p/[slug]`. La landing actual del *Loft Botánico* se conservará como propiedad de ejemplo en su ruta individual.
3. **Botón de video (`[RESUELTO]`):** Se conservará únicamente el botón verde del encabezado de `HeroGallery.tsx` (eliminando el botón overlay duplicado sobre la imagen al refactorizar).
4. **Acceso del huésped (`[RESUELTO]`):** Se utilizará un enlace único con token seguro, sin contraseña, para acceder a la información de su reserva y al Conserje IA contextual (`/p/[slug]/booking/[token]`). El token podrá revocarse y su acceso estará limitado exclusivamente a esa reserva.
5. **WhatsApp (`[RESUELTO]`):** En el MVP se utilizarán enlaces `wa.me` para contacto directo y notificaciones automáticas por email mediante n8n. WhatsApp Cloud API quedará para una iteración posterior.

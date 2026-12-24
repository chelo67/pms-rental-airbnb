# FASE 2.1 — Auditoría Técnica del Frontend

**Proyecto:** PMS SaaS para gestión de alojamientos turísticos (`pms-rental-airbnb`)  
**Estado actual:** Landing pública de reservas directas para una propiedad única (*Loft Botánico – Palermo Soho*), migrada de TanStack Start + Vite a **Next.js 16.5.3** (App Router + Turbopack).  
**Alcance de este documento:** Análisis técnico exclusivo del estado actual del frontend (sin modificaciones de código ni refactorizaciones) como base para diseñar la arquitectura de backend, base de datos en Supabase, automatizaciones en n8n y asistente con OpenAI API.

---

## 1. Estructura del proyecto

```text
pms-rental-airbnb/
├── .lovable/                        # Metadatos y plan original de Lovable
├── docs/                            # Documentación técnica (nuevo)
│   └── PHASE_2_1_FRONTEND_AUDIT.md
├── public/
│   ├── favicon.svg
│   └── robots.txt
├── src/
│   ├── app/                         # Next.js App Router
│   │   ├── error.tsx                # Error boundary global del segmento raíz
│   │   ├── layout.tsx               # RootLayout, fuentes (DM Sans, Fraunces) y metadata base
│   │   ├── not-found.tsx            # Página 404
│   │   ├── page.tsx                 # Ruta "/" (metadata SEO/OG + <HomePage />)
│   │   └── providers.tsx            # QueryClientProvider + LanguageProvider
│   ├── components/
│   │   ├── ui/                      # 46 primitivas shadcn/ui (solo sheet.tsx en uso)
│   │   ├── AiConcierge.tsx          # Widget flotante de chat FAQ (simulado localmente)
│   │   ├── Amenities.tsx            # Grilla de comodidades
│   │   ├── BookingCalendar.tsx      # Calendario mensual interactivo propio
│   │   ├── BookingCard.tsx          # Tarjeta de cotización y solicitud por WhatsApp
│   │   ├── Footer.tsx               # Pie de página con contacto directo
│   │   ├── HeroGallery.tsx          # Encabezado, galería bento, botón de video y acciones
│   │   ├── HomePage.tsx             # Contenedor cliente principal de la landing
│   │   ├── HouseRules.tsx           # Reglas de la casa y horarios
│   │   ├── Lightbox.tsx             # Visor modal de fotos (Radix Dialog)
│   │   ├── Location.tsx             # Mapa embebido de Google Maps y puntos cercanos
│   │   ├── MobileBookingBar.tsx     # Barra inferior fija en móvil + Sheet con BookingCard
│   │   ├── Navbar.tsx               # Barra de navegación fija + selector ES/EN/PT
│   │   ├── PropertySummary.tsx      # Resumen de capacidad y descripción del espacio/barrio
│   │   ├── Reviews.tsx              # Calificación promedio y tarjetas de reseñas
│   │   ├── VideoModal.tsx           # Modal con reproductor <video> HTML5
│   │   └── icons.ts                 # Mapeo de claves de íconos a lucide-react
│   ├── data/
│   │   ├── property.ts              # Fuente única de datos de la propiedad (hardcodeada)
│   │   └── ui.ts                    # Diccionarios i18n (es, en, pt)
│   ├── hooks/
│   │   ├── use-booking.ts           # Estado de fechas, bloqueo, huéspedes y cotización
│   │   ├── use-language.tsx         # Contexto de idioma (es/en/pt) con localStorage
│   │   └── use-mobile.tsx           # Detección de viewport móvil (< 768px)
│   ├── lib/
│   │   ├── booking.ts               # Reglas puras de fechas, disponibilidad, tarifas y WhatsApp
│   │   ├── concierge.ts             # Normalización y matching por palabras clave (findFaq)
│   │   ├── lovable-error-reporting.ts # Hook opcional de reporte de errores de Lovable
│   │   └── utils.ts                 # Helper cn() (clsx + tailwind-merge)
│   ├── test/
│   │   ├── app-routing.test.tsx     # Tests de renderizado, cambio a PT y modal de video
│   │   ├── booking.test.ts          # Tests unitarios de lógica de reservas
│   │   └── setup.ts                 # Configuración Vitest + jsdom
│   └── styles.css                   # Tailwind CSS v4 (@theme inline, tokens oklch)
├── AGENTS.md                        # Reglas del proyecto y bloques de Lovable/Next.js
├── components.json                  # Configuración shadcn/ui (style: new-york, rsc: true)
├── eslint.config.js                 # ESLint flat config + next/core-web-vitals + prettier
├── netlify.toml                     # Build settings para Netlify (Node 22, publish .next)
├── next.config.ts                   # images: { unoptimized: true }
├── package.json
├── postcss.config.mjs               # @tailwindcss/postcss
├── tsconfig.json
└── vitest.config.ts
```

---

## 2. Listado de páginas y rutas

Actualmente existe **una sola ruta pública** en App Router (`src/app/`):

| Ruta | Archivo | Tipo | Descripción |
| :--- | :--- | :--- | :--- |
| `/` | `src/app/page.tsx` | Estática (prerenderizada) | Landing pública de *Loft Botánico – Palermo Soho*. Exporta `metadata` estática y renderiza `<HomePage />`. |
| `/_not-found` | `src/app/not-found.tsx` | Estática | Página 404 genérica con enlace a `/`. |
| *(Error boundary)* | `src/app/error.tsx` | Client Component | Captura errores de render en el árbol raíz y reporta opcionalmente a `window.__lovableEvents`. |

**Rutas inexistentes (pendientes para el PMS SaaS):**
- No existen rutas dinámicas multi-tenant para propiedades (ej. `/p/[slug]` o `/[slug]`).
- No existen rutas de autenticación (`/login`, `/auth/callback`).
- No existen rutas privadas/administrativas (`/dashboard`, `/properties`, `/bookings`, `/guests`, `/cleaning`, `/settings`).
- No existen Route Handlers (`src/app/api/**`) para webhooks, iCal, reservas ni OpenAI.

---

## 3. Listado de componentes principales

### Layouts y navegación
- **`src/app/layout.tsx`**: Define `<html lang="es">` con las fuentes `DM_Sans` y `Fraunces` (`next/font/google`), `metadata` base y envuelve la app en `<Providers>`.
- **`src/app/providers.tsx`**: Instancia `QueryClient` por árbol y provee `QueryClientProvider` + `LanguageProvider`.
- **`src/components/Navbar.tsx`**: Header fijo (`h-16`) con marca (`Loft Botánico`), anclas internas (`#galeria`, `#comodidades`, `#ubicacion`, `#resenas`) y selector de idioma `ES` / `EN` / `PT`.
- **`src/components/Footer.tsx`**: Pie de página con copyright (`© 2026`), enlaces directos a WhatsApp e Instagram.

### Landing pública y secciones de propiedad
- **`src/components/HomePage.tsx`**: Orquesta el estado único de `useBooking()` y distribuye la vista en 2 columnas en desktop (`minmax(0,1fr)_23rem` con `BookingCard` sticky) + `MobileBookingBar` + `AiConcierge`.
- **`src/components/HeroGallery.tsx`**: Ubicación, título `h1`, tagline, rating + enlace a reseñas, botón `"Ver recorrido en video"`, grilla bento de 5 fotos, botón overlay de video y botón `"Ver las 9 fotos"`. Abre `Lightbox` y `VideoModal`.
- **`src/components/Lightbox.tsx`**: Modal fullscreen con navegación por flechas/teclado (`ArrowLeft`/`ArrowRight`) sobre `photos`.
- **`src/components/VideoModal.tsx`**: Modal con etiqueta `<video controls autoPlay muted playsInline>` montado bajo demanda.
- **`src/components/PropertySummary.tsx`**: Grilla de 4 métricas rápidas (`maxGuests`, dormitorio, camas, baño) y párrafos descriptivos del espacio y del barrio.
- **`src/components/Amenities.tsx`**: Lista de comodidades con íconos mapeados desde `src/components/icons.ts`.
- **`src/components/HouseRules.tsx`**: Lista de reglas y horarios (check-in, check-out, no fumar, no fiestas, mascotas).
- **`src/components/Location.tsx`**: `<iframe>` de Google Maps, aviso de privacidad de dirección exacta y lista de puntos cercanos con tiempo a pie.
- **`src/components/Reviews.tsx`**: Puntaje global (`4.9 de 5`), total de reseñas (`128`) y grilla de reseñas individuales.

### Reservas y calendario
- **`src/components/BookingCard.tsx`**: Muestra precio por noche, cajas de Check-in / Check-out, badge `"Disponibilidad sincronizada con Airbnb"`, `BookingCalendar`, selector de huéspedes (`1` a `maxGuests`), desglose de cotización (`nights × nightly + cleaningFee`) y botón CTA que abre `https://wa.me/...` con el resumen prearmado.
- **`src/components/BookingCalendar.tsx`**: Calendario mensual propio (no usa `ui/calendar.tsx`), navega hasta `MAX_MONTHS_AHEAD = 11` meses, marca días bloqueados, seleccionados y rango activo.
- **`src/components/MobileBookingBar.tsx`**: Barra fija inferior (`lg:hidden`) que resume tarifa o cotización actual y abre un `Sheet` (`src/components/ui/sheet.tsx`) con `<BookingCard />`.

### Asistente IA
- **`src/components/AiConcierge.tsx`**: Widget flotante en esquina inferior derecha con estado abierto/cerrado, burbuja tooltip, historial de conversación en memoria React, animación de "escribiendo" (`800 ms`), botones de preguntas frecuentes sugeridas y formulario de texto libre.

### Primitivas UI (`src/components/ui/`)
- Existen **46 archivos** generados por shadcn/ui. **Solo `sheet.tsx` es importado por la aplicación** (`MobileBookingBar.tsx`). Los 45 restantes (`sidebar`, `table`, `form`, `calendar`, `chart`, `dialog`, `carousel`, etc.) no están conectados a ninguna vista.

---

## 4. Modelos de datos detectados

Definidos en `src/data/property.ts` y `src/lib/booking.ts`:

- **`Lang` y `Localized`**:
  - `Lang = "es" | "en" | "pt"`
  - `Localized = { es: string; en: string; pt: string }`
- **`Property`** (`src/data/property.ts`):
  - Identificación: `slug`, `shortName`, `name`, `tagline`, `locationLabel`
  - Capacidad y métricas: `rating: { score, count }`, `maxGuests`, `summary: { icon, label }[]`
  - Contenido: `description: { space, neighborhood }`, `photos: Photo[]`, `video: { src, poster }`
  - Tarifas y disponibilidad: `pricing: { currency, nightly, cleaningFee }`, `availability: { blockedRanges: { fromOffset, toOffset }[] }`
  - Detalles: `amenities[]`, `rules[]`, `location: { mapEmbedUrl, areaLabel, nearby[] }`, `reviews[]`
  - Contacto y concierge: `contact: { whatsappNumber, instagramHandle, instagramUrl }`, `concierge: { greeting, fallback, faqs: Faq[] }`
- **`Faq`**: `{ id, suggested, question, answer, keywords: string[] }`
- **`Review`**: `{ name, origin, date, rating, source: "Airbnb" | "Google", text }`
- **Modelos de reserva** (`src/lib/booking.ts`):
  - `Selection = { checkIn: string | null; checkOut: string | null }` (formato ISO `"YYYY-MM-DD"`)
  - `Pricing = { currency: string; nightly: number; cleaningFee: number }`
  - `Quote = { nights: number; subtotal: number; cleaningFee: number; total: number }`
- **Diccionario UI (`Dictionary` en `src/data/ui.ts`)**: `locale`, `nav`, `hero`, `sections`, `booking`, `concierge`, `footer`.

**Modelos ausentes:** No existen entidades para `Organization/Tenant`, `User/Host`, `Booking` persistente, `Guest`, `Payment`, `CleaningTask`, `CalendarFeed` (`.ics`) ni `ConciergeConversation`.

---

## 5. Datos ficticios e información hardcodeada identificada

Todos los datos de negocio viven estáticamente en `src/data/property.ts`:

- **Propiedad única**: `slug: "loft-botanico-palermo-soho"`, dirección aproximada en Palermo Soho, capacidad máxima `3` huéspedes.
- **Imágenes y video**: 9 URLs directas a Unsplash (`images.unsplash.com/photo-...`) y 1 video `.mp4` de Pexels (`videos.pexels.com/video-files/7578544/...`).
- **Precios**: `currency: "USD"`, `nightly: 65`, `cleaningFee: 25`.
- **Disponibilidad simulada**: `blockedRanges` usa offsets relativos al día actual (`fromOffset`/`toOffset`, ej. días `2–4`, `9–12`, `18–19`, `26–31`, `40–43`, `55–58`), en lugar de leer reservas reales o un feed `.ics`.
- **Reseñas y rating**: `rating: { score: 4.9, count: 128 }` y 3 reseñas fijas (`Emily R.`, `Rafael M.`, `Lucía y Martín`).
- **Contacto**: `whatsappNumber: "5491100000000"` (número ficticio de ejemplo), `instagramHandle: "@loftbotanico.ba"`.
- **Base de conocimiento del conserje**: 8 FAQs estáticas (`wifi`, `checkin`, `cafes`, `climate`, `checkout`, `pets`, `transport`, `payment`) con respuestas preescritas.
- **Año fijo en Footer**: `"© 2026 Loft Botánico"` hardcodeado en `src/components/Footer.tsx`.

---

## 6. Dependencias y librerías relevantes

Revisado `package.json`:

- **Framework y core**: `next` (`^16.5.3`), `react` (`^19.2.0`), `react-dom` (`^19.2.0`), `typescript` (`^5.8.3`).
- **Estilos e íconos**: `tailwindcss` (`^4.3.5`), `@tailwindcss/postcss` (`^4.3.5`), `tw-animate-css` (`^1.3.4`), `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react` (`^0.575.0`).
- **Estado / fetching**: `@tanstack/react-query` (`^5.101.1`) — instalado y montado en `providers.tsx`, **sin queries ni mutations implementadas aún**.
- **Formularios / validación / UI instaladas pero sin uso real en la app**:
  - `react-hook-form`, `@hookform/resolvers`, `zod` (solo referenciados por `ui/form.tsx` no usado).
  - `recharts`, `embla-carousel-react`, `react-day-picker`, `vaul`, `cmdk`, `sonner`, `input-otp`, `react-resizable-panels`.
  - 27 paquetes `@radix-ui/react-*` (la app productiva solo usa `@radix-ui/react-dialog` y `@radix-ui/react-dialog` vía `sheet.tsx`).
- **Testing y calidad**: `vitest` (`^4.1.12`), `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `eslint` + `eslint-config-next` + `prettier`.
- **Ausentes**: `@supabase/supabase-js`, `@supabase/ssr`, `openai` / `ai`, `ical` / parser `.ics`.

---

## 7. Funcionalidades implementadas visualmente vs. pendientes de lógica

### Implementadas (UI + lógica local en cliente)
- **Landing pública multi-idioma (`ES` / `EN` / `PT`)**: con persistencia en `localStorage` (`loft-botanico-lang`) y actualización de `document.documentElement.lang`.
- **Galería bento + Lightbox + VideoModal**: navegación por fotos con teclado y reproducción de video bajo demanda.
- **Cotizador y calendario interactivo**: selección de rango check-in/check-out validando pasado y fechas bloqueadas, cálculo de noches, tarifa de limpieza y total, selector de huéspedes, y generación de enlace `https://wa.me/...` con el mensaje formateado en el idioma activo.
- **Asistente tipo conserje (`AiConcierge`)**: interfaz de chat completa con preguntas sugeridas, estado de escritura simulado y motor local `findFaq()` que puntúa coincidencias de `keywords` sin acentos.

### Visuales sin backend o inexistentes (pendientes de lógica)
- **Sincronización con Airbnb (`.ics`)**: El badge `"Disponibilidad sincronizada con Airbnb"` en `BookingCard` y `MobileBookingBar` es puramente visual; lee offsets ficticios en `property.ts`.
- **Creación y persistencia de reservas**: No hay formulario de datos del huésped, registro de reserva en base de datos, bloqueo real de fechas ni envío de webhooks a n8n.
- **Asistente IA con OpenAI API**: `AiConcierge` no llama a ninguna API ni Route Handler; responde solo si encuentra palabras clave en las 8 FAQs locales y si no devuelve un texto `fallback`.
- **Gestión PMS (Backoffice)**: No existe ninguna pantalla ni lógica para:
  - CRUD de alojamientos (multi-propiedad / multi-tenant), fotos (Supabase Storage), tarifas por temporada o reglas.
  - Gestión de reservas (estados: pendiente, confirmada, cancelada, check-in/out).
  - CRM de huéspedes (nombre, email, teléfono, documento, historial).
  - Gestión de limpieza y mantenimiento (tareas por checkout, asignación a personal, estados, alertas n8n).
  - Autenticación y roles (Supabase Auth + RLS).

---

## 8. Problemas técnicos, duplicidades e inconsistencias encontradas

1. **Botón de video duplicado en `HeroGallery.tsx`**: Existen dos botones que abren `VideoModal` en la misma sección — uno en la fila derecha del encabezado (`bg-primary`) y el botón overlay original sobre la esquina superior/inferior izquierda de la galería (`overlayButton`).
2. **Todo el árbol de la landing marcado como Client Component**: `src/app/page.tsx` delega directamente en `<HomePage />` (`"use client"`), haciendo que incluso secciones puramente estáticas (`PropertySummary`, `Amenities`, `HouseRules`, `Location`, `Reviews`, `Footer`) se hidraten como Client Components en lugar de aprovechar React Server Components.
3. **Uso de `<img>` nativo y `images: { unoptimized: true }`**: En `HeroGallery.tsx` y `Lightbox.tsx` se usan etiquetas `<img>` estándar con `photoUrl()` de Unsplash; `next/image` no está habilitado ni configurado con `remotePatterns`.
4. **Metadata estática en inglés/español fijo**: `src/app/layout.tsx` (`lang="es"`) y `src/app/page.tsx` tienen metadata estática para una sola propiedad; al pasar a multi-propiedad e i18n completo requerirá `generateMetadata()`.
5. **Sobrecarga de dependencias y primitivas UI sin uso**: 45 de 46 archivos en `src/components/ui/` y múltiples librerías de `package.json` (`recharts`, `zod`, `react-hook-form`, `react-day-picker`, etc.) no están en uso, además de requerir `--legacy-peer-deps` en `.npmrc` por conflictos de peer dependencies con React 19 / Vitest.
6. **Validación de `findFaq()` sensible a caracteres especiales**: En `src/lib/concierge.ts`, cuando `keyword.length <= 3`, se construye `new RegExp(...)` sin escapar caracteres especiales de regex (ej. `"a/c"`).
7. **Keys de React basadas en texto en español o índice**: En `PropertySummary.tsx` (`key={paragraph.es}`), `Location.tsx` (`key={spot.place.es}`) y `BookingCalendar.tsx` (`key={i}` en weekdays). No rompe hoy, pero conviene usar IDs estables al migrar a base de datos.
8. **Restos de integración Lovable**: `src/lib/lovable-error-reporting.ts` sigue importado en `src/app/error.tsx` (inofensivo si `window.__lovableEvents` no existe, pero acoplado al entorno Lovable).

---

## 9. Mapa de conexión futura con Supabase, n8n y OpenAI

| Módulo / Componente actual | Conexión futura requerida |
| :--- | :--- |
| `src/data/property.ts` | Reemplazar por consultas SSR/React Query a tablas `properties`, `property_photos`, `amenities`, `property_rules`, `reviews`, `property_faqs` en **Supabase Postgres** + archivos en **Supabase Storage**. |
| `BookingCalendar.tsx` + `use-booking.ts` | Leer disponibilidad real desde tabla `bookings` + `blocked_dates` (sincronizadas vía **n8n** desde feeds `.ics` de Airbnb/Booking) en tiempo real o revalidate. |
| `BookingCard.tsx` + `MobileBookingBar.tsx` | Añadir flujo de solicitud/reserva que inserte en `bookings` (estado `pending`) y `guests`, dispare webhook hacia **n8n** (notificación WhatsApp/email al anfitrión y huésped) además del enlace directo a WhatsApp. |
| `AiConcierge.tsx` + `src/lib/concierge.ts` | Conectar a Route Handler `POST /api/concierge` usando **OpenAI API** con contexto dinámico de la propiedad (amenities, reglas, check-in, barrio) obtenido desde Supabase y fallback controlado. |
| *(Nuevo)* Panel PMS (`/dashboard/...`) | Protegido con **Supabase Auth** + **RLS** por organización/anfitrión, usando `QueryClientProvider` ya montado en `providers.tsx` y aprovechando las primitivas UI ya instaladas (`table`, `form`, `sidebar`, `dialog`, `calendar`, `chart`, `sonner`) según se necesiten. |
| *(Nuevo)* Módulo de Limpieza | Tabla `cleaning_tasks` vinculada a fechas de check-out en `bookings`, con automatización en **n8n** para avisar al equipo de limpieza. |

---

## 10. Recomendaciones para la siguiente fase (Diseño de Arquitectura y BD)

1. **Mantener la landing pública rápida con Server Components**: Mover la carga de datos de la propiedad a `src/app/p/[slug]/page.tsx` (y `/` para la propiedad destacada o landing SaaS) como Server Component, pasando los datos serializables solo a los islas interactivas (`HeroGallery`, `BookingCard`, `MobileBookingBar`, `AiConcierge`).
2. **Diseñar el esquema multi-tenant en Supabase desde el inicio**: Incluir `organization_id` / `owner_id` en `properties`, `bookings`, `guests`, `cleaning_tasks` y `calendar_connections` con políticas RLS estrictas (lectura pública controlada solo para propiedades publicadas y disponibilidad agregada sin datos personales de huéspedes).
3. **Separar disponibilidad pública de datos privados**: Exponer para la landing únicamente rangos ocupados (`check_in`, `check_out`) sin exponer nombres, teléfonos ni montos de otros huéspedes.
4. **Conservar los componentes UI de shadcn/ui por ahora**: Aunque hoy 45 de 46 no se usan en la landing, `sidebar`, `table`, `form`, `dialog`, `select`, `tabs`, `badge` y `sonner` serán útiles al construir el panel administrativo del PMS; limpiar solo lo que definitivamente no se utilice al cerrar el MVP.
5. **Unificar decisiones de UI menores antes de escalar**: Definir si en `HeroGallery.tsx` queda únicamente el nuevo botón verde de video en el encabezado o también el botón overlay sobre la imagen.

# Landing de reservas directas: Loft Botánico – Palermo Soho

## Objetivo

Una landing demo, pensada primero para celular, que muestre a anfitriones de Airbnb cómo se vería su propia web de reservas directas. Todo el contenido es ficticio y vive en un solo archivo de datos, listo para reemplazarse más adelante por una base de datos.

## Estética

- Sensación de hotel boutique / revista de arquitectura: mucho aire, fotos grandes, bordes finos.
- Fondo cálido `#FAF9F6`, texto carbón `#1A1A1A`, acento verde esmeralda profundo (sin púrpuras ni índigos).
- Títulos en una serif editorial y textos en una sans limpia.

## Qué va a tener la página

1. **Barra superior fija**: "Loft Botánico", enlaces a Galería, Comodidades, Ubicación y Reseñas, y selector `ES | EN` que cambia todos los textos al instante.
2. **Galería principal**: grilla bento (1 foto grande + 4 miniaturas), visor a pantalla completa con flechas y teclado, y botón "Ver recorrido en video" que abre un modal con un video de prueba silenciado.
3. **Información del alojamiento**:
   - Resumen con íconos: 3 huéspedes · 1 dormitorio · 1 Queen + 1 sofá cama · 1 baño.
   - Descripción del espacio y de Palermo Soho.
   - Comodidades en grilla (Wi-Fi 300 Mbps, aire frío/calor, cocina equipada, cerradura inteligente, balcón, Smart TV, cafetera, ascensor).
   - Reglas y horarios (check-in 15:00, check-out 11:00, no fumar, no fiestas, mascotas a consultar).
   - Ubicación aproximada: mapa de la zona de Plaza Serrano, aviso de que la dirección exacta se envía al confirmar, y distancias a pie (Subte D, supermercado, bares y cafés).
   - 3 reseñas ficticias (EE. UU., Brasil, Córdoba) con calificación 4.9/5.
4. **Tarjeta de reserva** (fija al costado en escritorio; barra fija inferior en celular que abre la tarjeta completa):
   - USD 65 por noche + USD 25 de limpieza.
   - Calendario de check-in / check-out con fechas bloqueadas en gris y el badge "Disponibilidad sincronizada con Airbnb".
   - Selector de huéspedes (1 a 3) y total calculado en vivo.
   - Botón "Solicitar reserva por WhatsApp" con el mensaje prearmado en el idioma activo (depto, fechas, huéspedes, total) y la aclaración de pago directo sin comisiones.
5. **Conserje virtual**: botón flotante abajo a la derecha con tooltip, panel de chat con preguntas sugeridas, indicador de "escribiendo…" y respuestas instantáneas en ES o EN tomadas de la base de conocimiento del archivo de datos. También responde preguntas escritas a mano por coincidencia de palabras clave.
6. **Pie de página**: derechos, contacto directo e Instagram ficticio.

## Reglas de la reserva

- Total = noches × precio por noche + limpieza.
- No se puede elegir un día pasado ni un día bloqueado.
- No se puede elegir un rango que cruce días bloqueados.
- El botón de WhatsApp queda deshabilitado hasta tener check-in y check-out.

## Detalles técnicos

- **Stack**: TanStack Start + TypeScript + Tailwind + lucide-react. Sin librerías extra de calendario, carrusel ni traducciones: se arman a medida para mantenerlo liviano.
- **Datos**: `src/data/property.ts` exporta un objeto tipado `Property` con `slug`, textos `{ es, en }`, fotos, video, precios, comodidades, reglas, fechas bloqueadas, reseñas, puntos cercanos, WhatsApp, Instagram y FAQs del conserje. Los textos de interfaz (botones, etiquetas, meses, días) van en `src/data/ui.ts`.
- **Idioma**: contexto `LanguageProvider` + hook `useLanguage()`; la elección se recuerda en el navegador.
- **Componentes** en `src/components/`: `Navbar.tsx`, `HeroGallery.tsx`, `Lightbox.tsx`, `VideoModal.tsx`, `PropertySummary.tsx`, `Amenities.tsx`, `HouseRules.tsx`, `Location.tsx`, `Reviews.tsx`, `BookingCard.tsx`, `BookingCalendar.tsx`, `MobileBookingBar.tsx`, `AiConcierge.tsx`, `Footer.tsx`.
- **Lógica pura** en `src/lib/booking.ts` (noches, total, validación de rango, armado del link de WhatsApp) y `src/lib/concierge.ts` (búsqueda de respuesta), con pruebas para las reglas de la reserva.
- **Ruta**: una sola página en `src/routes/index.tsx`, con título, descripción e imagen para compartir.
- **Fotos**: URLs de Unsplash de departamentos luminosos; verifico que cada una cargue y reemplazo las que fallen. Mapa con iframe de Google Maps centrado en Plaza Serrano.
- **Verificación**: prueba en vista celular y escritorio del cambio de idioma, calendario, total, link de WhatsApp, visor de fotos, video y chat.

## Contenido inventado

Nombre, precios, reseñas, número de WhatsApp (`5491100000000`), Instagram y fechas bloqueadas son de demostración, tal como pide el brief.

## Ideas opcionales (no incluidas)

- Sincronización real del calendario con el `.ics` de Airbnb.
- Conserje con IA real en lugar de respuestas predefinidas.
- Varias propiedades por `slug` desde una base de datos.

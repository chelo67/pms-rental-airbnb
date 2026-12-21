/**
 * Single source of truth for everything the landing shows about one property.
 * To go multi-tenant, replace this object with a database row looked up by `slug`.
 */

export type Lang = "es" | "en";
export type Localized = { es: string; en: string };

export type AmenityIcon =
  "wifi" | "air" | "kitchen" | "lock" | "balcony" | "tv" | "coffee" | "elevator";
export type RuleIcon = "checkin" | "checkout" | "smoking" | "parties" | "pets";
export type SummaryIcon = "guests" | "bedroom" | "beds" | "bath";
export type NearbyIcon = "subway" | "market" | "cafe" | "bar" | "park";

export type Photo = { src: string; alt: Localized };
export type Review = {
  name: string;
  origin: Localized;
  date: Localized;
  rating: number;
  source: "Airbnb" | "Google";
  text: Localized;
};
export type Faq = {
  id: string;
  /** Shown as a quick-question button in the concierge. */
  suggested: boolean;
  question: Localized;
  answer: Localized;
  /** Lowercase, accent-free words in both languages that trigger this answer. */
  keywords: string[];
};
/** Booked days as offsets from today, standing in for the Airbnb .ics feed. */
export type BlockedRange = { fromOffset: number; toOffset: number };

export type Property = {
  slug: string;
  shortName: string;
  name: Localized;
  tagline: Localized;
  locationLabel: Localized;
  rating: { score: number; count: number };
  maxGuests: number;
  summary: { icon: SummaryIcon; label: Localized }[];
  description: { space: Localized[]; neighborhood: Localized[] };
  photos: Photo[];
  video: { src: string; poster: string };
  pricing: { currency: string; nightly: number; cleaningFee: number };
  availability: { blockedRanges: BlockedRange[] };
  amenities: { icon: AmenityIcon; title: Localized; detail: Localized }[];
  rules: { icon: RuleIcon; title: Localized; detail: Localized }[];
  location: {
    mapEmbedUrl: string;
    areaLabel: Localized;
    nearby: { icon: NearbyIcon; place: Localized; walkMinutes: number }[];
  };
  reviews: Review[];
  contact: { whatsappNumber: string; instagramHandle: string; instagramUrl: string };
  concierge: { greeting: Localized; fallback: Localized; faqs: Faq[] };
};

const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}`;

/** Builds a sized Unsplash URL so each slot downloads only what it needs. */
export function photoUrl(src: string, width: number): string {
  return `${src}?auto=format&fit=crop&w=${width}&q=75`;
}

export const property: Property = {
  slug: "loft-botanico-palermo-soho",
  shortName: "Loft Botánico",
  name: { es: "Loft Botánico – Palermo Soho", en: "Loft Botánico – Palermo Soho" },
  tagline: {
    es: "Dos ambientes luminosos con balcón, a pasos de Plaza Serrano.",
    en: "A bright one-bedroom with a balcony, steps from Plaza Serrano.",
  },
  locationLabel: {
    es: "Palermo Soho · Buenos Aires, Argentina",
    en: "Palermo Soho · Buenos Aires, Argentina",
  },
  rating: { score: 4.9, count: 128 },
  maxGuests: 3,
  summary: [
    { icon: "guests", label: { es: "Hasta 3 huéspedes", en: "Up to 3 guests" } },
    { icon: "bedroom", label: { es: "1 dormitorio", en: "1 bedroom" } },
    { icon: "beds", label: { es: "1 cama Queen + 1 sofá cama", en: "1 Queen bed + 1 sofa bed" } },
    { icon: "bath", label: { es: "1 baño", en: "1 bathroom" } },
  ],
  description: {
    space: [
      {
        es: "Un loft de dos ambientes pensado para sentirse en casa desde el primer café. Ventanales de piso a techo, plantas en cada rincón y un balcón que mira a las copas de los árboles de Palermo.",
        en: "A one-bedroom loft designed to feel like home from the first coffee. Floor-to-ceiling windows, plants in every corner and a balcony overlooking Palermo's treetops.",
      },
      {
        es: "El dormitorio tiene cama Queen con sábanas de algodón y cortinas blackout. En el living, un sofá cama cómodo para un tercer huésped, escritorio con Wi-Fi de 300 Mbps y una cocina completa con cafetera de especialidad.",
        en: "The bedroom has a Queen bed with cotton sheets and blackout curtains. The living room offers a comfortable sofa bed for a third guest, a desk with 300 Mbps Wi-Fi and a full kitchen with a specialty coffee maker.",
      },
    ],
    neighborhood: [
      {
        es: "Palermo Soho es el barrio más caminable de Buenos Aires: cafés de especialidad, librerías, diseño independiente y parrillas a la vuelta de la esquina. Plaza Serrano queda a tres cuadras y el Subte D te deja en el centro en quince minutos.",
        en: "Palermo Soho is the most walkable neighborhood in Buenos Aires: specialty coffee, bookshops, independent design and steakhouses around the corner. Plaza Serrano is three blocks away and the D subway line gets you downtown in fifteen minutes.",
      },
    ],
  },
  photos: [
    {
      src: unsplash("1502672260266-1c1ef2d93688"),
      alt: {
        es: "Living luminoso con plantas y sofá",
        en: "Bright living room with plants and sofa",
      },
    },
    {
      src: unsplash("1493809842364-78817add7ffb"),
      alt: {
        es: "Living con sofá cama y ventanales",
        en: "Living room with sofa bed and large windows",
      },
    },
    {
      src: unsplash("1484154218962-a197022b5858"),
      alt: { es: "Cocina equipada con barra", en: "Equipped kitchen with breakfast bar" },
    },
    {
      src: unsplash("1505693416388-ac5ce068fe85"),
      alt: { es: "Dormitorio con cama Queen", en: "Bedroom with Queen bed" },
    },
    {
      src: unsplash("1545324418-cc1a3fa10c00"),
      alt: { es: "Fachada del edificio con balcones", en: "Building facade with balconies" },
    },
    {
      src: unsplash("1552321554-5fefe8c9ef14"),
      alt: { es: "Baño luminoso con plantas", en: "Bright bathroom with plants" },
    },
    {
      src: unsplash("1495474472287-4d71bcdd2085"),
      alt: { es: "Café de especialidad", en: "Specialty coffee" },
    },
    {
      src: unsplash("1513694203232-719a280e022f"),
      alt: { es: "Rincón de lectura", en: "Reading corner" },
    },
    {
      src: unsplash("1554118811-1e0d58224f24"),
      alt: { es: "Café del barrio a la vuelta", en: "Neighborhood café around the corner" },
    },
  ],
  video: {
    src: "https://videos.pexels.com/video-files/7578544/7578544-hd_1920_1080_30fps.mp4",
    poster: unsplash("1502672260266-1c1ef2d93688"),
  },
  pricing: { currency: "USD", nightly: 65, cleaningFee: 25 },
  availability: {
    blockedRanges: [
      { fromOffset: 2, toOffset: 4 },
      { fromOffset: 9, toOffset: 12 },
      { fromOffset: 18, toOffset: 19 },
      { fromOffset: 26, toOffset: 31 },
      { fromOffset: 40, toOffset: 43 },
      { fromOffset: 55, toOffset: 58 },
    ],
  },
  amenities: [
    {
      icon: "wifi",
      title: { es: "Wi-Fi 300 Mbps", en: "300 Mbps Wi-Fi" },
      detail: { es: "Ideal para home office", en: "Great for remote work" },
    },
    {
      icon: "air",
      title: { es: "Aire acondicionado", en: "Air conditioning" },
      detail: { es: "Frío / calor en ambos ambientes", en: "Heating and cooling in both rooms" },
    },
    {
      icon: "kitchen",
      title: { es: "Cocina equipada", en: "Equipped kitchen" },
      detail: { es: "Horno, anafe, heladera y vajilla", en: "Oven, stove, fridge and tableware" },
    },
    {
      icon: "lock",
      title: { es: "Cerradura inteligente", en: "Smart lock" },
      detail: { es: "Check-in autónomo con código", en: "Self check-in with a code" },
    },
    {
      icon: "balcony",
      title: { es: "Balcón con vista", en: "Balcony with a view" },
      detail: {
        es: "Mesa y sillas al sol de la mañana",
        en: "Table and chairs in the morning sun",
      },
    },
    {
      icon: "tv",
      title: { es: "Smart TV", en: "Smart TV" },
      detail: { es: '50" con Netflix y YouTube', en: '50" with Netflix and YouTube' },
    },
    {
      icon: "coffee",
      title: { es: "Cafetera", en: "Coffee maker" },
      detail: { es: "Espresso y café de cortesía", en: "Espresso and complimentary coffee" },
    },
    {
      icon: "elevator",
      title: { es: "Ascensor", en: "Elevator" },
      detail: { es: "Edificio con acceso sin escaleras", en: "Step-free building access" },
    },
  ],
  rules: [
    {
      icon: "checkin",
      title: { es: "Check-in", en: "Check-in" },
      detail: { es: "Desde las 15:00", en: "From 3:00 PM" },
    },
    {
      icon: "checkout",
      title: { es: "Check-out", en: "Check-out" },
      detail: { es: "Hasta las 11:00", en: "Until 11:00 AM" },
    },
    {
      icon: "smoking",
      title: { es: "No fumar", en: "No smoking" },
      detail: { es: "Ni adentro ni en el balcón", en: "Neither inside nor on the balcony" },
    },
    {
      icon: "parties",
      title: { es: "No fiestas", en: "No parties" },
      detail: { es: "Silencio de 22:00 a 8:00", en: "Quiet hours 10 PM to 8 AM" },
    },
    {
      icon: "pets",
      title: { es: "Mascotas", en: "Pets" },
      detail: { es: "A consultar antes de reservar", en: "Ask before booking" },
    },
  ],
  location: {
    mapEmbedUrl:
      "https://www.google.com/maps?q=Plaza+Serrano,+Palermo+Soho,+Buenos+Aires&z=15&output=embed",
    areaLabel: {
      es: "Zona Plaza Serrano, Palermo Soho",
      en: "Plaza Serrano area, Palermo Soho",
    },
    nearby: [
      { icon: "park", place: { es: "Plaza Serrano", en: "Plaza Serrano" }, walkMinutes: 3 },
      {
        icon: "cafe",
        place: { es: "Cafés de especialidad", en: "Specialty coffee shops" },
        walkMinutes: 2,
      },
      { icon: "market", place: { es: "Supermercado", en: "Supermarket" }, walkMinutes: 4 },
      {
        icon: "bar",
        place: { es: "Bares y restaurantes", en: "Bars and restaurants" },
        walkMinutes: 3,
      },
      {
        icon: "subway",
        place: { es: "Subte D · Plaza Italia", en: "Subway line D · Plaza Italia" },
        walkMinutes: 9,
      },
    ],
  },
  reviews: [
    {
      name: "Emily R.",
      origin: { es: "Austin, EE. UU.", en: "Austin, USA" },
      date: { es: "Marzo 2026", en: "March 2026" },
      rating: 5,
      source: "Airbnb",
      text: {
        es: "El departamento es todavía más lindo que en las fotos. Trabajé toda la semana con un Wi-Fi impecable y el balcón a la mañana fue mi lugar favorito.",
        en: "The apartment is even prettier than the photos. I worked all week on flawless Wi-Fi and the balcony in the morning was my favorite spot.",
      },
    },
    {
      name: "Rafael M.",
      origin: { es: "São Paulo, Brasil", en: "São Paulo, Brazil" },
      date: { es: "Enero 2026", en: "January 2026" },
      rating: 5,
      source: "Google",
      text: {
        es: "Ubicación perfecta: todo Palermo a pie. El check-in con código fue muy simple y nos respondieron cada consulta en minutos.",
        en: "Perfect location: all of Palermo on foot. Check-in with the code was very simple and every question was answered within minutes.",
      },
    },
    {
      name: "Lucía y Martín",
      origin: { es: "Córdoba, Argentina", en: "Córdoba, Argentina" },
      date: { es: "Noviembre 2025", en: "November 2025" },
      rating: 5,
      source: "Airbnb",
      text: {
        es: "Impecable, luminoso y muy silencioso para estar a tres cuadras de Plaza Serrano. Reservamos directo y fue más barato que por la app.",
        en: "Spotless, bright and very quiet for being three blocks from Plaza Serrano. We booked direct and it was cheaper than through the app.",
      },
    },
  ],
  contact: {
    whatsappNumber: "5491100000000",
    instagramHandle: "@loftbotanico.ba",
    instagramUrl: "https://www.instagram.com/loftbotanico.ba",
  },
  concierge: {
    greeting: {
      es: "¡Hola! Soy el conserje virtual del Loft Botánico. Preguntame lo que necesites sobre el depto o el barrio.",
      en: "Hi! I'm Loft Botánico's virtual concierge. Ask me anything about the apartment or the neighborhood.",
    },
    fallback: {
      es: "Todavía no tengo ese dato, pero el anfitrión te lo responde enseguida por WhatsApp. Mientras tanto puedo contarte sobre el Wi-Fi, el check-in, la climatización o qué hay cerca.",
      en: "I don't have that detail yet, but the host will answer right away on WhatsApp. Meanwhile I can tell you about the Wi-Fi, check-in, heating and cooling, or what's nearby.",
    },
    faqs: [
      {
        id: "wifi",
        suggested: true,
        question: { es: "¿Cómo funciona el Wi-Fi?", en: "How does the Wi-Fi work?" },
        answer: {
          es: "El depto tiene fibra óptica de 300 Mbps, estable para videollamadas y streaming. La red y la clave están en la tarjeta de bienvenida sobre el escritorio y también te las enviamos por WhatsApp el día del check-in.",
          en: "The apartment has 300 Mbps fiber, stable for video calls and streaming. The network name and password are on the welcome card on the desk, and we also send them by WhatsApp on check-in day.",
        },
        keywords: [
          "wifi",
          "wi-fi",
          "internet",
          "clave",
          "contrasena",
          "password",
          "mbps",
          "home office",
          "trabajar",
          "remote",
        ],
      },
      {
        id: "checkin",
        suggested: true,
        question: { es: "¿Cómo es el check-in?", en: "How does check-in work?" },
        answer: {
          es: "El check-in es autónomo desde las 15:00. La puerta tiene cerradura inteligente: el día de tu llegada te enviamos la dirección exacta y un código personal. Si llegás antes, podés consultar por guardado de equipaje.",
          en: "Check-in is self-service from 3:00 PM. The door has a smart lock: on arrival day we send you the exact address and a personal code. If you arrive earlier, ask us about luggage storage.",
        },
        keywords: [
          "check-in",
          "checkin",
          "check in",
          "llegada",
          "llegar",
          "ingreso",
          "entrar",
          "arrival",
          "arrive",
          "codigo",
          "code",
          "llave",
          "key",
          "cerradura",
          "lock",
        ],
      },
      {
        id: "cafes",
        suggested: true,
        question: {
          es: "¿Qué cafés recomendás cerca?",
          en: "Which cafés do you recommend nearby?",
        },
        answer: {
          es: "A menos de cinco minutos caminando tenés varios cafés de especialidad sobre Thames y Gorriti, ideales para un flat white o un brunch. Para medialunas clásicas, la panadería de la esquina abre a las 7:00.",
          en: "Within a five-minute walk there are several specialty coffee shops along Thames and Gorriti, great for a flat white or brunch. For classic medialunas, the corner bakery opens at 7:00 AM.",
        },
        keywords: [
          "cafe",
          "cafes",
          "coffee",
          "desayuno",
          "breakfast",
          "brunch",
          "panaderia",
          "bakery",
          "recomend",
          "restaurant",
          "comer",
          "eat",
          "bar",
        ],
      },
      {
        id: "climate",
        suggested: true,
        question: {
          es: "¿El depto tiene aire y calefacción?",
          en: "Does the apartment have A/C and heating?",
        },
        answer: {
          es: "Sí. Hay aire acondicionado frío/calor tanto en el dormitorio como en el living, con control remoto en cada ambiente. En invierno calienta rápido y en verano el depto se mantiene fresco.",
          en: "Yes. There is air conditioning with heating and cooling in both the bedroom and the living room, each with its own remote. It warms up fast in winter and stays cool in summer.",
        },
        keywords: [
          "aire",
          "calefaccion",
          "calor",
          "frio",
          "clima",
          "heating",
          "heat",
          "a/c",
          "ac",
          "air",
          "cooling",
          "cold",
          "hot",
          "verano",
          "invierno",
        ],
      },
      {
        id: "checkout",
        suggested: false,
        question: { es: "¿A qué hora es el check-out?", en: "What time is check-out?" },
        answer: {
          es: "El check-out es hasta las 11:00. Solo tenés que cerrar la puerta: la cerradura se bloquea sola. Si necesitás salir más tarde, consultanos disponibilidad.",
          en: "Check-out is until 11:00 AM. Just close the door: the lock engages by itself. If you need a later departure, ask us about availability.",
        },
        keywords: [
          "check-out",
          "checkout",
          "check out",
          "salida",
          "salir",
          "late",
          "departure",
          "leave",
        ],
      },
      {
        id: "pets",
        suggested: false,
        question: { es: "¿Aceptan mascotas?", en: "Are pets allowed?" },
        answer: {
          es: "Las mascotas son a consultar. Contanos por WhatsApp qué mascota viaja con vos y lo vemos antes de confirmar.",
          en: "Pets are on request. Tell us on WhatsApp which pet is travelling with you and we will sort it out before confirming.",
        },
        keywords: ["mascota", "mascotas", "perro", "gato", "pet", "pets", "dog", "cat"],
      },
      {
        id: "transport",
        suggested: false,
        question: {
          es: "¿Cómo llego en transporte público?",
          en: "How do I get there by public transport?",
        },
        answer: {
          es: "La estación Plaza Italia del Subte D está a unos 9 minutos a pie. Desde Aeroparque son 15 minutos en taxi y desde Ezeiza, unos 50.",
          en: "Plaza Italia station on subway line D is about a 9-minute walk. It is 15 minutes by taxi from Aeroparque airport and about 50 from Ezeiza.",
        },
        keywords: [
          "subte",
          "subway",
          "metro",
          "transporte",
          "transport",
          "aeropuerto",
          "airport",
          "taxi",
          "ezeiza",
          "aeroparque",
          "colectivo",
          "bus",
          "ubicacion",
          "location",
          "direccion",
          "address",
        ],
      },
      {
        id: "payment",
        suggested: false,
        question: { es: "¿Cómo se paga?", en: "How do I pay?" },
        answer: {
          es: "Reservando directo no pagás comisión de servicio. Coordinás el pago con el anfitrión por transferencia, Mercado Pago, PayPal o efectivo en USD.",
          en: "Booking direct means no service fee. You arrange payment with the host by bank transfer, Mercado Pago, PayPal or USD cash.",
        },
        keywords: [
          "pago",
          "pagar",
          "precio",
          "tarifa",
          "transferencia",
          "mercado pago",
          "paypal",
          "efectivo",
          "pay",
          "payment",
          "price",
          "cost",
          "cash",
          "fee",
        ],
      },
    ],
  },
};

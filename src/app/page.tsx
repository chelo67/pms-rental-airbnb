import type { Metadata } from "next";

import { HomePage } from "@/components/HomePage";
import { photoUrl, property } from "@/data/property";

const title = "Loft Botánico – Palermo Soho | Reservá directo";
const description =
  "Dos ambientes luminosos con balcón a pasos de Plaza Serrano. Consultá disponibilidad y reservá directo por WhatsApp, sin comisiones.";
const shareImage = photoUrl(property.photos[0]?.src ?? property.video.poster, 1200);

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
    type: "website",
    images: [shareImage],
  },
  twitter: {
    card: "summary_large_image",
    images: [shareImage],
  },
};

export default function Page() {
  return <HomePage />;
}

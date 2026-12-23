import type { Metadata } from "next";
import { DM_Sans, Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";

import "../styles.css";
import { Providers } from "./providers";

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-dm-sans",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-fraunces",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-pms",
});

export const metadata: Metadata = {
  title: "Loft Botánico – Palermo Soho",
  description:
    "Departamento de alquiler temporario en Palermo Soho, Buenos Aires. Reservá directo, sin comisiones.",
  authors: [{ name: "Loft Botánico" }],
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
  },
  openGraph: {
    title: "Loft Botánico – Palermo Soho",
    description:
      "Departamento de alquiler temporario en Palermo Soho, Buenos Aires. Reservá directo, sin comisiones.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="es"
      className={`${dmSans.variable} ${fraunces.variable} ${plusJakartaSans.variable}`}
    >
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

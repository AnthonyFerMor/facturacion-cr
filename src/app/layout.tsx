import type { Metadata } from "next";
import { IBM_Plex_Mono, Public_Sans, Source_Serif_4 } from "next/font/google";

import "./globals.css";

const sans = Public_Sans({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--fuente-sans",
});

// La de los títulos, el membrete y las cifras grandes: la letra del papel.
const serif = Source_Serif_4({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--fuente-serif",
});

// La monoespaciada solo aparece en los números partidos en sus partes: no se precarga.
const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--fuente-mono",
  preload: false,
});

export const metadata: Metadata = {
  title: "Facturación CR",
  description:
    "Facturación electrónica de Costa Rica para trabajadores independientes que les cobran a clientes del exterior.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${sans.variable} ${serif.variable} ${mono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}

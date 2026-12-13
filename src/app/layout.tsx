import type { Metadata } from "next";
import { Archivo, IBM_Plex_Mono } from "next/font/google";

import "./globals.css";

// Una sola familia para todo. Trae el eje de ancho: los títulos van más anchos que el
// texto, como las letras de un billete.
const sans = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--fuente-sans",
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
    <html lang="es" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}

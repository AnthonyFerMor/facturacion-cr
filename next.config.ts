import type { NextConfig } from "next";

// Ningún sitio puede mostrar la app dentro de un iframe: así no se puede tapar una
// pantalla con sesión para que alguien apriete un botón sin verlo. X-Frame-Options
// cubre a los navegadores que no conocen frame-ancestors. nosniff hace que el
// navegador use el tipo que manda el servidor en vez de adivinarlo por el contenido.
const ENCABEZADOS_DE_SEGURIDAD = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [{ source: "/:path*", headers: ENCABEZADOS_DE_SEGURIDAD }];
  },
};

export default nextConfig;

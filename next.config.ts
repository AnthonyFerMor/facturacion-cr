import type { NextConfig } from "next";

// Ningún sitio puede mostrar la app dentro de un iframe: así no se puede tapar una
// pantalla con sesión para que alguien apriete un botón sin verlo. X-Frame-Options
// cubre a los navegadores que no conocen frame-ancestors. nosniff hace que el
// navegador use el tipo que manda el servidor en vez de adivinarlo por el contenido.
// Un <base> inyectado no puede cambiar adónde apuntan las direcciones relativas, un
// formulario inyectado no puede mandar datos a otro sitio y no se cargan <object> ni
// <embed>. script-src y style-src quedan fuera: sus nonces chocan con cacheComponents.
const ENCABEZADOS_DE_SEGURIDAD = [
  {
    key: "Content-Security-Policy",
    value:
      "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // El SDK valida contra el XSD con un archivo .wasm que abre al lado de su código. Empaquetado
  // no lo encuentra, y todo XML parece inválido.
  serverExternalPackages: ["@dojocoding/hacienda-sdk"],
  async headers() {
    return [{ source: "/:path*", headers: ENCABEZADOS_DE_SEGURIDAD }];
  },
};

export default nextConfig;

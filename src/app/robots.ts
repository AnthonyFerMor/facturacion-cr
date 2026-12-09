import type { MetadataRoute } from "next";

// Ninguna pantalla de la app tiene que salir en un buscador: todas son de una
// cuenta, y la de entrada no le sirve a nadie que llegue desde una búsqueda.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}

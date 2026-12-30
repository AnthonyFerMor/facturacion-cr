/** Las secciones de la app, en el orden de la barra. */
export const SECCIONES = [
  { ruta: "/", nombre: "Inicio", icono: "inicio" },
  { ruta: "/facturas", nombre: "Facturas", icono: "facturas" },
  { ruta: "/clientes", nombre: "Clientes", icono: "clientes" },
  { ruta: "/servicios", nombre: "Servicios", icono: "servicios" },
  { ruta: "/emisor", nombre: "Emisor", icono: "emisor" },
] as const;

export type RutaDeSeccion = (typeof SECCIONES)[number]["ruta"];

// Pantallas que no cuelgan de la ruta de su sección: las credenciales de Hacienda
// son del emisor.
const OTRAS_RUTAS: Readonly<Record<string, RutaDeSeccion>> = {
  "/credenciales": "/emisor",
};

function esDe(ruta: string, base: string): boolean {
  return ruta === base || ruta.startsWith(`${base}/`);
}

/**
 * La sección a la que pertenece una ruta: el alta y la edición de un cliente son
 * de Clientes. Una ruta que no es de ninguna sección no marca ninguna.
 */
export function seccionDe(ruta: string): RutaDeSeccion | undefined {
  const otra = Object.entries(OTRAS_RUTAS).find(([base]) => esDe(ruta, base));
  if (otra) {
    return otra[1];
  }
  return SECCIONES.find(({ ruta: seccion }) =>
    seccion === "/" ? ruta === "/" : esDe(ruta, seccion),
  )?.ruta;
}

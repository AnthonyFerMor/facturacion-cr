/** Las secciones de la app, en el orden de las pestañas. */
export const SECCIONES = [
  { ruta: "/", nombre: "Inicio" },
  { ruta: "/clientes", nombre: "Clientes" },
  { ruta: "/servicios", nombre: "Servicios" },
  { ruta: "/emisor", nombre: "Emisor" },
] as const;

export type RutaDeSeccion = (typeof SECCIONES)[number]["ruta"];

/**
 * La sección a la que pertenece una ruta: el alta y la edición de un cliente son
 * de Clientes. Una ruta que no es de ninguna sección no marca ninguna pestaña.
 */
export function seccionDe(ruta: string): RutaDeSeccion | undefined {
  return SECCIONES.find(({ ruta: seccion }) =>
    seccion === "/"
      ? ruta === "/"
      : ruta === seccion || ruta.startsWith(`${seccion}/`),
  )?.ruta;
}

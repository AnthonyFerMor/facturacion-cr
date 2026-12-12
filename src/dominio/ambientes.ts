// Los ambientes en que trabaja un emisor. En el simulado nada sale de la app; el de
// pruebas es el que da Hacienda para probar. Cada uno lleva sus propias credenciales.
// El de producción no está: la versión 1 no emite comprobantes reales.
export const AMBIENTES = [
  { codigo: "simulado", nombre: "Modo simulado" },
  { codigo: "pruebas", nombre: "Ambiente de pruebas de Hacienda" },
] as const;

export type Ambiente = (typeof AMBIENTES)[number]["codigo"];

/** Los datos de un ambiente, o `undefined` si el código no existe. */
export function ambienteDelEmisor(codigo: string) {
  return AMBIENTES.find((ambiente) => ambiente.codigo === codigo);
}

/** La columna `ambiente` es texto: la base la limita con un check, el tipo no. */
export function esAmbiente(codigo: string): codigo is Ambiente {
  return ambienteDelEmisor(codigo) !== undefined;
}

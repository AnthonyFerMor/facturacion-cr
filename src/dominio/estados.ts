// Los estados de un comprobante y a cuáles puede pasar desde cada uno. La base vuelve a
// comprobar la misma lista en el trigger `validar_transicion`: un cambio acá necesita
// su migración.

export const ESTADOS = [
  "borrador",
  "en_cola",
  "enviado",
  "aceptado",
  "rechazado",
  "error",
] as const;

export type EstadoDelComprobante = (typeof ESTADOS)[number];

const SIGUIENTES: Record<
  EstadoDelComprobante,
  readonly EstadoDelComprobante[]
> = {
  borrador: ["en_cola"],
  en_cola: ["enviado", "error"],
  enviado: ["aceptado", "rechazado", "error"],
  // Lo que respondió Hacienda es definitivo.
  aceptado: [],
  rechazado: [],
  // Reintentar vuelve a pasar por `enviar`, que manda el mismo XML. Si Hacienda ya lo
  // tenía, sigue como recibido (decisión 0007).
  error: ["en_cola"],
};

/** Dice si un comprobante puede pasar de un estado a otro. Quedarse en el mismo no es pasar. */
export function transicionPermitida(
  desde: EstadoDelComprobante,
  hacia: EstadoDelComprobante,
): boolean {
  return SIGUIENTES[desde].includes(hacia);
}

import type { TonoEstado } from "@/componentes/estado";
import type { EstadoDelComprobante } from "@/dominio/estados";

/**
 * Cómo se dice cada estado. No nombran a Hacienda: en el modo simulado la factura pasa por
 * los mismos y no se le envía nada.
 */
export const COMO_SE_DICE: Readonly<
  Record<EstadoDelComprobante, { tono: TonoEstado; texto: string }>
> = {
  borrador: { tono: "neutro", texto: "Borrador" },
  en_cola: { tono: "espera", texto: "Emitida, sin enviar" },
  enviado: { tono: "espera", texto: "Enviada" },
  aceptado: { tono: "ok", texto: "Aceptada" },
  rechazado: { tono: "mal", texto: "Rechazada" },
  error: { tono: "mal", texto: "No se pudo enviar" },
};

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

const LLAMADAS: Readonly<Record<string, string>> = {
  envio: "Envío",
  consulta: "Consulta",
};

const RESPUESTAS: Readonly<Record<string, string>> = {
  recibido: "recibido",
  procesando: "en proceso",
  aceptado: "aceptado",
  rechazado: "rechazado",
  error: "falló al procesar",
  "no-encontrado": "no aparece como recibido",
  "sin-respuesta": "sin respuesta",
  "envio-rechazado": "no se aceptó el envío",
  "credenciales-rechazadas": "credenciales rechazadas",
};

/** Un renglón de la bitácora en palabras. Lo que no se reconoce sale como está guardado. */
export function eventoEnTexto(tipo: string, resultado: string): string {
  if (tipo === "firma") {
    return "XML firmado";
  }
  if (tipo === "estado") {
    return COMO_SE_DICE[resultado as EstadoDelComprobante]?.texto ?? resultado;
  }
  return `${LLAMADAS[tipo] ?? tipo}: ${RESPUESTAS[resultado] ?? resultado}`;
}

// La pasarela de Hacienda (decisión 0002): lo único que el resto de la app conoce del
// envío. Cada resultado es un camino de la tabla de la decisión 0007. Ninguna operación
// lanza por una falla de Hacienda o de la red: todas vuelven como un motivo.

import type { TipoDeIdentificacion } from "@/dominio/identificacion";

/** Un comprobante firmado, con los datos que Hacienda pide al lado del XML. */
export type ComprobanteFirmado = {
  clave: string;
  /** La fecha de emisión del XML, en ISO 8601 con la zona: `2026-12-10T23:30:00-06:00`. */
  fechaEmision: string;
  emisor: { tipo: TipoDeIdentificacion; numero: string };
  xml: string;
};

/** Hacienda no aceptó el usuario y la contraseña, o el permiso que dan. */
type CredencialesRechazadas = { ok: false; motivo: "credenciales-rechazadas" };

/**
 * No se sabe qué pasó: se cortó la red, se agotó la espera o llegó una respuesta que no
 * se puede interpretar. En un envío, el comprobante pudo haber llegado.
 */
type SinRespuesta = {
  ok: false;
  motivo: "sin-respuesta";
  /** El código HTTP, si hubo alguno. */
  codigo?: number;
};

export type ResultadoDeEnvio =
  | { ok: true }
  | {
      ok: false;
      /** El XML está mal o Hacienda ya lo tenía: lo dice la consulta por clave. */
      motivo: "envio-rechazado";
      codigo: 400 | 409;
      /** La causa que escribió Hacienda, si la mandó. */
      detalle?: string;
    }
  | CredencialesRechazadas
  | SinRespuesta;

export type EstadoEnHacienda =
  "recibido" | "procesando" | "aceptado" | "rechazado" | "error";

export type ResultadoDeConsulta =
  | {
      ok: true;
      estado: EstadoEnHacienda;
      /** El XML con que Hacienda acepta o rechaza, si ya respondió. */
      respuestaXml?: string;
      /** Por qué lo rechazó, si el estado es `rechazado` y la respuesta lo dice. */
      motivoDelRechazo?: string;
    }
  | {
      ok: false;
      /** Hacienda no tiene esa clave. Justo después de enviar no prueba que no llegó. */
      motivo: "no-encontrado";
    }
  | CredencialesRechazadas
  | SinRespuesta;

export type ResultadoDeConexion =
  { ok: true } | CredencialesRechazadas | SinRespuesta;

export interface PasarelaHacienda {
  /** Envía el comprobante una sola vez. Reintentar lo decide quien llama. */
  enviar(comprobante: ComprobanteFirmado): Promise<ResultadoDeEnvio>;
  consultar(clave: string): Promise<ResultadoDeConsulta>;
  /** Comprueba que Hacienda acepte las credenciales. No envía nada. */
  probarConexion(): Promise<ResultadoDeConexion>;
}

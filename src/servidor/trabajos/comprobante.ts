// Lo que comparten los trabajos que llevan un comprobante hasta la respuesta de Hacienda.

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Ambiente } from "@/dominio/ambientes";
import type { EstadoDelComprobante } from "@/dominio/estados";

import type { Database } from "../supabase/tipos";
import type { Cierre, Trabajo } from "./procesador";
import { esperaDeConsultar, esperaDeEnviar } from "./tiempos";

/** Un comprobante emitido, con lo que hace falta para seguirlo. */
export type ComprobanteEnCamino = {
  id: string;
  emisor_id: string;
  ambiente: Ambiente;
  fecha_emision: string;
  estado: EstadoDelComprobante;
  clave: string | null;
};

export const CREDENCIALES_RECHAZADAS =
  "Hacienda rechazó las credenciales. Corríjalas y reintente.";
export const FALTAN_CREDENCIALES =
  "Faltan las credenciales de Hacienda. Cárguelas y reintente.";

export async function leerComprobante(
  supabase: SupabaseClient<Database>,
  { comprobanteId }: Trabajo,
): Promise<ComprobanteEnCamino> {
  if (!comprobanteId) {
    throw new Error("El trabajo no dice de qué comprobante es.");
  }
  const { data, error } = await supabase
    .from("comprobantes")
    .select("id, emisor_id, ambiente, fecha_emision, estado, clave")
    .eq("id", comprobanteId)
    .single();
  if (error) {
    throw new Error(`No se pudo leer el comprobante: ${error.code}`);
  }
  // Estos trabajos solo se crean para un comprobante emitido, que tiene ambiente y fecha.
  return data as ComprobanteEnCamino;
}

/** La clave se escribe antes del primer envío, y nadie consulta sin haber enviado. */
export function claveDe({ clave }: ComprobanteEnCamino): string {
  if (!clave) {
    throw new Error("No se puede consultar un comprobante sin clave.");
  }
  return clave;
}

/** El comprobante pasa a `error`, con lo que puede hacer la persona. */
export const conError = (mensaje: string): Cierre => ({
  estado: "error",
  mensaje,
});

const ESPERAS = { enviar: esperaDeEnviar, consultar: esperaDeConsultar };

/** Un paso de un trabajo con la espera que le toca, o `undefined` si ya no quedan más. */
export function pasoDe(
  tipo: keyof typeof ESPERAS,
  paso: number,
): Cierre["siguiente"] {
  const esperaSegundos = ESPERAS[tipo](paso);
  return esperaSegundos === undefined
    ? undefined
    : { tipo, paso, esperaSegundos };
}

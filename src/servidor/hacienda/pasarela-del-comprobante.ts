import type { SupabaseClient } from "@supabase/supabase-js";

import type { Ambiente } from "@/dominio/ambientes";
import { crearPasarelaSdk } from "@/hacienda/pasarela-sdk";
import { crearPasarelaSimulada } from "@/hacienda/pasarela-simulada";

import {
  conBitacora,
  type PasarelaDeUnComprobante,
} from "../comprobantes/bitacora";
import { abrirUsuario } from "../credenciales/cifradas";
import type { Database } from "../supabase/tipos";
import { crearRecepcionesSimuladas } from "./recepciones-simuladas";

/**
 * La pasarela del ambiente en que se emitió un comprobante, que anota cada llamada en su
 * bitácora. Devuelve `null` si faltan las credenciales de Hacienda, que el simulador no
 * pide.
 */
export async function abrirPasarela(
  supabase: SupabaseClient<Database>,
  comprobante: { id: string; emisor_id: string; ambiente: Ambiente },
): Promise<PasarelaDeUnComprobante | null> {
  const { id, emisor_id, ambiente } = comprobante;
  if (ambiente === "simulado") {
    const recepciones = crearRecepcionesSimuladas(supabase, emisor_id);
    return conBitacora(crearPasarelaSimulada(recepciones), supabase, id);
  }
  const credenciales = await abrirUsuario({ id: emisor_id, ambiente });
  return (
    credenciales && conBitacora(crearPasarelaSdk(credenciales), supabase, id)
  );
}

import type { SupabaseClient } from "@supabase/supabase-js";

import type { RecepcionesSimuladas } from "@/hacienda/pasarela-simulada";

import type { Database } from "../supabase/tipos";

// El código de Postgres para una fila que repite una clave única.
const YA_EXISTE = "23505";

/**
 * Lo que recibió el simulador de un emisor, en Postgres. Necesita el cliente de servicio:
 * la tabla no tiene permisos para usuarios. Un error de la base se lanza y la cola repite
 * el trabajo.
 */
export function crearRecepcionesSimuladas(
  supabase: SupabaseClient<Database>,
  emisorId: string,
): RecepcionesSimuladas {
  return {
    async guardar({ clave, xml, recibidoEn }) {
      const { error } = await supabase.from("recepciones_simuladas").insert({
        clave,
        emisor_id: emisorId,
        xml,
        recibido_en: recibidoEn.toISOString(),
      });
      if (error && error.code !== YA_EXISTE) {
        throw new Error(
          `No se pudo guardar la recepción simulada: ${error.message}`,
        );
      }
      return !error;
    },

    async buscar(clave) {
      const { data, error } = await supabase
        .from("recepciones_simuladas")
        .select("xml, recibido_en")
        .eq("clave", clave)
        .eq("emisor_id", emisorId)
        .maybeSingle();
      if (error) {
        throw new Error(
          `No se pudo leer la recepción simulada: ${error.message}`,
        );
      }
      return (
        data && { clave, xml: data.xml, recibidoEn: new Date(data.recibido_en) }
      );
    },
  };
}

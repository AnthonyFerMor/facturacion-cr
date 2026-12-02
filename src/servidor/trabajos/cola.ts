import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "../supabase/tipos";
import type { Cola, EstadoTrasFallo, Trabajo } from "./procesador";

/**
 * La cola sobre Postgres. Cada operación es una función de la base, porque tomar,
 * cerrar y reprogramar tienen que ser atómicas (ver docs/arquitectura.md).
 * Un error de la base se lanza: el procesador corta y la llamada siguiente retoma.
 */
export function crearCola(supabase: SupabaseClient<Database>): Cola {
  return {
    async tomar(): Promise<Trabajo | null> {
      const { data, error } = await supabase.rpc("tomar_trabajos", {
        p_limite: 1,
      });
      if (error) {
        throw new Error(`No se pudo tomar un trabajo: ${error.message}`);
      }
      const fila = data[0];
      if (!fila) {
        return null;
      }
      return {
        id: fila.id,
        tipo: fila.tipo,
        comprobanteId: fila.comprobante_id,
        intento: fila.intentos,
      };
    },

    async cerrar(trabajo): Promise<void> {
      const { error } = await supabase.rpc("cerrar_trabajo", {
        p_id: trabajo.id,
        p_intento: trabajo.intento,
      });
      if (error) {
        throw new Error(`No se pudo cerrar el trabajo: ${error.message}`);
      }
    },

    async reprogramar(
      trabajo,
      mensaje,
      esperaSegundos,
    ): Promise<EstadoTrasFallo | null> {
      const { data, error } = await supabase.rpc("reprogramar_trabajo", {
        p_id: trabajo.id,
        p_intento: trabajo.intento,
        p_error: mensaje,
        p_espera_segundos: esperaSegundos,
      });
      if (error) {
        throw new Error(`No se pudo reprogramar el trabajo: ${error.message}`);
      }
      return data as EstadoTrasFallo | null;
    },
  };
}

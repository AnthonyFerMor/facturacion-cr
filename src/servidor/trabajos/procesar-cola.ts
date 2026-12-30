import { after } from "next/server";

import { registrarError } from "../registro";
import { crearClienteDeServicio } from "../supabase/servicio";
import { crearCola } from "./cola";
import { EJECUTORES } from "./ejecutores";
import { procesarTrabajos, type Resumen } from "./procesador";

/** Una pasada del procesador sobre la cola de Postgres. */
export function procesarCola(): Promise<Resumen> {
  return procesarTrabajos(crearCola(crearClienteDeServicio()), EJECUTORES);
}

/**
 * Procesa la cola apenas sale la respuesta de la acción que la llama, sin hacerla esperar.
 * La usan las que dejan un comprobante en `en_cola`, emitir y reintentar, para no esperar
 * al minuto siguiente de pg_cron (decisión 0004). Si falla, el trabajo sigue en la cola.
 */
export function procesarAlTerminar(): void {
  after(async () => {
    try {
      await procesarCola();
    } catch {
      registrarError("No se pudo procesar la cola al terminar una acción");
    }
  });
}

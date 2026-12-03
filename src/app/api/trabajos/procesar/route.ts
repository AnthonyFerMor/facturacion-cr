import { secretoDeTrabajos } from "@/servidor/entorno";
import { crearClienteDeServicio } from "@/servidor/supabase/servicio";
import { crearCola } from "@/servidor/trabajos/cola";
import { EJECUTORES } from "@/servidor/trabajos/ejecutores";
import { procesarTrabajos } from "@/servidor/trabajos/procesador";
import { secretoValido } from "@/servidor/trabajos/secreto";

/**
 * El procesador de la cola de trabajos. Lo llama pg_cron cada minuto y, en local,
 * `npm run trabajos`. No recibe datos: solo procesa trabajos que ya existen, y
 * responde cuántos cerró, reprogramó o dio por fallidos.
 */
export async function POST(solicitud: Request) {
  const autorizacion = solicitud.headers.get("authorization");
  if (!secretoValido(autorizacion, secretoDeTrabajos())) {
    return new Response(null, { status: 401 });
  }

  const cola = crearCola(crearClienteDeServicio());
  const resumen = await procesarTrabajos(cola, EJECUTORES);
  return Response.json(resumen);
}

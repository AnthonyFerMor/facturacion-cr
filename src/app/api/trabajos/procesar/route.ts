import { secretoDeTrabajos } from "@/servidor/entorno";
import { procesarCola } from "@/servidor/trabajos/procesar-cola";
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

  return Response.json(await procesarCola());
}

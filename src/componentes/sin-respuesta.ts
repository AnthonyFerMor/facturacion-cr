import { unstable_rethrow } from "next/navigation";

/**
 * Va en el `catch` de una consulta a Hacienda. Si la acción no llegó al servidor
 * o su respuesta no volvió, para la persona es lo mismo que si Hacienda no
 * contestara: el formulario sigue en pantalla y el dato se escribe a mano.
 */
export function sinRespuesta(error: unknown) {
  // Con la sesión vencida, la redirección a /entrar llega como un rechazo de la
  // misma promesa: esa tiene que seguir hasta Next.js.
  unstable_rethrow(error);
  return { ok: false, motivo: "sin-respuesta" } as const;
}

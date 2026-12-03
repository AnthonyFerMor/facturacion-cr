import { createHash, timingSafeEqual } from "node:crypto";

const PREFIJO = "Bearer ";

function huella(texto: string): Buffer {
  return createHash("sha256").update(texto).digest();
}

/**
 * Dice si el encabezado `Authorization` trae el secreto del procesador.
 * Se comparan las huellas y no los textos: `timingSafeEqual` exige el mismo largo, y
 * así el tiempo que tarda la comparación no revela ni el largo ni el contenido.
 */
export function secretoValido(
  encabezado: string | null,
  secreto: string,
): boolean {
  if (!encabezado?.startsWith(PREFIJO)) {
    return false;
  }
  const recibido = encabezado.slice(PREFIJO.length);
  return timingSafeEqual(huella(recibido), huella(secreto));
}

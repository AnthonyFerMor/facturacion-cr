import { z } from "zod";

/** Lee de un formulario los campos pedidos, sin espacios a los lados. */
export function valoresDe<Campo extends string>(
  datos: FormData,
  campos: readonly Campo[],
): Record<Campo, string> {
  return Object.fromEntries(
    campos.map((campo) => [campo, String(datos.get(campo) ?? "").trim()]),
  ) as Record<Campo, string>;
}

/** Los errores de una revisión, uno por campo: el primero que encontró el esquema. */
export function erroresPorCampo<Campo extends string>(
  error: z.ZodError,
): Partial<Record<Campo, string>> {
  const errores: Partial<Record<Campo, string>> = {};
  for (const problema of error.issues) {
    const campo = problema.path[0] as Campo;
    errores[campo] ??= problema.message;
  }
  return errores;
}

const NUMERO = /^\d+(\.\d+)?$/;
const CERO = /^0+(\.0+)?$/;

/** En Costa Rica los decimales se separan con coma; para calcular y guardar va el punto. */
export function conPunto(texto: string): string {
  return texto.trim().replace(",", ".");
}

/**
 * Un número mayor que cero escrito a mano, como un precio o una cantidad. `patron` dice
 * cuántos enteros y decimales admite. Sale en texto y con punto: pasarlo a un número de
 * JavaScript es decisión de quien lo usa.
 */
export function numeroEnTexto(
  patron: RegExp,
  mensajes: { vacio: string; formato: string; largo: string; cero: string },
) {
  return z
    .string()
    .min(1, mensajes.vacio)
    .transform(conPunto)
    .refine((texto) => NUMERO.test(texto), mensajes.formato)
    .refine((texto) => patron.test(texto), mensajes.largo)
    .refine((texto) => !CERO.test(texto), mensajes.cero);
}

/** Dice si un texto tiene la forma del `id` de una fila, que es un UUID. */
export function esId(texto: string): boolean {
  return z.uuid().safeParse(texto).success;
}

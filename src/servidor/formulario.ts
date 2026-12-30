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

// De una a tres cifras, un solo separador y tres cifras más: así se escriben los miles.
const PARECEN_MILES = /^([1-9]\d{0,2})[.,](\d{3})$/;

const CON_MILES = new Intl.NumberFormat("es-CR");

/**
 * Lo que se avisa junto a un número que se puede leer de dos maneras: «1,200» se guarda como
 * uno con veinte, y mucha gente escribe así mil doscientos. `mostrar` le da el formato con
 * que se ve después de guardado. Queda vacío si no hay duda.
 */
export function avisoDeMiles(
  texto: string,
  mostrar: (numero: number) => string,
): string {
  const partes = PARECEN_MILES.exec(texto.trim());
  if (!partes) {
    return "";
  }
  const enMiles = `${partes[1]}${partes[2]}`;
  const comoSeGuarda = mostrar(Number(conPunto(texto)));
  return `Se va a guardar como ${comoSeGuarda}. Si quiso decir ${CON_MILES.format(Number(enMiles))}, escriba ${enMiles}.`;
}

/** Dice si un texto tiene la forma del `id` de una fila, que es un UUID. */
export function esId(texto: string): boolean {
  return z.uuid().safeParse(texto).success;
}

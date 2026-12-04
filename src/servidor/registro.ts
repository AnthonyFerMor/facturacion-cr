// Los logs del servidor: una línea de JSON por evento (decisión 0008).

// La lista dice qué se puede mostrar y no qué hay que ocultar: un campo nuevo sale
// oculto hasta que alguien lo agregue acá a propósito.
const CAMPOS_VISIBLES: ReadonlySet<string> = new Set([
  "codigo",
  "comprobante",
  "trabajo",
  "intento",
]);

const TIPOS_VISIBLES: ReadonlySet<string> = new Set([
  "string",
  "number",
  "undefined",
]);

const OCULTO = "[oculto]";

/**
 * Deja ver solo los campos permitidos. Un objeto, un error o un `Buffer` se ocultan
 * siempre, porque pueden traer un secreto adentro.
 */
export function ocultarSecretos(
  datos: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(datos).map(([campo, valor]) => {
      const visible =
        CAMPOS_VISIBLES.has(campo) && TIPOS_VISIBLES.has(typeof valor);
      return [campo, visible ? valor : OCULTO];
    }),
  );
}

/** Registra una falla. El mensaje es un texto fijo: los datos van aparte. */
export function registrarError(
  mensaje: string,
  datos: Record<string, unknown> = {},
): void {
  console.error(
    JSON.stringify({ ...ocultarSecretos(datos), nivel: "error", mensaje }),
  );
}

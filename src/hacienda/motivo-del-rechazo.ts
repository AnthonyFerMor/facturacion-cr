// Lee por qué Hacienda rechazó un comprobante. `extractRejectionReason`, del SDK, deja
// el texto con los escapes del XML (`&lt;`) y busca un `<Codigo>` que no está en el XSD.

const DETALLE =
  /<(?:[\w.-]+:)?DetalleMensaje(?:\s[^>]*)?>([^]*?)<\/(?:[\w.-]+:)?DetalleMensaje\s*>/;

const ESCAPES =
  /<!\[CDATA\[([^]*?)\]\]>|&#x([\da-f]+);|&#(\d+);|&(amp|lt|gt|quot|apos);/gi;

const CARACTERES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

const MAXIMO_UNICODE = 0x10ffff;

/**
 * El texto de `DetalleMensaje` en la respuesta de Hacienda, o `undefined` si no hay.
 * Es texto de afuera: puede traer `<` y `&`, así que se muestra como texto, nunca como
 * HTML.
 */
export function motivoDelRechazo(respuestaXml: string): string | undefined {
  const detalle = DETALLE.exec(respuestaXml)?.[1];
  // Una sola pasada: en dos, `&amp;lt;` terminaría en `<`.
  const texto = detalle?.replace(
    ESCAPES,
    (
      original,
      cdata?: string,
      hexadecimal?: string,
      decimal?: string,
      nombre?: string,
    ) => {
      if (cdata !== undefined) {
        return cdata;
      }
      if (nombre) {
        return CARACTERES[nombre.toLowerCase()];
      }
      const codigo = hexadecimal ? parseInt(hexadecimal, 16) : Number(decimal);
      return codigo <= MAXIMO_UNICODE ? String.fromCodePoint(codigo) : original;
    },
  );
  return texto?.trim() || undefined;
}

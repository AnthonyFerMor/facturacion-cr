// La validación contra el XSD de Hacienda, con el validador del SDK.

import { validateDocumentXml } from "@dojocoding/hacienda-sdk";

// El SDK valida cuatro XML a la vez por proceso. El quinto vuelve inválido con este
// texto aunque esté bien (decisión 0015).
const VALIDADOR_OCUPADO = /XML validation is busy/;

export type ResultadoDelXsd =
  | { ok: true }
  | { ok: false; motivo: "xml-invalido"; detalle: string }
  /** No se llegó a validar. El XML puede estar bien: se repite más tarde. */
  | { ok: false; motivo: "validador-ocupado" };

/** Valida un comprobante. Con `firmado`, además tiene que traer la firma. */
export async function validarContraXsd(
  xml: string,
  { firmado }: { firmado: boolean },
): Promise<ResultadoDelXsd> {
  const { valid, issues } = await validateDocumentXml(xml, {
    requireSignature: firmado,
  });
  if (valid) {
    return { ok: true };
  }
  const detalle = issues.join(" ");
  return VALIDADOR_OCUPADO.test(detalle)
    ? { ok: false, motivo: "validador-ocupado" }
    : { ok: false, motivo: "xml-invalido", detalle };
}

// La referencia de un comprobante a otro: la factura que anula una nota de crédito o el
// comprobante rechazado que reemplaza uno nuevo (decisión 0023). La base vuelve a comprobar
// cuál se puede anular y cuál reemplazar en el trigger `validar_referencia`: un cambio acá
// necesita su migración.

import { partirClave, TIPO_EXPORTACION } from "./clave";
import type { EstadoDelComprobante } from "./estados";
import { fechaHoraDeCostaRica } from "./fechas";

// `tipoDoc` es de la nota 10 del Anexo y `codigo`, de la nota 9. `razon` es el nombre que
// la nota 9 le da a ese código: el Anexo la exige, aunque el XSD no.
const ANULACION = {
  tipoDoc: "19",
  codigo: "01",
  razon: "Anula Documento de Referencia",
} as const;
const REEMISION = {
  tipoDoc: "10",
  codigo: "16",
  razon: "Sustituye comprobante electrónico rechazado",
} as const;

/** El comprobante que se anula o se reemplaza. */
export type ComprobanteReferido = {
  tipo: string;
  estado: EstadoDelComprobante;
  clave: string;
  /** El mismo instante que va en su `FechaEmision`. */
  emision: Date;
};

/** Lo que va en `InformacionReferencia` del XML. */
export type Referencia = (typeof ANULACION | typeof REEMISION) & {
  /** La clave del otro comprobante. */
  numero: string;
  fechaEmision: string;
};

type ResultadoReferencia =
  | { ok: true; referencia: Referencia }
  | { ok: false; motivo: "clave-invalida" | "fecha-invalida" };

function armar(
  codigos: typeof ANULACION | typeof REEMISION,
  { clave, emision }: ComprobanteReferido,
): ResultadoReferencia {
  const partes = partirClave(clave);
  if (!partes.ok) {
    return partes;
  }
  const fecha = fechaHoraDeCostaRica(emision);
  if (!fecha.ok) {
    return fecha;
  }
  return {
    ok: true,
    referencia: { ...codigos, numero: clave, fechaEmision: fecha.fechaHora },
  };
}

export type ResultadoAnulacion =
  | ResultadoReferencia
  | { ok: false; motivo: "no-es-factura-de-exportacion" | "no-esta-aceptado" };

/** La referencia de la nota de crédito que anula una factura por el total. */
export function referenciaParaAnular(
  factura: ComprobanteReferido,
): ResultadoAnulacion {
  if (factura.tipo !== TIPO_EXPORTACION) {
    return { ok: false, motivo: "no-es-factura-de-exportacion" };
  }
  if (factura.estado !== "aceptado") {
    return { ok: false, motivo: "no-esta-aceptado" };
  }
  return armar(ANULACION, factura);
}

export type ResultadoReemision =
  ResultadoReferencia | { ok: false; motivo: "no-esta-rechazado" };

/** La referencia del comprobante nuevo que reemplaza a uno rechazado. */
export function referenciaParaReemitir(
  rechazado: ComprobanteReferido,
): ResultadoReemision {
  if (rechazado.estado !== "rechazado") {
    return { ok: false, motivo: "no-esta-rechazado" };
  }
  return armar(REEMISION, rechazado);
}

// Las cantidades, los montos y las fechas de una factura, con el formato de es-CR
// (docs/diseno.md).

import { diaDeCostaRica } from "@/dominio/fechas";
import { aTexto, desdeTexto, type Monto, multiplicar } from "@/dominio/montos";
import type { FuenteDelTipoDeCambio } from "@/dominio/tipo-de-cambio";
import { avisoDeMiles } from "@/servidor/formulario";

import { precioConMoneda } from "../servicios/precio";

// Con las 15 cifras que admite un monto, un número de JavaScript lo guarda exacto.
const numero = (monto: Monto) => Number(aTexto(monto));

/** Un monto que ya se validó al guardarlo y vuelve de la base como texto. */
export function montoGuardado(texto: string): Monto {
  const lectura = desdeTexto(texto);
  if (!lectura.ok) {
    throw new Error(`Un monto guardado no se puede leer: ${lectura.motivo}`);
  }
  return lectura.monto;
}

/** «USD 1 800,00». Si el monto tiene más decimales, los muestra: es lo que se factura. */
export function enDolares(monto: Monto): string {
  return precioConMoneda(numero(monto), "USD");
}

/** El mismo monto sin la moneda, para las líneas del papel: «1 800,00». */
export function cifra(monto: Monto): string {
  return new Intl.NumberFormat("es-CR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 5,
  }).format(numero(monto));
}

function enColones(monto: Monto, decimales: number): string {
  return new Intl.NumberFormat("es-CR", {
    style: "currency",
    currency: "CRC",
    minimumFractionDigits: 2,
    maximumFractionDigits: decimales,
  }).format(numero(monto));
}

/** Los colones por dólar, con todos sus decimales: «₡508,25». */
export function tipoDeCambioEnTexto(venta: Monto): string {
  return enColones(venta, 5);
}

/** La persona tiene que ver cuál tipo de cambio se usa (decisión 0017). */
export const DE_DONDE_SALIO: Readonly<Record<FuenteDelTipoDeCambio, string>> = {
  hacienda: "Lo dio Hacienda.",
  manual: "Lo escribió usted a mano.",
};

/**
 * Cuántos colones son: «₡914 850,00». Es una referencia para la persona y no va en el XML,
 * así que lleva solo dos decimales. `null` si pasa del tope de un monto.
 */
export function equivalenteEnColones(
  dolares: Monto,
  venta: Monto,
): string | null {
  const colones = multiplicar(dolares, venta);
  return colones.ok ? enColones(colones.monto, 2) : null;
}

/** Lo que va debajo del total en el papel, con el tipo de cambio que se usó. */
export function totalEnColones(dolares: Monto, venta: Monto): string {
  const colones = equivalenteEnColones(dolares, venta);
  const cambio = tipoDeCambioEnTexto(venta);
  return colones
    ? `${colones} al tipo de cambio de ${cambio}`
    : `Tipo de cambio de ${cambio}`;
}

/** Una cantidad sin los ceros que le agrega la base: de «1.500» queda «1,5». */
export function cantidadEnTexto(cantidad: string, conMiles = true): string {
  return new Intl.NumberFormat("es-CR", {
    maximumFractionDigits: 3,
    useGrouping: conMiles,
  }).format(Number(cantidad));
}

/** Lo que se avisa junto a una cantidad que se puede leer de dos maneras, como «1,250». */
export function avisoDeLaCantidad(texto: string, unidad: string): string {
  return avisoDeMiles(texto, (cantidad) =>
    `${cantidadEnTexto(String(cantidad))} ${unidad}`.trim(),
  );
}

const FECHA_LARGA = new Intl.DateTimeFormat("es-CR", {
  dateStyle: "long",
  // El día ya es el de Costa Rica: leído como UTC no se corre.
  timeZone: "UTC",
});

/** Un día de Costa Rica, como «2026-12-29», en palabras: «29 de diciembre de 2026». */
export function fechaDelDia(dia: string): string {
  return FECHA_LARGA.format(new Date(`${dia}T00:00:00Z`));
}

const HORA = new Intl.DateTimeFormat("es-CR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Costa_Rica",
});

/** La hora de Costa Rica de un instante: «14:32». */
export function horaDelInstante(instante: string): string {
  return HORA.format(new Date(instante));
}

const MOMENTO = new Intl.DateTimeFormat("es-CR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Costa_Rica",
});

/** El día y la hora de Costa Rica de un instante, para la bitácora. */
export function momentoDelInstante(instante: string): string {
  return MOMENTO.format(new Date(instante));
}

/** El día de Costa Rica en que cae un instante que viene de la base. */
export function fechaDelInstante(instante: string): string {
  const resultado = diaDeCostaRica(new Date(instante));
  if (!resultado.ok) {
    throw new Error(`Una fecha guardada no se puede leer: ${resultado.motivo}`);
  }
  return fechaDelDia(resultado.dia);
}

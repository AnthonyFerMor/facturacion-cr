// Los montos de la factura de exportación: los de cada línea y los del resumen, con las
// fórmulas del Anexo 4.4. Los campos se llaman como en el XML. Todas las líneas son
// servicios con tarifa exenta y sin descuento (decisiones 0013 y 0016).

import { type Monto, multiplicar, sumar } from "./montos";

// En la nota 8 del Anexo, el 01 es el impuesto al valor agregado.
export const IVA = "01";

// En la nota 8.1, el 10 es «Tarifa Exenta», por el artículo 8 de la Ley 9635.
export const TARIFA_EXENTA = "10";

/** El código de tarifa que la app propone en una línea nueva. */
export const TARIFA_PROPUESTA = TARIFA_EXENTA;

// Toda factura sale de contado y por transferencia (decisión 0020). En la nota 5 del
// Anexo, el 01 es «Contado». En la nota 6, el 04 es «Transferencia – depósito bancario».
export const CONDICION_DE_VENTA = "01";
export const MEDIO_DE_PAGO = "04";

/** Las descripciones de esos dos códigos y de la tarifa: el PDF las muestra en vez del código. */
export const NOMBRE_DE_LA_CONDICION_DE_VENTA = "Contado";
export const NOMBRE_DEL_MEDIO_DE_PAGO = "Transferencia – depósito bancario";
export const NOMBRE_DE_LA_TARIFA = "Tarifa exenta";

const CERO = 0n as Monto;

// El Anexo admite tres decimales en la cantidad. Un monto cuenta cienmilésimas, así que
// los dos últimos dígitos tienen que ser cero.
const CIENMILESIMAS_POR_MILESIMA = 100n;

const MAXIMO_DE_LINEAS = 1000;

export type LineaCalculada = {
  montoTotal: Monto;
  subTotal: Monto;
  impuesto: {
    codigo: string;
    codigoTarifaIVA: string;
    tarifa: Monto;
    monto: Monto;
  };
  montoTotalLinea: Monto;
};

export type ResultadoLinea =
  | { ok: true; linea: LineaCalculada }
  | {
      ok: false;
      motivo:
        | "cantidad-invalida"
        | "precio-invalido"
        | "tarifa-no-admitida"
        | "fuera-de-rango";
    };

/** Los montos de una línea. El único redondeo de la factura es el de este producto. */
export function calcularLinea(datos: {
  cantidad: Monto;
  precioUnitario: Monto;
  codigoTarifa: string;
}): ResultadoLinea {
  const { cantidad, precioUnitario, codigoTarifa } = datos;
  if (cantidad <= 0n || cantidad % CIENMILESIMAS_POR_MILESIMA !== 0n) {
    return { ok: false, motivo: "cantidad-invalida" };
  }
  if (precioUnitario <= 0n) {
    return { ok: false, motivo: "precio-invalido" };
  }
  if (codigoTarifa !== TARIFA_EXENTA) {
    return { ok: false, motivo: "tarifa-no-admitida" };
  }
  const producto = multiplicar(cantidad, precioUnitario);
  if (!producto.ok) {
    return producto;
  }
  return {
    ok: true,
    linea: {
      montoTotal: producto.monto,
      // El monto total menos el descuento, que no hay.
      subTotal: producto.monto,
      // El Anexo pide el nodo Impuesto en todas las líneas. Con tarifa exenta, en cero.
      impuesto: {
        codigo: IVA,
        codigoTarifaIVA: codigoTarifa,
        tarifa: CERO,
        monto: CERO,
      },
      // El subtotal más el impuesto.
      montoTotalLinea: producto.monto,
    },
  };
}

export type ResumenCalculado = {
  totalServExentos: Monto;
  totalExento: Monto;
  totalVenta: Monto;
  totalVentaNeta: Monto;
  totalDesgloseImpuesto: {
    codigo: string;
    codigoTarifaIVA: string;
    totalMontoImpuesto: Monto;
  }[];
  totalImpuesto: Monto;
  totalComprobante: Monto;
};

export type ResultadoResumen =
  | { ok: true; resumen: ResumenCalculado }
  | {
      ok: false;
      motivo: "sin-lineas" | "demasiadas-lineas" | "fuera-de-rango";
    };

/**
 * Los totales de la factura, a partir de las líneas que dio `calcularLinea`. Suma los
 * montos ya redondeados, que son los que quedan escritos en cada línea del XML.
 */
export function calcularResumen(
  lineas: readonly LineaCalculada[],
): ResultadoResumen {
  if (lineas.length === 0) {
    return { ok: false, motivo: "sin-lineas" };
  }
  if (lineas.length > MAXIMO_DE_LINEAS) {
    return { ok: false, motivo: "demasiadas-lineas" };
  }
  let total = CERO;
  for (const linea of lineas) {
    const suma = sumar(total, linea.montoTotal);
    if (!suma.ok) {
      return suma;
    }
    total = suma.monto;
  }
  return {
    ok: true,
    resumen: {
      totalServExentos: total,
      // Los servicios exentos más las mercancías exentas, que no hay.
      totalExento: total,
      // Lo gravado, que no hay, más lo exento.
      totalVenta: total,
      // La venta menos los descuentos, que no hay.
      totalVentaNeta: total,
      // Un renglón por cada código de impuesto y tarifa de las líneas: acá, uno solo.
      totalDesgloseImpuesto: [
        {
          codigo: IVA,
          codigoTarifaIVA: TARIFA_EXENTA,
          totalMontoImpuesto: CERO,
        },
      ],
      totalImpuesto: CERO,
      // La venta neta más el impuesto.
      totalComprobante: total,
    },
  };
}

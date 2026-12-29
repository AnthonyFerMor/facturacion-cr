import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  calcularFactura,
  calcularLinea,
  calcularLineaEnTexto,
  calcularResumen,
  type LineaCalculada,
  TARIFA_PROPUESTA,
  TARIFAS,
} from "./factura-de-exportacion";
import { aTexto, desdeTexto, type Monto } from "./montos";

function monto(texto: string): Monto {
  const lectura = desdeTexto(texto);
  if (!lectura.ok) {
    throw new Error(`«${texto}» no es un monto: ${lectura.motivo}`);
  }
  return lectura.monto;
}

const calcular = (cantidad: string, precio: string, codigoTarifa = "10") =>
  calcularLinea({
    cantidad: monto(cantidad),
    precioUnitario: monto(precio),
    codigoTarifa,
  });

function linea(cantidad: string, precio: string): LineaCalculada {
  const resultado = calcular(cantidad, precio);
  if (!resultado.ok) {
    throw new Error(resultado.motivo);
  }
  return resultado.linea;
}

function resumen(lineas: LineaCalculada[]) {
  const resultado = calcularResumen(lineas);
  if (!resultado.ok) {
    throw new Error(resultado.motivo);
  }
  return resultado.resumen;
}

/** Cambia cada monto por su texto, para comparar contra valores escritos a mano. */
const enTexto = (valor: unknown) =>
  JSON.parse(
    JSON.stringify(valor, (_clave, v) =>
      typeof v === "bigint" ? aTexto(v as Monto) : v,
    ),
  );

describe("montos de una línea", () => {
  it("de la cantidad y el precio salen todos los montos que pide el Anexo", () => {
    // 2,125 × 1234,56789 = 2623,45676625.
    expect(enTexto(calcular("2.125", "1234.56789"))).toEqual({
      ok: true,
      linea: {
        montoTotal: "2623.45677",
        subTotal: "2623.45677",
        impuesto: {
          codigo: "01",
          codigoTarifaIVA: "10",
          tarifa: "0.00000",
          monto: "0.00000",
        },
        montoTotalLinea: "2623.45677",
      },
    });
  });

  // Los dos ejemplos de redondeo del apartado II del Anexo, como producto de una línea.
  it.each([
    ["33.67252", "20.203512", "20.20351"],
    ["33.67253", "20.203518", "20.20352"],
  ])("0,6 × %s es %s y se escribe %s", (precio, _exacto, esperado) => {
    expect(aTexto(linea("0.6", precio).montoTotal)).toBe(esperado);
  });

  it.each([
    ["0", "el Anexo pide una cantidad mayor que cero"],
    ["-1", "es negativa"],
    ["1.0001", "tiene cuatro decimales"],
    ["0.00001", "tiene cinco decimales"],
  ])("rechaza la cantidad %s: %s", (cantidad) => {
    expect(calcular(cantidad, "10")).toEqual({
      ok: false,
      motivo: "cantidad-invalida",
    });
  });

  it("acepta una cantidad de tres decimales", () => {
    expect(aTexto(linea("0.001", "10").montoTotal)).toBe("0.01000");
  });

  it.each(["0", "-0.00001"])("rechaza el precio %s", (precio) => {
    expect(calcular("1", precio)).toEqual({
      ok: false,
      motivo: "precio-invalido",
    });
  });

  it("rechaza una línea que llega a diez mil millones", () => {
    expect(calcular("2", "5000000000")).toEqual({
      ok: false,
      motivo: "fuera-de-rango",
    });
  });
});

describe("tarifa", () => {
  it("la que propone la app es la 10, «Tarifa Exenta»", () => {
    expect(TARIFA_PROPUESTA).toBe("10");
    expect(calcular("1", "10", TARIFA_PROPUESTA).ok).toBe(true);
  });

  // Una tarifa de la lista que la línea no admita deja la pantalla sin poder emitir.
  it("todas las que ofrece la pantalla se pueden calcular", () => {
    expect(TARIFAS.map(({ codigo }) => codigo)).toContain(TARIFA_PROPUESTA);
    for (const { codigo } of TARIFAS) {
      expect(calcular("1", "10", codigo).ok).toBe(true);
    }
  });

  // Con otro código, el resumen daría por exento un monto que no lo es (decisión 0016).
  it.each([
    ["01", "no sujeta: la factura de exportación no tiene su total"],
    ["11", "no sujeta: la factura de exportación no tiene su total"],
    ["08", "gravada con el 13 %"],
    ["", "falta el código"],
  ])("rechaza el código «%s»: %s", (codigo) => {
    expect(calcular("1", "10", codigo)).toEqual({
      ok: false,
      motivo: "tarifa-no-admitida",
    });
  });
});

describe("resumen", () => {
  it("sale de las líneas, con los totales que pide el Anexo", () => {
    // 1,5 × 33,33333 = 49,999995, que sube a 50. Más 2623,45677.
    const lineas = [linea("1.5", "33.33333"), linea("2.125", "1234.56789")];

    expect(enTexto(resumen(lineas))).toEqual({
      totalServExentos: "2673.45677",
      totalExento: "2673.45677",
      totalVenta: "2673.45677",
      totalVentaNeta: "2673.45677",
      totalDesgloseImpuesto: [
        { codigo: "01", codigoTarifaIVA: "10", totalMontoImpuesto: "0.00000" },
      ],
      totalImpuesto: "0.00000",
      totalComprobante: "2673.45677",
    });
  });

  // Cada línea es 5,000025 y se escribe 5,00003. La suma exacta, 15,000075, daría
  // 15,00008, y no es lo que suman las tres líneas del comprobante.
  it("suma las líneas ya redondeadas", () => {
    const iguales = Array.from({ length: 3 }, () => linea("0.5", "10.00005"));

    expect(aTexto(resumen(iguales).totalComprobante)).toBe("15.00009");
  });

  it("acepta de 1 a 1000 líneas", () => {
    const una = linea("1", "10");

    expect(calcularResumen([])).toEqual({ ok: false, motivo: "sin-lineas" });
    expect(aTexto(resumen(Array(1000).fill(una)).totalComprobante)).toBe(
      "10000.00000",
    );
    expect(calcularResumen(Array(1001).fill(una))).toEqual({
      ok: false,
      motivo: "demasiadas-lineas",
    });
  });

  it("rechaza una suma que llega a diez mil millones", () => {
    const mitad = linea("1", "5000000000");

    expect(calcularResumen([mitad, mitad])).toEqual({
      ok: false,
      motivo: "fuera-de-rango",
    });
  });
});

// El formulario y el servidor calculan con esta misma función: lo que se ve mientras se
// escribe tiene que ser lo que se emite.
describe("factura desde el texto", () => {
  const enLinea = (cantidad: string, precio: string, tarifa = "10") => ({
    cantidad,
    precio_unitario: precio,
    codigo_tarifa: tarifa,
  });

  it("calcula las líneas y el resumen de lo que está escrito", () => {
    const resultado = calcularFactura([
      enLinea("40", "45"),
      enLinea("2.125", "1234.56789"),
    ]);

    if (!resultado.ok) throw new Error(resultado.motivo);
    expect(
      resultado.lineas.map(({ montoTotalLinea }) => aTexto(montoTotalLinea)),
    ).toEqual(["1800.00000", "2623.45677"]);
    // 1800 + 2623,45677.
    expect(aTexto(resultado.resumen.totalComprobante)).toBe("4423.45677");
  });

  // La base devuelve la cantidad con tres decimales y el precio con cinco.
  it("da lo mismo con los ceros que agrega la base", () => {
    expect(calcularFactura([enLinea("40.000", "45.00000")])).toEqual(
      calcularFactura([enLinea("40", "45")]),
    );
  });

  it.each([
    ["la cantidad vacía", enLinea("", "45"), "cantidad-invalida"],
    ["la cantidad con letras", enLinea("cuatro", "45"), "cantidad-invalida"],
    ["la cantidad en cero", enLinea("0", "45"), "cantidad-invalida"],
    ["el precio vacío", enLinea("1", ""), "precio-invalido"],
    [
      "el precio con seis decimales",
      enLinea("1", "1.000001"),
      "precio-invalido",
    ],
    ["otra tarifa", enLinea("1", "45", "08"), "tarifa-no-admitida"],
  ])("con %s no hay factura", (_caso, mala, motivo) => {
    expect(calcularLineaEnTexto(mala)).toEqual({ ok: false, motivo });
    // La primera línea está bien: el motivo tiene que ser el de la que falla.
    expect(calcularFactura([enLinea("1", "45"), mala])).toEqual({
      ok: false,
      motivo,
    });
  });

  it("sin líneas no hay factura", () => {
    expect(calcularFactura([])).toEqual({ ok: false, motivo: "sin-lineas" });
  });
});

describe("propiedades", () => {
  // Hasta 1000 líneas de menos de diez millones: la suma siempre cabe en el tope.
  const cantidad = fc
    .bigInt({ min: 1n, max: 1_000_000n })
    .map((milesimas) => (milesimas * 100n) as Monto);
  const precioUnitario = fc
    .bigInt({ min: 1n, max: monto("9999") })
    .map((valor) => valor as Monto);
  const lineas = fc.array(
    fc.record({ cantidad, precioUnitario }).map((datos) => {
      const resultado = calcularLinea({
        ...datos,
        codigoTarifa: TARIFA_PROPUESTA,
      });
      if (!resultado.ok) {
        throw new Error(resultado.motivo);
      }
      return resultado.linea;
    }),
    // Sin `size`, fast-check arma listas de unas diez líneas aunque el máximo sea mayor.
    { minLength: 1, maxLength: 1000, size: "max" },
  );

  const sumaDe = (
    calculadas: LineaCalculada[],
    campo: (linea: LineaCalculada) => bigint,
  ) => calculadas.reduce((suma, calculada) => suma + campo(calculada), 0n);

  it("la suma de las líneas da el resumen", () => {
    fc.assert(
      fc.property(lineas, (calculadas) => {
        const totales = resumen(calculadas);

        expect(totales.totalVenta).toBe(
          sumaDe(calculadas, (l) => l.montoTotal),
        );
        expect(totales.totalVentaNeta).toBe(
          sumaDe(calculadas, (l) => l.subTotal),
        );
        expect(totales.totalImpuesto).toBe(
          sumaDe(calculadas, (l) => l.impuesto.monto),
        );
        expect(totales.totalComprobante).toBe(
          sumaDe(calculadas, (l) => l.montoTotalLinea),
        );
      }),
    );
  });
});

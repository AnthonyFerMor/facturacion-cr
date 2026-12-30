// El XML que sale de un comprobante emitido. Los de `referencias/` están escritos con las
// reglas del Anexo y no con lo que arma el SDK: si una versión nueva cambia algo del XML,
// la comparación falla.

import { readFileSync } from "node:fs";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { aTexto, type Monto } from "@/dominio/montos";

import { armarXml, type ComprobanteEmitido } from "./armado";
import {
  calcular,
  comprobanteEmitido,
  type LineaDePrueba,
} from "./comprobantes-de-prueba";
import { validarContraXsd } from "./xsd";

const referencia = (nombre: string) =>
  readFileSync(new URL(`./referencias/${nombre}.xml`, import.meta.url), "utf8");

const FACTURA_REFERIDA = {
  tipo: "09",
  clave: "50610122600010000004200100001090000000001187654321",
  fecha_emision: "2026-12-11T05:30:00+00:00",
};

const ENTRADAS: [string, ComprobanteEmitido][] = [
  ["una-linea", comprobanteEmitido()],
  [
    // De noche en Costa Rica ya es el día siguiente en UTC. Un cliente sin dirección, dos
    // montos que se redondean y nombres con caracteres que el XML escapa.
    "varias-lineas",
    comprobanteEmitido(
      [
        { cantidad: "1.5", precio: "33.33333", detalle: "Diseño de software" },
        {
          cantidad: "2.125",
          precio: "1234.56789",
          detalle: "Desarrollo & pruebas",
        },
        {
          cantidad: "1",
          precio: "1200",
          detalle: "Consultoría mensual en software",
          unidad: "Sp",
          cabys: "8313100000100",
        },
      ],
      {
        consecutivo: "00200003090000000128",
        fecha_emision: "2026-12-11T05:30:00+00:00",
        codigo_seguridad: "87654321",
        tipo_cambio: 445.67891,
        emisor_tipo_identificacion: "02",
        emisor_numero_identificacion: "3101000042",
        emisor_nombre: "Taller Núñez & Asociados S.R.L.",
        emisor_correo: "taller@ejemplo.test",
        emisor_codigo_postal: "40103",
        emisor_otras_senas: "Edificio <Ejemplo>, segundo piso",
        emisor_actividad_economica: "7410.0",
        receptor_numero_identificacion: "FR00000000017",
        receptor_nombre: "Boréal & Fils SARL",
        receptor_correo: "compta@boreal-ejemplo.test",
        receptor_otras_senas: null,
      },
    ),
  ],
  [
    // El monto más alto y el más chico que admite la app, y los números más largos.
    "montos-extremos",
    comprobanteEmitido(
      [
        {
          cantidad: "1",
          precio: "9999999999.99998",
          detalle: "Servicio más caro",
          unidad: "Os",
        },
        {
          cantidad: "1",
          precio: "0.00001",
          detalle: "Servicio más barato",
          unidad: "Os",
        },
      ],
      {
        consecutivo: "99999999099999999999",
        fecha_emision: "2027-01-01T05:59:59.999999+00:00",
        codigo_seguridad: "00000000",
        tipo_cambio: 0.00001,
        emisor_tipo_identificacion: "03",
        emisor_numero_identificacion: "155800000042",
        emisor_nombre: "Persona de Ejemplo",
        emisor_correo: "persona@ejemplo.test",
        emisor_codigo_postal: "61201",
        emisor_otras_senas: "Casa sin número",
        receptor_numero_identificacion: "A1",
        receptor_nombre: "Cliente Ejemplo Inc.",
        receptor_correo: "cliente@ejemplo.test",
        receptor_otras_senas: null,
      },
    ),
  ],
  [
    // Anula una factura que en UTC ya es del día siguiente.
    "nota-de-credito",
    comprobanteEmitido(
      [
        { cantidad: "1.5", precio: "33.33333", detalle: "Diseño de software" },
        { cantidad: "2", precio: "60.5" },
      ],
      {
        tipo: "03",
        consecutivo: "00100001030000000001",
        fecha_emision: "2026-12-15T16:05:09+00:00",
        referencia: { ...FACTURA_REFERIDA, estado: "aceptado" },
      },
    ),
  ],
  [
    "reemision",
    comprobanteEmitido(undefined, {
      consecutivo: "00100001090000000002",
      fecha_emision: "2026-12-15T16:05:09+00:00",
      referencia: { ...FACTURA_REFERIDA, estado: "rechazado" },
    }),
  ],
];

describe("XML de referencia", () => {
  it.each(ENTRADAS)("%s sale igual, y pasa el XSD", async (nombre, entrada) => {
    const { xmlSinFirma } = armarXml(entrada);

    expect(xmlSinFirma.trimEnd()).toBe(referencia(nombre).trimEnd());
    expect(await validarContraXsd(xmlSinFirma, { firmado: false })).toEqual({
      ok: true,
    });
  });
});

it("devuelve al lado del XML los datos que pide el envío a Hacienda", () => {
  const { clave, fechaEmision, emisor } = armarXml(ENTRADAS[1][1]);

  expect({ clave, fechaEmision, emisor }).toEqual({
    clave: "50610122600310100004200200003090000000128187654321",
    fechaEmision: "2026-12-10T23:30:00-06:00",
    emisor: { tipo: "02", numero: "3101000042" },
  });
});

// Con una fecha ilegible la clave saldría mal, y con ella no se puede enviar ni consultar.
it("no arma un comprobante con datos que la base no deja guardar", () => {
  expect(() =>
    armarXml(comprobanteEmitido(undefined, { fecha_emision: "no" })),
  ).toThrow("fecha-invalida");
  expect(() =>
    armarXml(comprobanteEmitido(undefined, { emisor_codigo_postal: "1" })),
  ).toThrow("codigo-postal-invalido");
});

// La base no deja emitirlos así. Si uno llegara hasta acá, el XML diría que anula una
// factura rechazada o que reemplaza una válida.
it.each([
  ["03", "rechazado", "no-esta-aceptado"],
  ["09", "aceptado", "no-esta-rechazado"],
])(
  "no arma uno del tipo %s que se refiere a una factura en %s",
  (tipo, estado, motivo) => {
    const referencia = { ...FACTURA_REFERIDA, estado };
    expect(() =>
      armarXml(comprobanteEmitido(undefined, { tipo, referencia })),
    ).toThrow(motivo);
  },
);

/** Cada monto del XML por etiqueta, con los ceros que el SDK omite. No redondea. */
function montosDelXml(xml: string) {
  const montos: Record<string, string[]> = {};
  const etiquetas = /<((?:Precio|Monto|SubTotal|Total)\w*)>([^<]+)<\/\1>/g;
  for (const [, etiqueta, texto] of xml.matchAll(etiquetas)) {
    const [enteros, decimales = ""] = texto.split(".");
    (montos[etiqueta] ??= []).push(`${enteros}.${decimales.padEnd(5, "0")}`);
  }
  return montos;
}

// Un monto pasa por la base y por un number antes de llegar al XML. Si en el camino cambia
// una cienmilésima, Hacienda rechaza la factura.
it("cada monto del XML es el que calculó el dominio", () => {
  const enTexto = (enteros: number, decimales: number, largo: number) =>
    `${enteros}.${String(decimales).padStart(largo, "0")}`;
  const lineas = fc.array(
    fc.record<LineaDePrueba>({
      cantidad: fc
        .tuple(fc.nat(999), fc.integer({ min: 1, max: 999 }))
        .map(([enteros, decimales]) => enTexto(enteros, decimales, 3)),
      precio: fc
        .tuple(fc.nat(999_999), fc.integer({ min: 1, max: 99_999 }))
        .map(([enteros, decimales]) => enTexto(enteros, decimales, 5)),
    }),
    { minLength: 1, maxLength: 5 },
  );

  fc.assert(
    fc.property(lineas, (entrada) => {
      const { calculadas, resumen } = calcular(entrada);
      const deCadaLinea = (monto: (linea: (typeof calculadas)[0]) => Monto) =>
        calculadas.map((linea) => aTexto(monto(linea)));

      const { xmlSinFirma } = armarXml(comprobanteEmitido(entrada));

      expect(montosDelXml(xmlSinFirma)).toEqual({
        PrecioUnitario: entrada.map(({ precio }) => precio),
        MontoTotal: deCadaLinea((linea) => linea.montoTotal),
        SubTotal: deCadaLinea((linea) => linea.subTotal),
        Monto: deCadaLinea((linea) => linea.impuesto.monto),
        MontoTotalLinea: deCadaLinea((linea) => linea.montoTotalLinea),
        TotalServExentos: [aTexto(resumen.totalServExentos)],
        TotalExento: [aTexto(resumen.totalExento)],
        TotalVenta: [aTexto(resumen.totalVenta)],
        TotalVentaNeta: [aTexto(resumen.totalVentaNeta)],
        TotalMontoImpuesto: [aTexto(resumen.totalImpuesto)],
        TotalImpuesto: [aTexto(resumen.totalImpuesto)],
        TotalMedioPago: [aTexto(resumen.totalComprobante)],
        TotalComprobante: [aTexto(resumen.totalComprobante)],
      });
    }),
  );
});

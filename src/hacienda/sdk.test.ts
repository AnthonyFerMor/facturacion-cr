// Lo que la app espera del SDK al armar, validar y firmar una factura de exportación.
// Los límites que se encontraron están en la decisión 0015: si una versión nueva del SDK
// cambia alguno, la prueba falla.

import { beforeAll, describe, expect, it } from "vitest";

import {
  buildFacturaExportacionXml,
  loadP12,
  signXml,
  validateDocumentXml,
  verifySignedDocumentXml,
} from "@dojocoding/hacienda-sdk";

import { generarLlaveDePrueba } from "../../scripts/generar-llave.mjs";

type FacturaDeExportacion = Parameters<typeof buildFacturaExportacionXml>[0];

const PIN = "4821";
const CEDULA = "101230456";
const CONSECUTIVO = "00100001090000000001";
// País (506), fecha (101226), cédula en doce cifras, consecutivo, situación (1) y
// código de seguridad (12345678).
const CLAVE = `506101226000${CEDULA}${CONSECUTIVO}112345678`;

// Los montos salen como texto del módulo de montos, siempre con cinco decimales.
// Línea 1: 1,5 × 33,33333 = 49,999995, que con HALF_UP sube a 50.
// Línea 2: 2,125 × 1234,56789 = 2623,45676625, menos un descuento de 0,30.
const MONTOS = {
  TipoCambio: ["508.25000"],
  PrecioUnitario: ["33.33333", "1234.56789"],
  MontoTotal: ["50.00000", "2623.45677"],
  MontoDescuento: ["0.30000"],
  SubTotal: ["50.00000", "2623.15677"],
  Monto: ["0.00000", "0.00000"],
  MontoTotalLinea: ["50.00000", "2623.15677"],
  TotalServExentos: ["2673.45677"],
  TotalExento: ["2673.45677"],
  TotalVenta: ["2673.45677"],
  TotalDescuentos: ["0.30000"],
  TotalVentaNeta: ["2673.15677"],
  TotalMontoImpuesto: ["0.00000"],
  TotalImpuesto: ["0.00000"],
  TotalMedioPago: ["2673.15677"],
  TotalComprobante: ["2673.15677"],
};

function monto(campo: keyof typeof MONTOS, linea = 0) {
  return Number(MONTOS[campo][linea]);
}

function factura(): FacturaDeExportacion {
  return {
    clave: CLAVE,
    proveedorSistemas: CEDULA,
    codigoActividadEmisor: "620100",
    numeroConsecutivo: CONSECUTIVO,
    // En UTC ya es 11 de diciembre. La clave lleva el día de Costa Rica, el 10.
    fechaEmision: "2026-12-10T23:30:00-06:00",
    emisor: {
      nombre: "Persona Núñez de Ejemplo",
      identificacion: { tipo: "01", numero: CEDULA },
      ubicacion: {
        provincia: "1",
        canton: "01",
        distrito: "01",
        otrasSenas: "Dirección inventada",
      },
      correoElectronico: "emisor@ejemplo.test",
    },
    receptor: {
      nombre: "Ejemplo & Sons <LLC>",
      identificacion: { tipo: "05", numero: "US123456789" },
      otrasSenasExtranjero: "1 Example Street, Springfield",
    },
    condicionVenta: "01",
    detalleServicio: [
      {
        numeroLinea: 1,
        codigoCabys: "8314300000000",
        cantidad: 1.5,
        unidadMedida: "h",
        detalle: "Diseño de software",
        precioUnitario: monto("PrecioUnitario"),
        montoTotal: monto("MontoTotal"),
        subTotal: monto("SubTotal"),
        impuesto: [
          {
            codigo: "01",
            codigoTarifaIVA: "10",
            tarifa: 0,
            monto: monto("Monto"),
          },
        ],
        montoTotalLinea: monto("MontoTotalLinea"),
      },
      {
        numeroLinea: 2,
        codigoCabys: "8314300000000",
        cantidad: 2.125,
        unidadMedida: "h",
        detalle: "Desarrollo de software",
        precioUnitario: monto("PrecioUnitario", 1),
        montoTotal: monto("MontoTotal", 1),
        descuento: [
          { montoDescuento: monto("MontoDescuento"), codigoDescuento: "07" },
        ],
        subTotal: monto("SubTotal", 1),
        impuesto: [
          {
            codigo: "01",
            codigoTarifaIVA: "10",
            tarifa: 0,
            monto: monto("Monto", 1),
          },
        ],
        montoTotalLinea: monto("MontoTotalLinea", 1),
      },
    ],
    resumenFactura: {
      codigoTipoMoneda: {
        codigoMoneda: "USD",
        tipoCambio: monto("TipoCambio"),
      },
      totalServExentos: monto("TotalServExentos"),
      totalExento: monto("TotalExento"),
      totalVenta: monto("TotalVenta"),
      totalDescuentos: monto("TotalDescuentos"),
      totalVentaNeta: monto("TotalVentaNeta"),
      totalDesgloseImpuesto: [
        {
          codigo: "01",
          codigoTarifaIVA: "10",
          totalMontoImpuesto: monto("TotalMontoImpuesto"),
        },
      ],
      totalImpuesto: monto("TotalImpuesto"),
      medioPago: [
        { tipoMedioPago: "04", totalMedioPago: monto("TotalMedioPago") },
      ],
      totalComprobante: monto("TotalComprobante"),
    },
  };
}

function facturaConTotal(total: number) {
  const datos = factura();
  datos.resumenFactura.totalComprobante = total;
  return buildFacturaExportacionXml(datos);
}

/** Agrega los ceros que el SDK omite. No redondea: lo que sobra queda a la vista. */
function conCincoDecimales(texto: string) {
  const [enteros, decimales = ""] = texto.split(".");
  return `${enteros}.${decimales.padEnd(5, "0")}`;
}

/** Todos los montos del XML, por etiqueta y en el orden en que aparecen. */
function montosDelXml(xml: string) {
  const montos: Record<string, string[]> = {};
  const etiquetas =
    /<((?:Precio|Monto|SubTotal|Total|TipoCambio)\w*)>([^<]+)<\/\1>/g;
  for (const [, etiqueta, texto] of xml.matchAll(etiquetas)) {
    (montos[etiqueta] ??= []).push(conCincoDecimales(texto));
  }
  return montos;
}

describe("armado y validación", () => {
  it("una factura a un cliente del exterior, con tarifa exenta, pasa el XSD", async () => {
    const xml = buildFacturaExportacionXml(factura());

    expect(xml).toMatch(/<Receptor>[^]*<Tipo>05<\/Tipo>[^]*<\/Receptor>/);
    expect(xml).toContain("<CodigoTarifaIVA>10</CodigoTarifaIVA>");
    expect(await validateDocumentXml(xml)).toMatchObject({
      valid: true,
      issues: [],
    });
  });

  it("sin el nodo Impuesto no pasa", async () => {
    const datos = factura();
    datos.detalleServicio[0].impuesto = [];

    const { valid, issues } = await validateDocumentXml(
      buildFacturaExportacionXml(datos),
    );

    expect(valid).toBe(false);
    expect(issues.join()).toContain("Impuesto");
  });

  it("el SDK no arma una factura con el día de UTC en la clave", () => {
    const datos = factura();
    datos.clave = CLAVE.replace("506101226", "506111226");

    expect(() => buildFacturaExportacionXml(datos)).toThrow(
      "Document identity validation failed",
    );
  });

  // El Anexo no permite ninguna de estas tres. El XSD no las ve: las revisa la app.
  it.each<[string, (datos: FacturaDeExportacion) => void]>([
    [
      "sin la identificación del receptor",
      (datos) => delete datos.receptor?.identificacion,
    ],
    [
      "con un total que no es la suma de las líneas",
      (datos) => (datos.resumenFactura.totalComprobante = 1),
    ],
    [
      "de contado sin medio de pago",
      (datos) => delete datos.resumenFactura.medioPago,
    ],
  ])("el XSD deja pasar una factura %s", async (_caso, cambiar) => {
    const datos = factura();
    cambiar(datos);

    const { valid } = await validateDocumentXml(
      buildFacturaExportacionXml(datos),
    );

    expect(valid).toBe(true);
  });

  it("con cuatro validaciones en curso, la quinta sale inválida aunque el XML esté bien", async () => {
    const xml = buildFacturaExportacionXml(factura());

    const resultados = await Promise.all(
      Array.from({ length: 5 }, () => validateDocumentXml(xml)),
    );

    expect(resultados.map(({ valid }) => valid)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(resultados[4].issues[0]).toContain("XML validation is busy");
  });
});

// Hacienda rechaza el comprobante si los montos no cuadran. El SDK los recibe como
// number y los escribe sin redondear, así que tienen que llegar ya redondeados.
describe("montos", () => {
  it("cada monto calculado llega igual al XML", () => {
    const xml = buildFacturaExportacionXml(factura());

    expect(montosDelXml(xml)).toEqual(MONTOS);
  });

  it.each([
    "0.00001",
    "0.10000",
    "1234567.12345",
    // El mayor que acepta la app: diez enteros y cinco decimales.
    "9999999999.99999",
  ])("%s llega igual y pasa el XSD", async (texto) => {
    const xml = facturaConTotal(Number(texto));

    expect(montosDelXml(xml).TotalComprobante).toEqual([texto]);
    expect((await validateDocumentXml(xml)).valid).toBe(true);
  });

  it.each([
    ["una suma de number", 0.1 + 0.2, "0.30000000000000004"],
    ["un valor en notación científica", 0.0000001, "1e-7"],
  ])("%s se escribe tal cual y no pasa el XSD", async (_caso, total, texto) => {
    const xml = facturaConTotal(total);

    expect(xml).toContain(`<TotalComprobante>${texto}</TotalComprobante>`);
    expect((await validateDocumentXml(xml)).valid).toBe(false);
  });

  it("un monto de trece enteros, que el Anexo admite, cambia y pasa el XSD igual", async () => {
    const xml = facturaConTotal(Number("1234567890123.12345"));

    expect(montosDelXml(xml).TotalComprobante).toEqual(["1234567890123.12350"]);
    expect((await validateDocumentXml(xml)).valid).toBe(true);
  });
});

describe("firma", () => {
  let firmado: string;
  let certificado: string;

  beforeAll(async () => {
    const llave = generarLlaveDePrueba({ pin: PIN });
    certificado = (await loadP12(llave, PIN)).certificatePem;
    firmado = await signXml(buildFacturaExportacionXml(factura()), llave, PIN);
  });

  it("el XML firmado pasa el XSD y todas las comprobaciones de la firma", async () => {
    expect(
      await validateDocumentXml(firmado, { requireSignature: true }),
    ).toMatchObject({ valid: true, hasSignature: true });

    const verificacion = await verifySignedDocumentXml(firmado, {
      trustedSignerCertificates: [certificado],
    });

    expect(verificacion).toMatchObject({ valid: true, errors: [] });
    expect(verificacion.checks).toEqual({
      input: true,
      documentType: true,
      signatureProfile: true,
      canonicalization: true,
      digest: true,
      signature: true,
      certificate: true,
      policy: true,
      identity: true,
      trust: "pinned",
    });
  });

  it("firmar no cambia ningún monto", () => {
    expect(montosDelXml(firmado)).toEqual(MONTOS);
  });

  it("cambiar un monto después de firmar invalida la firma, pero el XSD no lo nota", async () => {
    const alterado = firmado.replace(
      "<TotalComprobante>2673.15677<",
      "<TotalComprobante>2673.15678<",
    );

    const { valid, checks } = await verifySignedDocumentXml(alterado, {
      trustedSignerCertificates: [certificado],
    });

    expect(valid).toBe(false);
    expect(checks).toMatchObject({ digest: false, signature: false });
    expect(
      (await validateDocumentXml(alterado, { requireSignature: true })).valid,
    ).toBe(true);
  });

  it("sin el certificado esperado, la firma no se da por buena", async () => {
    const { valid, errors } = await verifySignedDocumentXml(firmado);

    expect(valid).toBe(false);
    expect(errors.map(({ code }) => code)).toEqual(["TrustNotEstablished"]);
  });

  it("un XML sin firmar solo se rechaza si se pide la firma", async () => {
    const xml = buildFacturaExportacionXml(factura());

    expect((await validateDocumentXml(xml)).valid).toBe(true);
    expect(
      (await validateDocumentXml(xml, { requireSignature: true })).valid,
    ).toBe(false);
  });
});

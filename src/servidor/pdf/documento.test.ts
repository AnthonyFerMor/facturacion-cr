// El PDF es lo que el cliente guarda y compara con el XML. Las pruebas lo leen con un
// lector de PDF: los datos tienen que estar en texto que se pueda copiar y buscar.

import fc from "fast-check";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";

import { desdeTexto, type Monto } from "@/dominio/montos";
import type { ComprobanteEmitido } from "@/hacienda/armado";
import {
  calcular,
  comprobanteEmitido,
  type LineaDePrueba,
} from "@/hacienda/comprobantes-de-prueba";

import { datosDelPdf } from "./datos";
import { generarPdf } from "./documento";

const CLAVE = "50610122600010000004200100001090000000001112345678";

type Texto = { texto: string; derecha: number };

/** Las páginas del PDF, cada una con sus textos en el orden en que se leen. */
async function leerPdf(comprobante: ComprobanteEmitido): Promise<Texto[][]> {
  const pdf = await generarPdf(datosDelPdf(comprobante, CLAVE));
  const tarea = getDocument({ data: new Uint8Array(pdf) });
  const documento = await tarea.promise;
  const paginas: Texto[][] = [];
  for (let numero = 1; numero <= documento.numPages; numero++) {
    const { items } = await (await documento.getPage(numero)).getTextContent();
    paginas.push(
      items.flatMap((item) =>
        "str" in item && item.str.trim()
          ? [{ texto: item.str, derecha: item.transform[4] + item.width }]
          : [],
      ),
    );
  }
  await tarea.destroy();
  return paginas;
}

const textos = (paginas: Texto[][]) => paginas.flat().map(({ texto }) => texto);

/** El monto de un texto con el formato de la app: «USD 1 200,50». */
function montoDe(texto: string): Monto {
  const lectura = desdeTexto(texto.replace(/[^\d,]/g, "").replace(",", "."));
  if (!lectura.ok) {
    throw new Error(`«${texto}» no es un monto: ${lectura.motivo}`);
  }
  return lectura.monto;
}

/** Lo que dice el PDF después de un texto. */
const despuesDe = (leidos: string[], texto: string, cuantos: number) =>
  leidos.slice(leidos.indexOf(texto) + 1).slice(0, cuantos);

describe("el PDF del comprobante", () => {
  it("trae los datos del comprobante y su clave", async () => {
    const paginas = await leerPdf(
      comprobanteEmitido(
        [
          {
            cantidad: "12.5",
            precio: "38.4",
            detalle: "Diseño de la página",
            unidad: "Sp",
            cabys: "8313100000100",
          },
        ],
        // En UTC ya es el 11.
        { fecha_emision: "2026-12-11T05:30:00+00:00" },
      ),
    );

    expect(paginas).toHaveLength(1);
    expect(textos(paginas)).toEqual(
      expect.arrayContaining([
        "Mariana Solís Vargas",
        "Cédula física: 100000042",
        "mariana@ejemplo.test",
        "Calle inventada, casa 42",
        "Código postal: 11501",
        "Actividad económica: 6201.0",
        "Northfield Ejemplo LLC",
        "Extranjero no domiciliado: US000000042",
        "pagos@northfield-ejemplo.test",
        "500 Example Street, Austin, TX 78701",
        "10/12/2026 23:30:00",
        "Contado",
        "Transferencia – depósito bancario",
        "USD",
        "₡508,25",
        "Diseño de la página",
        "CAByS 8313100000100",
        "12,5",
        "IVA (Tarifa exenta)",
      ]),
    );
  });

  // Lo pide la nota 1 del Anexo.
  it("muestra juntos el tipo de documento, el consecutivo y la clave", async () => {
    const leidos = textos(await leerPdf(comprobanteEmitido()));

    expect(despuesDe(leidos, "Factura electrónica de exportación", 2)).toEqual([
      "Consecutivo: 00100001090000000001",
      `Clave: ${CLAVE}`,
    ]);
  });

  it("sale también si el cliente no tiene dirección", async () => {
    const leidos = textos(
      await leerPdf(
        comprobanteEmitido(undefined, { receptor_otras_senas: null }),
      ),
    );

    expect(leidos).toContain("pagos@northfield-ejemplo.test");
    expect(leidos).not.toContain("null");
  });

  it("una palabra muy larga no se sale de su columna ni tapa los montos", async () => {
    const detalle = `https://ejemplo.test/${"a".repeat(80)}`;
    const [pagina] = await leerPdf(
      comprobanteEmitido([{ cantidad: "1", precio: "100", detalle }]),
    );

    const partes = pagina.slice(
      pagina.findIndex(({ texto }) => texto.startsWith("https://")),
      pagina.findIndex(({ texto }) => texto.startsWith("CAByS")),
    );
    // Entera y sin guiones que no son de la dirección.
    expect(partes.map(({ texto }) => texto).join("")).toBe(detalle);
    const columnaSiguiente = pagina.find(({ texto }) => texto === "Hora");
    expect(columnaSiguiente).toBeDefined();
    for (const { derecha } of partes) {
      expect(derecha).toBeLessThan(columnaSiguiente!.derecha);
    }
  });
});

describe("la marca «Simulado»", () => {
  const MUCHAS_LINEAS: LineaDePrueba[] = Array.from({ length: 30 }, () => ({
    cantidad: "1",
    precio: "10",
  }));

  // Una página suelta sin la marca pasaría por una factura de verdad.
  it("va en todas las páginas de un comprobante del modo simulado", async () => {
    const paginas = await leerPdf(comprobanteEmitido(MUCHAS_LINEAS));

    expect(paginas.length).toBeGreaterThan(1);
    for (const pagina of paginas) {
      expect(textos([pagina])).toContain("Simulado");
    }
  });

  it("no va en un comprobante enviado a Hacienda", async () => {
    const leidos = textos(
      await leerPdf(comprobanteEmitido(undefined, { ambiente: "pruebas" })),
    );

    expect(leidos).not.toContain("Simulado");
  });
});

describe("los montos del PDF", () => {
  it.each<[string, LineaDePrueba[]]>([
    [
      "con redondeo",
      [
        { cantidad: "1.5", precio: "33.33333", detalle: "Primera" },
        { cantidad: "2.125", precio: "1234.56789", detalle: "Segunda" },
      ],
    ],
    [
      "los más altos y los más chicos",
      [
        { cantidad: "1", precio: "9999999999.99998", detalle: "Primera" },
        { cantidad: "1", precio: "0.00001", detalle: "Segunda" },
      ],
    ],
  ])("son los que calculó el dominio: %s", async (_, lineas) => {
    const { calculadas, resumen } = calcular(lineas);

    const leidos = textos(await leerPdf(comprobanteEmitido(lineas)));

    for (const [
      posicion,
      { detalle = "", cantidad, precio },
    ] of lineas.entries()) {
      // Después del detalle: CAByS, unidad, cantidad, precio y total.
      const cifras = despuesDe(leidos, detalle, 5).slice(2).map(montoDe);
      expect(cifras).toEqual([
        montoDe(cantidad.replace(".", ",")),
        montoDe(precio.replace(".", ",")),
        calculadas[posicion].montoTotalLinea,
      ]);
    }
    const total = leidos.find((texto) => texto.startsWith("Total: USD"));
    expect(montoDe(total ?? "")).toBe(resumen.totalComprobante);
  });

  // En una factura de exportación los totales coinciden. Con valores distintos se ve si uno
  // está en el lugar de otro.
  it("cada total del resumen va con su nombre", async () => {
    const leidos = textos(
      await leerPdf(
        comprobanteEmitido(undefined, {
          total_serv_exentos: 1,
          total_venta: 2,
          total_venta_neta: 3,
          total_impuesto: 4,
          total_comprobante: 5,
        }),
      ),
    );

    expect(despuesDe(leidos, "Servicios exentos", 1)).toEqual(["1,00"]);
    expect(despuesDe(leidos, "Total de la venta", 1)).toEqual(["2,00"]);
    expect(despuesDe(leidos, "Venta neta", 1)).toEqual(["3,00"]);
    expect(despuesDe(leidos, "IVA (Tarifa exenta)", 1)).toEqual(["4,00"]);
    expect(leidos.at(-1)).toMatch(/^Total: USD\s5,00$/);
  });

  // Sin armar el PDF, que recibe estos textos y no los toca.
  it("ningún monto pierde ni gana una cienmilésima al darle formato", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 1n, max: 10n ** 15n - 1n }),
        (cienmilesimas) => {
          const precio = `${cienmilesimas / 100_000n}.${String(cienmilesimas % 100_000n).padStart(5, "0")}`;
          const datos = datosDelPdf(
            comprobanteEmitido([{ cantidad: "1", precio }]),
            CLAVE,
          );

          expect(montoDe(datos.lineas[0].precio)).toBe(cienmilesimas);
          expect(montoDe(datos.lineas[0].total)).toBe(cienmilesimas);
          expect(montoDe(datos.total)).toBe(cienmilesimas);
        },
      ),
    );
  });
});

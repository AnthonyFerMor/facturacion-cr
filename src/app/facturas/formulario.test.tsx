import type { ComponentProps } from "react";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";

import { FormularioFactura } from "./formulario";

// El formulario dice qué va a salir y con qué cuentas antes de guardar nada. Lo que se
// escribe y se aprieta lo cubren los recorridos; acá, con qué abre.

// Las acciones corren en el servidor y estas pruebas no las llaman.
vi.mock("@/servidor/comprobantes/acciones", () => ({
  borrarBorrador: vi.fn(),
  guardarBorrador: vi.fn(),
}));

type Props = ComponentProps<typeof FormularioFactura>;

const EMISOR: Props["emisor"] = {
  nombre: "Mariana Solís Vargas",
  tipo_identificacion: "01",
  numero_identificacion: "100000042",
  correo: "mariana@ejemplo.test",
  codigo_postal: "11501",
  otras_senas: "Calle inventada, casa 42",
  actividad_economica: "6201.0",
  sucursal: "001",
  terminal: "00001",
  ambiente: "simulado",
};
const CLIENTE: Props["clientes"][number] = {
  id: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  nombre: "Northfield Ejemplo LLC",
  tipo_identificacion: "05",
  numero_identificacion: "US000000042",
  correo: "pagos@northfield-ejemplo.test",
  otras_senas: null,
};
const SERVICIO: Props["servicios"][number] = {
  id: "2e4a6c8b-0d1f-4e3a-8b5c-6d7e8f9a0b1c",
  codigo_cabys: "8314300000000",
  detalle: "Desarrollo de software",
  unidad_medida: "h",
  precio_unitario: 45,
};
const LINEA = {
  clave: "1",
  codigo_cabys: SERVICIO.codigo_cabys,
  detalle: SERVICIO.detalle,
  unidad_medida: SERVICIO.unidad_medida,
  cantidad: "40",
  precio_unitario: "45,00",
  codigo_tarifa: "10",
};
const VACIA = {
  ...LINEA,
  codigo_cabys: "",
  detalle: "",
  unidad_medida: "",
  cantidad: "",
  precio_unitario: "",
};
const NUEVA: Props = {
  inicial: { cliente_id: "", lineas: [VACIA] },
  emisor: EMISOR,
  clientes: [CLIENTE],
  servicios: [SERVICIO],
  cambio: Promise.resolve({
    dia: "2026-12-29",
    venta: "445.67000",
    fuente: "hacienda",
  }),
};
const GUARDADA: Props = {
  ...NUEVA,
  id: "0f8fad5b-d9cb-469f-a165-70867728950e",
  inicial: { cliente_id: CLIENTE.id, lineas: [LINEA] },
};

const FALTA_LA_DIRECCION = "Al emisor le falta la dirección";

/** El HTML del formulario, ya resuelto el tipo de cambio. */
async function renderizar(props: Props) {
  const { prelude } = await prerender(<FormularioFactura {...props} />);
  return (await new Response(prelude).text())
    .replace(/<!--.*?-->/g, "")
    .replace(/\s/g, " ");
}

describe("formulario de una factura", () => {
  // 40 × 45 = 1 800 dólares; × 445,67 = 802 206 colones.
  it("muestra el total en dólares, su equivalente en colones y con qué tipo de cambio", async () => {
    const html = await renderizar(GUARDADA);

    expect(html).toContain("USD 1 800,00");
    expect(html).toContain("Equivale a ₡802 206,00");
    expect(html).toContain(
      "Tipo de cambio de venta del 29 de diciembre de 2026: ₡445,67 por dólar. Lo dio Hacienda.",
    );
    expect(html).toContain("₡802 206,00 al tipo de cambio de ₡445,67");
  });

  // 40 × 45 + 1,5 × 100,10 = 1 950,15. El impuesto va aunque sea cero: es lo que la
  // tarifa elegida cobra.
  it("suma todas las líneas y muestra el impuesto aparte", async () => {
    const html = await renderizar({
      ...GUARDADA,
      inicial: {
        cliente_id: CLIENTE.id,
        lineas: [
          LINEA,
          { ...LINEA, clave: "2", cantidad: "1,5", precio_unitario: "100,10" },
        ],
      },
    });

    expect(html).toContain("USD 150,15");
    expect(html).toMatch(/Subtotal<\/dt><dd>USD 1 950,15</);
    expect(html).toMatch(/IVA, tarifa exenta<\/dt><dd>USD 0,00</);
    expect(html).toMatch(/Total<\/dt><dd>USD 1 950,15</);
  });

  // «1,200» es uno con veinte: la factura saldría por mil veces menos.
  it("avisa de una cantidad o un precio que parecen de miles, y no lo marca como error", async () => {
    const html = await renderizar({
      ...GUARDADA,
      inicial: {
        cliente_id: CLIENTE.id,
        lineas: [{ ...LINEA, cantidad: "1,250", precio_unitario: "1,200" }],
      },
    });

    expect(html).toContain(
      "Se va a guardar como 1,25 h. Si quiso decir 1 250, escriba 1250.",
    );
    expect(html).toContain(
      "Se va a guardar como USD 1,20. Si quiso decir 1 200, escriba 1200.",
    );
    for (const nombre of ["cantidad-1", "precio_unitario-1"]) {
      const campo = new RegExp(`<input[^>]*name="${nombre}"[^>]*>`).exec(html);
      expect(campo?.[0]).toMatch(/aria-describedby="[^"]*-aviso"/);
      expect(campo?.[0]).not.toContain("aria-invalid");
    }
    expect(await renderizar(GUARDADA)).not.toContain("Se va a guardar como");
  });

  it("dice si el tipo de cambio lo escribió la persona", async () => {
    const html = await renderizar({
      ...GUARDADA,
      cambio: Promise.resolve({
        dia: "2026-12-29",
        venta: "508.25000",
        fuente: "manual",
      }),
    });

    expect(html).toContain("₡508,25 por dólar. Lo escribió usted a mano.");
  });

  it("sin tipo de cambio muestra igual el total en dólares y dice dónde escribirlo", async () => {
    const html = await renderizar({
      ...GUARDADA,
      cambio: Promise.resolve(null),
    });

    expect(html).toContain("USD 1 800,00");
    expect(html).toContain(
      "No se pudo consultar el tipo de cambio de hoy. Lo puede escribir a mano al revisar la factura.",
    );
    expect(html).not.toContain("₡");
  });

  it("deja elegir la tarifa y enlaza a la norma en otra pestaña", async () => {
    const html = await renderizar(NUEVA);

    expect(html).toMatch(/<select[^>]*name="codigo_tarifa"/);
    expect(html).toContain("Tarifa Exenta (código 10)");
    expect(html).toMatch(
      /<a href="https:\/\/sinalevi\.go\.cr\/[^"]*param1=32526[^"]*" target="_blank"/,
    );
  });

  it("una factura nueva no trae cantidad, ni total, ni número: nada que la persona no puso", async () => {
    const html = await renderizar(NUEVA);

    expect(html).not.toMatch(/USD\s\d/);
    expect(html).not.toContain("0000000001");
    expect(html).toContain("número, al emitir");
    expect(html).not.toContain("Borrar este borrador");
  });

  it("un borrador guardado se puede borrar", async () => {
    expect(await renderizar(GUARDADA)).toContain("Borrar este borrador");
  });

  // Emitir sin dirección no se puede (decisión 0020), y enterarse al final obliga a volver.
  it.each([
    ["el código postal", { codigo_postal: null }],
    ["las otras señas", { otras_senas: null }],
  ])(
    "si al emisor le falta %s, lo avisa desde el principio con el enlace para completarla",
    async (_dato, cambio) => {
      const html = await renderizar({
        ...NUEVA,
        emisor: { ...EMISOR, ...cambio },
      });

      expect(html).toContain(FALTA_LA_DIRECCION);
      expect(html).toContain('href="/emisor"');
      // El borrador se puede llenar igual.
      expect(html).toContain("Guardar borrador");
    },
  );

  it("con la dirección completa no avisa nada", async () => {
    expect(await renderizar(NUEVA)).not.toContain(FALTA_LA_DIRECCION);
  });

  // La línea se quedó con su copia (decisión 0022): si el servicio cambia, el borrador no.
  it("una línea cuyo servicio cambió conserva lo que tenía y sigue elegida", async () => {
    const html = await renderizar({
      ...GUARDADA,
      servicios: [{ ...SERVICIO, detalle: "Desarrollo y soporte" }],
    });

    expect(html).toContain(
      '<option value="" selected="">Desarrollo de software',
    );
    expect(html).toMatch(/name="detalle-1" value="Desarrollo de software"/);
    expect(html).toContain("USD 1 800,00");
  });

  it("con una sola línea no se ofrece quitarla", async () => {
    expect(await renderizar(GUARDADA)).not.toContain("Quitar la línea");

    const conDos = await renderizar({
      ...GUARDADA,
      inicial: {
        cliente_id: CLIENTE.id,
        lineas: [LINEA, { ...LINEA, clave: "2" }],
      },
    });
    expect(conDos).toContain("Quitar la línea 1");
    expect(conDos).toContain("Quitar la línea 2");
  });
});

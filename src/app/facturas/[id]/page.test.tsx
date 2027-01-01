import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { desdeTexto, type Monto } from "@/dominio/montos";
import type { Falta } from "@/servidor/comprobantes/emision";

import PaginaFactura from "./page";

// Emitir no se deshace. La vista previa tiene que mostrar todo lo que va a salir y ofrecer
// el botón solo si se puede; y después de emitir, la clave y el archivo que la prueban.

const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const HUELLA = "la huella de lo que se ve";
const EMISOR = {
  nombre: "Mariana Solís Vargas",
  tipo_identificacion: "01",
  numero_identificacion: "100000042",
  correo: "mariana@ejemplo.test",
  actividad_economica: "6201.0",
};
const LINEA = {
  numero: 1,
  codigo_cabys: "8314300000000",
  detalle: "Desarrollo de software",
  unidad_medida: "h",
  cantidad: "40.000",
  precio_unitario: "45.00000",
  codigo_tarifa: "10",
};
const CLIENTE = {
  id: "2e4a6c8b-0d1f-4e3a-8b5c-6d7e8f9a0b1c",
  nombre: "Northfield Ejemplo LLC",
  numero_identificacion: "US000000042",
  correo: "pagos@northfield-ejemplo.test",
  otras_senas: "100 Sample Street",
};
const BORRADOR = {
  estado: "borrador",
  id: ID,
  emisor_id: "aaaaaaaa-0000-4000-8000-000000000001",
  emisor: {
    ...EMISOR,
    codigo_postal: "11501",
    otras_senas: "Calle inventada, casa 42",
    sucursal: "001",
    terminal: "00001",
    ambiente: "simulado",
  },
  cliente: CLIENTE,
  lineas: [LINEA],
};
const CLAVE = "50629122600010000004200100001090000000007143298765";
const EMITIDA = {
  estado: "en_cola",
  id: ID,
  emisor_id: BORRADOR.emisor_id,
  mensaje: null as string | null,
  clave: CLAVE as string | null,
  consecutivo: "00100001090000000007",
  fecha_emision: "2026-12-29T18:00:00+00:00",
  ambiente: "simulado",
  tipo_cambio: "445.67000",
  total_comprobante: "1800.00000",
  emisor: EMISOR,
  cliente: CLIENTE,
  lineas: [{ ...LINEA, monto_total_linea: "1800.00000" }],
};

const dobles = vi.hoisted(() => ({
  clienteConSesion: vi.fn(),
  leerFactura: vi.fn(),
  prepararEmision: vi.fn(),
  leerBitacora: vi.fn(),
}));

vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
vi.mock("@/servidor/comprobantes/factura", () => ({
  leerFactura: dobles.leerFactura,
}));
vi.mock("@/servidor/comprobantes/emision", () => ({
  prepararEmision: dobles.prepararEmision,
}));
// Las acciones corren en el servidor y estas pruebas no las llaman.
vi.mock("@/servidor/comprobantes/acciones", () => ({
  emitirFactura: vi.fn(),
  firmarFactura: vi.fn(),
  reintentarFactura: vi.fn(),
}));
vi.mock("@/servidor/comprobantes/bitacora", () => ({
  leerBitacora: dobles.leerBitacora,
}));
vi.mock("@/servidor/tipo-de-cambio/acciones", () => ({
  guardarTipoDeCambioManual: vi.fn(),
}));
// La barra tiene sus propias consultas y no es lo que se prueba acá.
vi.mock("@/componentes/pagina", async () => ({
  Pagina: ({ children }: { children: ReactNode }) => children,
  Cabeza: ({ titulo, descripcion, volver }: Record<string, ReactNode>) => (
    <>
      <a href={(volver as unknown as { href: string }).href}>volver</a>
      <h1>{titulo}</h1>
      <p>{descripcion}</p>
    </>
  ),
}));
// Necesitan el enrutador de Next.js, que no existe fuera de la app.
vi.mock("@/componentes/por-visita", () => ({
  PorVisita: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

function monto(texto: string): Monto {
  const lectura = desdeTexto(texto);
  if (!lectura.ok) {
    throw new Error(`Monto de prueba inválido: ${texto}`);
  }
  return lectura.monto;
}

const TIPO_DE_CAMBIO = {
  dia: "2026-12-29",
  venta: monto("445.67"),
  compra: null,
  fuente: "hacienda",
};
const MONTOS = {
  lineas: [{ montoTotalLinea: monto("1800") }],
  resumen: { totalComprobante: monto("1800") },
};

/** El HTML de la pantalla, ya resuelto lo que espera dentro de <Suspense>. */
async function renderizar(lectura: unknown, id = ID) {
  dobles.leerFactura.mockResolvedValue(lectura);
  const { prelude } = await prerender(
    <PaginaFactura
      params={Promise.resolve({ id })}
      searchParams={Promise.resolve({})}
    />,
  );
  return (await new Response(prelude).text())
    .replace(/<!--.*?-->/g, "")
    .replace(/\s/g, " ");
}

const verBorrador = (cambios: object = {}) =>
  renderizar({ ok: true, factura: { ...BORRADOR, ...cambios } });
const verEmitida = (cambios: object = {}) =>
  renderizar({ ok: true, factura: { ...EMITIDA, ...cambios } });

/** Lo que falta para emitir, como lo contesta la preparación. */
const falta = (que: Falta, cambios: object = {}) =>
  dobles.prepararEmision.mockResolvedValue({
    ok: false,
    falta: que,
    montos: MONTOS,
    tipoDeCambio: TIPO_DE_CAMBIO,
    ...cambios,
  });

const EMITIR = ">Emitir factura</button>";

beforeEach(() => {
  vi.clearAllMocks();
  dobles.clienteConSesion.mockResolvedValue({ supabase: "la sesión" });
  dobles.leerBitacora.mockResolvedValue([]);
  dobles.prepararEmision.mockResolvedValue({
    ok: true,
    montos: MONTOS,
    tipoDeCambio: TIPO_DE_CAMBIO,
    huella: HUELLA,
  });
});

describe("vista previa de un borrador", () => {
  it("muestra a quién, por cuánto, con qué tipo de cambio y el botón de emitir", async () => {
    const html = await verBorrador();

    expect(html).toContain("Revise antes de emitir");
    expect(html).toContain("Northfield Ejemplo LLC");
    expect(html).toContain("USD 1 800,00");
    expect(html).toContain("Equivale a ₡802 206,00");
    expect(html).toContain(
      "₡445,67 por dólar, el de venta del 29 de diciembre de 2026. Lo dio Hacienda.",
    );
    expect(html).toContain("Al contado, por transferencia o depósito bancario");
    expect(html).toContain(EMITIR);
    expect(html).toContain(`href="/facturas/${ID}/editar"`);
  });

  // El número se reserva al emitir. Mostrar uno antes sería prometer algo que otra factura
  // puede tomar.
  it("el papel dice que el número se pone al emitir", async () => {
    const html = await verBorrador();

    expect(html).toContain("número, al emitir");
    expect(html).not.toContain("0000000007");
  });

  it("dice el ambiente, y en el simulado, que nada se envía", async () => {
    const simulado = await verBorrador();
    expect(simulado).toContain("Modo simulado");
    expect(simulado).toContain("Nada se envía a Hacienda");

    const pruebas = await verBorrador({
      emisor: { ...BORRADOR.emisor, ambiente: "pruebas" },
    });
    expect(pruebas).toContain("Ambiente de pruebas de Hacienda");
    expect(pruebas).not.toContain("Nada se envía a Hacienda");
  });

  // Decisión 0020: sin dirección el XML no cumple el formato. El botón fallaría siempre.
  it.each<[Falta, string, string]>([
    ["direccion", "Al emisor le falta la dirección", 'href="/emisor"'],
    ["emisor", "Hay un dato del emisor por corregir", 'href="/emisor"'],
    [
      "cliente",
      "Hay un dato del cliente por corregir",
      `href="/clientes/${CLIENTE.id}"`,
    ],
    [
      "lineas",
      "Hay una línea que no se puede facturar",
      `href="/facturas/${ID}/editar"`,
    ],
  ])(
    "con «%s» por completar dice qué falta, lleva a completarlo y no ofrece emitir",
    async (que, titulo, enlace) => {
      falta(que);
      const html = await verBorrador();

      expect(html).toContain(titulo);
      expect(html).toContain(enlace);
      expect(html).not.toContain(EMITIR);
      // Lo que ya se sabe se sigue viendo.
      expect(html).toContain("USD 1 800,00");
    },
  );

  it("sin el tipo de cambio de hoy lo pide ahí mismo y no inventa los colones", async () => {
    falta("tipo-de-cambio", { tipoDeCambio: null });
    const html = await verBorrador();

    expect(html).toContain("Falta el tipo de cambio de hoy");
    expect(html).toContain('name="venta"');
    expect(html).toContain("USD 1 800,00");
    expect(html).not.toContain("₡");
    expect(html).not.toContain(EMITIR);
  });

  it("si la base no contestó por el tipo de cambio, no dice que falta", async () => {
    falta("lectura", { tipoDeCambio: null });
    const html = await verBorrador();

    expect(html).toContain("No se pudo leer el tipo de cambio");
    expect(html).not.toContain("Falta el tipo de cambio");
    expect(html).not.toContain(EMITIR);
  });

  it("un tipo de cambio escrito a mano se puede corregir; el de Hacienda, no", async () => {
    expect(await verBorrador()).not.toContain('name="venta"');

    dobles.prepararEmision.mockResolvedValue({
      ok: true,
      montos: MONTOS,
      tipoDeCambio: { ...TIPO_DE_CAMBIO, fuente: "manual" },
      huella: HUELLA,
    });
    const html = await verBorrador();

    expect(html).toContain("Lo escribió usted a mano.");
    expect(html).toContain("Corregir el tipo de cambio");
    expect(html).toMatch(/<input[^>]*name="venta" value="445,67"/);
  });
});

describe("factura emitida", () => {
  it("muestra la clave partida en sus seis partes", async () => {
    const html = await verEmitida();
    const partes = [
      ["506", "país"],
      ["291226", "fecha"],
      ["000100000042", "emisor"],
      ["00100001090000000007", "consecutivo"],
      ["1", "situación"],
      ["43298765", "código de seguridad"],
    ];

    expect(partes.map(([digitos]) => digitos).join("")).toBe(CLAVE);
    for (const [digitos, nombre] of partes) {
      expect(html).toContain(`>${digitos}<`);
      expect(html).toContain(`>${nombre}<`);
    }
  });

  it("ofrece copiar la clave y descargar el XML firmado, y ya no ofrece emitir ni editar", async () => {
    const html = await verEmitida();

    expect(html).toContain("Factura emitida");
    expect(html).toContain("Emitida, sin enviar");
    expect(html).toContain("Copiar la clave");
    expect(html).toMatch(new RegExp(`<a[^>]*href="/facturas/${ID}/xml"[^>]*>`));
    expect(html).not.toContain(EMITIR);
    expect(html).not.toContain("/editar");
    expect(dobles.prepararEmision).not.toHaveBeenCalled();
  });

  it("el papel lleva su número y el tipo de cambio con que se emitió", async () => {
    const html = await verEmitida({ tipo_cambio: "508.25000" });

    expect(html).toContain("0000000007");
    expect(html).toContain("29 de diciembre de 2026");
    expect(html).toContain("₡914 850,00 al tipo de cambio de ₡508,25");
  });

  // Emitir y firmar son dos pasos: si el segundo falló, la factura ya existe y no se vuelve
  // a emitir.
  it("si todavía no se firmó, lo dice, ofrece firmarla y no enlaza a un archivo que no hay", async () => {
    const html = await verEmitida({ clave: null });

    expect(html).toContain("Falta firmar el XML");
    expect(html).toContain("ya está emitida");
    expect(html).toContain(">Firmar ahora</button>");
    expect(html).not.toContain(`/facturas/${ID}/xml`);
    expect(html).not.toContain("Copiar la clave");
  });
});

describe("seguimiento de una factura emitida", () => {
  const evento = (id: number, tipo: string, resultado: string) => ({
    id,
    tipo,
    resultado,
    detalle: null as string | null,
    creado_en: "2026-12-29T18:00:00+00:00",
  });

  it("muestra la línea de tiempo de su bitácora, en orden y en palabras", async () => {
    dobles.leerBitacora.mockResolvedValue([
      evento(1, "estado", "en_cola"),
      evento(2, "firma", "firmado"),
      evento(3, "envio", "recibido"),
      evento(4, "consulta", "procesando"),
    ]);
    const html = await verEmitida();

    expect(dobles.leerBitacora).toHaveBeenCalledWith("la sesión", ID);
    expect(html).toMatch(
      /<ol.*Emitida, sin enviar.*XML firmado.*Envío: recibido.*Consulta: en proceso.*<\/ol>/,
    );
    // Las 18:00 UTC son las 12:00 en Costa Rica.
    expect(html).toContain("12:00");
  });

  it("si la bitácora no se pudo leer, lo dice y no la da por vacía", async () => {
    dobles.leerBitacora.mockResolvedValue(null);
    const html = await verEmitida();

    expect(html).toContain("No se pudo cargar el historial");
    expect(html).not.toContain("<ol");
  });

  // El motivo lo escribe otro sistema: si llegara como HTML, correría en esta pantalla.
  it("una rechazada muestra el motivo como texto, nunca como HTML", async () => {
    const motivo = '<img src=x onerror="alert(1)">';
    dobles.leerBitacora.mockResolvedValue([
      { ...evento(1, "consulta", "rechazado"), detalle: motivo },
    ]);
    const html = await verEmitida({ estado: "rechazado", mensaje: motivo });

    expect(html).toContain("Por qué se rechazó");
    expect(html).toContain("&lt;img src=x");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain(">Reintentar</button>");
  });

  it("una en error dice qué hacer y ofrece reintentar, también sin XML", async () => {
    const mensaje =
      "Faltan las credenciales de Hacienda. Cárguelas y reintente.";
    const html = await verEmitida({ estado: "error", mensaje, clave: null });

    expect(html).toContain(mensaje);
    expect(html).toContain('href="/credenciales"');
    expect(html).toContain(">Reintentar</button>");
    // Reintentar ya firma: no se ofrecen las dos cosas.
    expect(html).not.toContain("Falta firmar el XML");
  });
});

describe("factura que no se puede mostrar", () => {
  it("si no existe para quien la pide, lo dice", async () => {
    expect(await renderizar({ ok: true, factura: null })).toContain(
      "Esa factura no existe",
    );
  });

  it("con un id que no es un UUID no consulta la base", async () => {
    expect(await renderizar(null, "no-es-un-id")).toContain(
      "Esa factura no existe",
    );
    expect(dobles.leerFactura).not.toHaveBeenCalled();
  });

  it("si la lectura falla no dice que no existe", async () => {
    const html = await renderizar({ ok: false });

    expect(html).toContain("No se pudo cargar la factura");
    expect(html).not.toContain("no existe");
  });
});

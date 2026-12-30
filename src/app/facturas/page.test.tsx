import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PaginaFacturas from "./page";

// La lista es la única forma de volver a un borrador. Un error de la base no puede salir
// como la lista vacía, y el total de un borrador, que no se guarda, sale de sus líneas.

const BORRADOR = {
  id: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  estado: "borrador",
  consecutivo: null,
  fecha_emision: null,
  receptor_nombre: null,
  total_comprobante: null,
  cliente: { nombre: "Estudio Boreal Ejemplo GmbH" },
  lineas: [
    { cantidad: "40.000", precio_unitario: "45.00000", codigo_tarifa: "10" },
    { cantidad: "1.500", precio_unitario: "100.10000", codigo_tarifa: "10" },
  ],
};
const EMITIDA = {
  id: "2e4a6c8b-0d1f-4e3a-8b5c-6d7e8f9a0b1c",
  estado: "en_cola",
  consecutivo: "00100001090000000007",
  // Las 11 y media de la noche del 29 en Costa Rica.
  fecha_emision: "2026-12-30T05:30:00+00:00",
  receptor_nombre: "Northfield Ejemplo LLC",
  total_comprobante: "3000.00000",
  // El cliente cambió de nombre después de emitirla.
  cliente: { nombre: "Northfield Renombrada LLC" },
  lineas: [],
};
const VACIA = "Todavía no hay facturas";
const AVISO =
  "No se pudieron cargar las facturas. Recargue la página en un momento.";

type Factura = typeof BORRADOR | typeof EMITIDA;
type Respuesta = { data: Factura[] | null; error: unknown; status?: number };

const dobles = vi.hoisted(() => ({
  clienteConSesion: vi.fn(),
  from: vi.fn(),
}));

// Dobles de la sesión y de Supabase: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
// El marco de la página tiene sus propias consultas y no es lo que se prueba acá.
vi.mock("@/componentes/pagina", () => ({
  Pagina: ({ children }: { children: ReactNode }) => children,
}));

/** El HTML de la lista, ya resuelto lo que espera dentro de <Suspense>. */
async function renderizarFacturas(respuesta: Respuesta) {
  dobles.from.mockReturnValue({
    select: () => ({ order: () => ({ order: async () => respuesta }) }),
  });
  dobles.clienteConSesion.mockResolvedValue({
    supabase: { from: dobles.from },
    usuario: "usuario",
  });
  const { prelude } = await prerender(<PaginaFacturas />);
  return (await new Response(prelude).text()).replace(/\s/g, " ");
}

describe("lista de facturas", () => {
  let registro: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    registro = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    registro.mockRestore();
  });

  it("si la consulta falla, avisa que no se pudo cargar y no muestra la lista vacía", async () => {
    const html = await renderizarFacturas({
      data: null,
      error: { code: "08006", message: "Respuesta de prueba" },
      status: 503,
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain(AVISO);
    expect(html).not.toContain(VACIA);
    expect(JSON.parse(String(registro.mock.calls[0][0]))).toEqual({
      nivel: "error",
      mensaje: "No se pudieron leer las facturas",
      codigo: "08006",
    });
  });

  it("sin facturas, muestra la lista vacía con «Nueva factura»", async () => {
    const html = await renderizarFacturas({ data: [], error: null });

    expect(html).toContain(VACIA);
    expect(html).toContain('href="/facturas/nueva"');
    expect(html).not.toContain("<table");
  });

  // 40 × 45 + 1,5 × 100,10 = 1 950,15
  it("un borrador muestra el total de sus líneas y que todavía no tiene número", async () => {
    const html = await renderizarFacturas({ data: [BORRADOR], error: null });

    expect(html).toContain(`href="/facturas/${BORRADOR.id}"`);
    expect(html).toContain("Estudio Boreal Ejemplo GmbH");
    expect(html).toContain("USD 1 950,15");
    expect(html).toContain("Borrador");
    expect(html).toContain("Sin número");
    expect(html).toContain("Sin emitir");
    expect(html).toContain(">1 factura<");
  });

  it("una emitida muestra su número, el día de Costa Rica y el cliente con que se emitió", async () => {
    const html = await renderizarFacturas({
      data: [BORRADOR, EMITIDA],
      error: null,
    });

    expect(html).toContain("0000000007");
    expect(html).toContain("29 de diciembre de 2026");
    expect(html).toContain("Emitida, sin enviar");
    expect(html).toContain("USD 3 000,00");
    expect(html).toContain("Northfield Ejemplo LLC");
    expect(html).not.toContain("Northfield Renombrada LLC");
    expect(html).toContain(">2 facturas<");
  });
});

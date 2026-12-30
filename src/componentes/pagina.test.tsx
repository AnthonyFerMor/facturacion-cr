import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Pagina } from "./pagina";

// Una factura del modo simulado se ve igual que una de verdad. Sin el aviso en la barra,
// alguien puede creer que ya le reportó a Hacienda algo que nunca salió de la app.

const AVISO = "Modo simulado: nada se envía a Hacienda";

const dobles = vi.hoisted(() => ({ crearClienteSupabase: vi.fn() }));

vi.mock("@/servidor/supabase/cliente", () => ({
  crearClienteSupabase: dobles.crearClienteSupabase,
}));
// Las acciones corren en el servidor y estas pruebas no las llaman.
vi.mock("@/servidor/sesion", () => ({ salir: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

async function renderizar(emisor: unknown) {
  dobles.crearClienteSupabase.mockResolvedValue({
    auth: {
      getClaims: async () => ({
        data: { claims: { email: "mariana@ejemplo.test" } },
      }),
    },
    from: () => ({ select: () => ({ maybeSingle: async () => emisor }) }),
  });
  const { prelude } = await prerender(<Pagina titulo="Clientes">…</Pagina>);
  return new Response(prelude).text();
}

describe("modo del emisor en la barra", () => {
  let registro: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    registro = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => registro.mockRestore());

  it("con el emisor en modo simulado, todas las pantallas lo dicen", async () => {
    const html = await renderizar({
      data: { ambiente: "simulado" },
      error: null,
    });

    expect(html).toContain(AVISO);
  });

  it.each([
    ["en el ambiente de pruebas", { data: { ambiente: "pruebas" } }],
    ["sin guardar", { data: null }],
  ])("con el emisor %s no dice que es simulado", async (_caso, respuesta) => {
    const html = await renderizar({ ...respuesta, error: null });

    expect(html).not.toContain(AVISO);
    expect(html).toContain("mariana@ejemplo.test");
  });

  it("si no se pudo leer, la pantalla sale igual y queda registrado", async () => {
    const html = await renderizar({
      data: null,
      error: { code: "08006", message: "Detalle interno" },
      status: 503,
    });

    expect(html).toContain("Clientes");
    expect(html).not.toContain(AVISO);
    expect(JSON.parse(String(registro.mock.calls[0][0]))).toEqual({
      nivel: "error",
      mensaje: "No se pudo leer el ambiente del emisor",
      codigo: "08006",
    });
  });
});

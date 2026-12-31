import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { desdeTexto } from "@/dominio/montos";

import PaginaNuevaFactura from "./page";

// Una factura sale de un emisor, un cliente y un servicio en dólares. Si falta alguno, la
// pantalla tiene que decir cuál guardar, y no abrir un formulario que no se puede llenar.

const EMISOR = { nombre: "Mariana Solís Vargas", codigo_postal: "11501" };
const CLIENTES = [{ id: "cliente", nombre: "Northfield Ejemplo LLC" }];
const SERVICIOS = [{ id: "servicio", detalle: "Desarrollo de software" }];
const SIN_CON_QUE = "Todavía no hay con qué hacer una factura";

type Respuesta = { data: unknown; error: unknown; status?: number };
type Respuestas = Record<"emisores" | "clientes" | "servicios", Respuesta>;

const dobles = vi.hoisted(() => ({
  clienteConSesion: vi.fn(),
  eq: vi.fn(),
  FormularioFactura: vi.fn<(props: unknown) => null>(() => null),
  tipoDeCambioDelDia: vi.fn(),
}));

// Dobles de la sesión, de Supabase y del tipo de cambio: las pruebas no tocan la base ni
// la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
vi.mock("@/servidor/tipo-de-cambio/tipo-de-cambio", () => ({
  tipoDeCambioDelDia: dobles.tipoDeCambioDelDia,
}));
// El formulario se prueba por lo que recibe, que es lo que decide la pantalla.
vi.mock("../formulario", () => ({
  FormularioFactura: dobles.FormularioFactura,
}));
// El marco de la página tiene sus propias consultas y no es lo que se prueba acá.
vi.mock("@/componentes/pagina", () => ({
  Pagina: ({ children }: { children: ReactNode }) => children,
}));
// PorVisita necesita el enrutador de Next.js, que no existe fuera de la app.
vi.mock("@/componentes/por-visita", () => ({
  PorVisita: ({ children }: { children: ReactNode }) => children,
}));

/** Un cliente de Supabase que contesta las tres lecturas de la pantalla. */
function supabaseQueContesta(respuestas: Respuestas) {
  return {
    from: (tabla: keyof Respuestas) => {
      const order = async () => respuestas[tabla];
      dobles.eq.mockReturnValue({ order });
      return {
        select: () => ({ maybeSingle: order, order, eq: dobles.eq }),
      };
    },
  };
}

/** El HTML de la pantalla, ya resuelto lo que espera dentro de <Suspense>. */
async function renderizar(cambios: Partial<Respuestas> = {}) {
  dobles.clienteConSesion.mockResolvedValue({
    supabase: supabaseQueContesta({
      emisores: { data: EMISOR, error: null },
      clientes: { data: CLIENTES, error: null },
      servicios: { data: SERVICIOS, error: null },
      ...cambios,
    }),
    usuario: "usuario",
  });
  const { prelude } = await prerender(<PaginaNuevaFactura />);
  return new Response(prelude).text();
}

const recibido = () =>
  dobles.FormularioFactura.mock.lastCall?.[0] as {
    inicial: { cliente_id: string; lineas: Record<string, string>[] };
    cambio: Promise<unknown>;
  };

describe("pantalla de nueva factura", () => {
  let registro: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const venta = desdeTexto("445.67");
    dobles.tipoDeCambioDelDia.mockResolvedValue({
      ok: true,
      tipoDeCambio: {
        dia: "2026-12-29",
        venta: venta.ok ? venta.monto : 0n,
        compra: null,
        fuente: "hacienda",
      },
    });
  });

  afterEach(() => {
    registro.mockRestore();
  });

  it("abre con una línea vacía, la tarifa exenta propuesta y los servicios en dólares", async () => {
    await renderizar();

    expect(dobles.eq).toHaveBeenCalledWith("moneda", "USD");
    // Una factura de exportación no se le puede hacer a un cliente local.
    expect(dobles.eq).toHaveBeenCalledWith("tipo_identificacion", "05");
    expect(recibido()).toMatchObject({
      emisor: EMISOR,
      clientes: CLIENTES,
      servicios: SERVICIOS,
    });
    expect(recibido().inicial).toEqual({
      cliente_id: "",
      lineas: [
        {
          clave: "1",
          codigo_cabys: "",
          detalle: "",
          unidad_medida: "",
          cantidad: "",
          precio_unitario: "",
          codigo_tarifa: "10",
        },
      ],
    });
  });

  it("el tipo de cambio le llega al formulario con sus decimales y de dónde salió", async () => {
    await renderizar();

    expect(await recibido().cambio).toEqual({
      dia: "2026-12-29",
      venta: "445.67000",
      fuente: "hacienda",
    });
  });

  it.each([
    [
      "Hacienda no contestó",
      async () => ({ ok: false, motivo: "sin-respuesta" }),
    ],
    [
      "la consulta se cayó",
      async () => {
        throw new Error("Falta la llave de servicio");
      },
    ],
  ])("si %s, el formulario abre igual", async (_caso, consulta) => {
    dobles.tipoDeCambioDelDia.mockImplementation(consulta);
    await renderizar();

    expect(await recibido().cambio).toBeNull();
  });

  it("sin emisor, manda a crearlo", async () => {
    const html = await renderizar({ emisores: { data: null, error: null } });

    expect(html).toContain("complete los datos del emisor");
    expect(html).toContain('href="/emisor"');
    expect(dobles.FormularioFactura).not.toHaveBeenCalled();
  });

  it.each([
    [
      "un cliente",
      { clientes: { data: [], error: null } },
      "Falta guardar un cliente del exterior.",
      ["/clientes/nuevo"],
    ],
    [
      "un servicio en dólares",
      { servicios: { data: [], error: null } },
      "Falta guardar un servicio en dólares.",
      ["/servicios/nuevo"],
    ],
    [
      "las dos cosas",
      {
        clientes: { data: [], error: null },
        servicios: { data: [], error: null },
      },
      "Falta guardar un cliente del exterior y un servicio en dólares.",
      ["/clientes/nuevo", "/servicios/nuevo"],
    ],
  ])("si falta %s, lo dice y lleva a guardarlo", async (...caso) => {
    const [, respuestas, texto, enlaces] = caso;
    const html = (await renderizar(respuestas)).replace(/<!--.*?-->/g, "");

    expect(html).toContain(SIN_CON_QUE);
    expect(html).toContain(texto);
    expect([...html.matchAll(/href="([^"]+)"/g)].map(([, a]) => a)).toEqual(
      enlaces,
    );
    expect(dobles.FormularioFactura).not.toHaveBeenCalled();
  });

  it.each(["emisores", "clientes", "servicios"] as const)(
    "si falla la lectura de %s, avisa y no dice que falta guardar nada",
    async (tabla) => {
      const html = await renderizar({
        [tabla]: { data: null, error: { code: "08006" }, status: 503 },
      });

      expect(html).toContain('role="alert"');
      expect(html).toContain("No se pudo cargar la página");
      expect(html).not.toContain(SIN_CON_QUE);
      expect(registro).toHaveBeenCalledTimes(1);
    },
  );
});

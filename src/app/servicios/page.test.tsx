import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PaginaServicios from "./page";

// Un error de la base no puede salir como la lista vacía: quien tiene servicios
// guardados leería que no tiene ninguno.

const SERVICIOS = [
  {
    id: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    detalle: "Desarrollo de software a la medida",
    codigo_cabys: "8313100000100",
    unidad_medida: "Sp",
    precio_unitario: 1200.5,
    moneda: "USD",
  },
  {
    id: "2e4a6c8b-0d1f-4e3a-8b5c-6d7e8f9a0b1c",
    detalle: "Soporte técnico mensual",
    codigo_cabys: "8313100000200",
    unidad_medida: "h",
    precio_unitario: 45,
    moneda: "USD",
  },
];
const AVISO =
  "No se pudieron cargar los servicios. Recargue la página en un momento.";
const VACIA = "Todavía no hay servicios";

/** El error que devuelve el cliente de Supabase cuando la base no contesta. */
const ERROR_DE_CONEXION = {
  code: "08006",
  details: null,
  hint: null,
  message: "Respuesta de prueba: 08006",
};

type Respuesta = { data: typeof SERVICIOS | null; error: unknown };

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
async function renderizarServicios(respuesta: Respuesta) {
  dobles.from.mockReturnValue({
    select: () => ({ order: async () => respuesta }),
  });
  dobles.clienteConSesion.mockResolvedValue({
    supabase: { from: dobles.from },
    usuario: "usuario",
  });
  const { prelude } = await prerender(<PaginaServicios />);
  return new Response(prelude).text();
}

/** Cuántas filas tiene el cuerpo de la tabla. */
function filas(html: string) {
  const cuerpo = /<tbody>(.*)<\/tbody>/s.exec(html)?.[1] ?? "";
  return cuerpo.match(/<tr[ >]/g)?.length ?? 0;
}

describe("lista de servicios", () => {
  let registro: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    registro = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    registro.mockRestore();
  });

  it("si la consulta falla, avisa que no se pudo cargar y no muestra la lista vacía ni la tabla", async () => {
    const html = await renderizarServicios({
      data: null,
      error: ERROR_DE_CONEXION,
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain(AVISO);
    expect(html).not.toContain(VACIA);
    expect(html).not.toContain("<table");

    // La línea completa: ni el mensaje ni el detalle que devolvió la base.
    expect(registro).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(registro.mock.calls[0][0]))).toEqual({
      nivel: "error",
      mensaje: "No se pudieron leer los servicios",
      codigo: ERROR_DE_CONEXION.code,
    });
  });

  it("sin servicios, muestra la lista vacía con «Nuevo servicio»", async () => {
    const html = await renderizarServicios({ data: [], error: null });

    expect(html).toContain(VACIA);
    expect(html).toContain('href="/servicios/nuevo"');
    expect(html).toContain("Nuevo servicio");
    expect(html).not.toContain(AVISO);
    expect(html).not.toContain("<table");
    expect(registro).not.toHaveBeenCalled();
  });

  it("con un servicio, muestra su fila con el enlace y el resumen en singular", async () => {
    const [servicio] = SERVICIOS;
    const html = await renderizarServicios({ data: [servicio], error: null });

    expect(dobles.from).toHaveBeenCalledWith("servicios");
    expect(filas(html)).toBe(1);
    expect(html).toContain(`href="/servicios/${servicio.id}"`);
    expect(html).toContain(">1 servicio<");
    expect(html).not.toContain(VACIA);
    expect(html).not.toContain(AVISO);
    expect(registro).not.toHaveBeenCalled();
  });

  it("con varios servicios, muestra una fila por servicio y el resumen en plural", async () => {
    const html = await renderizarServicios({ data: SERVICIOS, error: null });

    expect(filas(html)).toBe(SERVICIOS.length);
    for (const servicio of SERVICIOS) {
      expect(html).toContain(`href="/servicios/${servicio.id}"`);
    }
    expect(html).toContain(`>${SERVICIOS.length} servicios<`);
    expect(html).not.toContain(VACIA);
    expect(registro).not.toHaveBeenCalled();
  });
});

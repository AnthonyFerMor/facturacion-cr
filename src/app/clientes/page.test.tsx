import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PaginaClientes from "./page";

// Un error de la base no puede salir como la lista vacía: quien tiene clientes
// guardados leería que no tiene ninguno.

const CLIENTES = [
  {
    id: "3f8a1c2e-5b7d-4e9f-8a6b-1c2d3e4f5a6b",
    nombre: "Northwind Traders LLC",
    numero_identificacion: "US123456789",
    correo: "pagos@northwind.test",
  },
  {
    id: "9b2d4f6a-8c1e-4a3b-9d5f-7e6c5b4a3d2e",
    nombre: "Contoso GmbH",
    numero_identificacion: "DE987654321",
    correo: "rechnungen@contoso.test",
  },
];
const AVISO =
  "No se pudieron cargar los clientes. Recargue la página en un momento.";
const VACIA = "Todavía no hay clientes";

/** El error que devuelve el cliente de Supabase cuando la base no contesta. */
const ERROR_DE_CONEXION = {
  code: "08006",
  details: null,
  hint: null,
  message: "Respuesta de prueba: 08006",
};

type Respuesta = { data: typeof CLIENTES | null; error: unknown };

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
async function renderizarClientes(respuesta: Respuesta) {
  dobles.from.mockReturnValue({
    select: () => ({ order: async () => respuesta }),
  });
  dobles.clienteConSesion.mockResolvedValue({
    supabase: { from: dobles.from },
    usuario: "usuario",
  });
  const { prelude } = await prerender(<PaginaClientes />);
  return new Response(prelude).text();
}

/** Cuántas filas tiene el cuerpo de la tabla. */
function filas(html: string) {
  const cuerpo = /<tbody>(.*)<\/tbody>/s.exec(html)?.[1] ?? "";
  return cuerpo.match(/<tr[ >]/g)?.length ?? 0;
}

describe("lista de clientes", () => {
  let registro: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    registro = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    registro.mockRestore();
  });

  it("si la consulta falla, avisa que no se pudo cargar y no muestra la lista vacía ni la tabla", async () => {
    const html = await renderizarClientes({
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
      mensaje: "No se pudieron leer los clientes",
      codigo: ERROR_DE_CONEXION.code,
    });
  });

  it("sin clientes, muestra la lista vacía con «Nuevo cliente»", async () => {
    const html = await renderizarClientes({ data: [], error: null });

    expect(html).toContain(VACIA);
    expect(html).toContain('href="/clientes/nuevo"');
    expect(html).toContain("Nuevo cliente");
    expect(html).not.toContain(AVISO);
    expect(html).not.toContain("<table");
    expect(registro).not.toHaveBeenCalled();
  });

  it("con un cliente, muestra su fila con el enlace y el resumen en singular", async () => {
    const [cliente] = CLIENTES;
    const html = await renderizarClientes({ data: [cliente], error: null });

    expect(dobles.from).toHaveBeenCalledWith("clientes");
    expect(filas(html)).toBe(1);
    expect(html).toContain(`href="/clientes/${cliente.id}"`);
    expect(html).toContain(">1 cliente<");
    expect(html).not.toContain(VACIA);
    expect(html).not.toContain(AVISO);
    expect(registro).not.toHaveBeenCalled();
  });

  it("con varios clientes, muestra una fila por cliente y el resumen en plural", async () => {
    const html = await renderizarClientes({ data: CLIENTES, error: null });

    expect(filas(html)).toBe(CLIENTES.length);
    for (const cliente of CLIENTES) {
      expect(html).toContain(`href="/clientes/${cliente.id}"`);
    }
    expect(html).toContain(`>${CLIENTES.length} clientes<`);
    expect(html).not.toContain(VACIA);
    expect(registro).not.toHaveBeenCalled();
  });
});

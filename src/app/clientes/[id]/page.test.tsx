import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PaginaEditarCliente from "./page";

// Un error de la base no puede salir como «no existe»: la persona creería que su
// cliente se borró. «No existe» queda para un id que no es un UUID y para una
// consulta sin fila, que es lo que devuelve la base con un cliente de otro emisor.

const ID = "3f8a1c2e-5b7d-4e9f-8a6b-1c2d3e4f5a6b";
const CLIENTE = {
  nombre: "Northwind Traders LLC",
  tipo_identificacion: "05",
  numero_identificacion: "US123456789",
  correo: "pagos@northwind.test",
  otras_senas: null,
};
const NO_EXISTE = "Ese cliente no existe. Vuelva a la lista de clientes.";
const NO_SE_PUDO =
  "No se pudo cargar el cliente. Recargue la página en un momento.";

/** El error que devuelve el cliente de Supabase cuando la base no contesta. */
const ERROR_DE_CONEXION = {
  code: "08006",
  details: null,
  hint: null,
  message: "Respuesta de prueba: 08006",
};

type Respuesta = { data: typeof CLIENTE | null; error: unknown };

const dobles = vi.hoisted(() => ({
  clienteConSesion: vi.fn(),
  from: vi.fn(),
  eq: vi.fn(),
  FormularioCliente: vi.fn<(props: unknown) => null>(() => null),
}));

// Dobles de la sesión y de Supabase: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
// El formulario se prueba por los valores con que abre, que es lo que decide la pantalla.
vi.mock("../formulario", () => ({
  FormularioCliente: dobles.FormularioCliente,
}));
// El marco de la página tiene sus propias consultas y no es lo que se prueba acá.
vi.mock("@/componentes/pagina", () => ({
  Pagina: ({ children }: { children: ReactNode }) => children,
}));
// PorVisita necesita el enrutador de Next.js, que no existe fuera de la app.
vi.mock("@/componentes/por-visita", () => ({
  PorVisita: ({ children }: { children: ReactNode }) => children,
}));

/** El HTML de la pantalla para ese id, ya resuelto lo que espera dentro de <Suspense>. */
async function renderizarCliente(id: string, respuesta: Respuesta) {
  dobles.eq.mockReturnValue({ maybeSingle: async () => respuesta });
  dobles.from.mockReturnValue({ select: () => ({ eq: dobles.eq }) });
  dobles.clienteConSesion.mockResolvedValue({
    supabase: { from: dobles.from },
    usuario: "usuario",
  });
  const { prelude } = await prerender(
    <PaginaEditarCliente
      params={Promise.resolve({ id })}
      searchParams={Promise.resolve({})}
    />,
  );
  return new Response(prelude).text();
}

describe("pantalla de editar cliente", () => {
  let registro: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    registro = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    registro.mockRestore();
  });

  it("con un id que no es un UUID, responde que no existe sin consultar la base", async () => {
    const html = await renderizarCliente("no-es-un-id", {
      data: CLIENTE,
      error: null,
    });

    expect(html).toContain(NO_EXISTE);
    expect(dobles.from).not.toHaveBeenCalled();
    expect(dobles.FormularioCliente).not.toHaveBeenCalled();
    expect(registro).not.toHaveBeenCalled();
  });

  it("si la consulta falla, avisa que no se pudo cargar y no dice que no existe", async () => {
    const html = await renderizarCliente(ID, {
      data: null,
      error: ERROR_DE_CONEXION,
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain(NO_SE_PUDO);
    expect(html).not.toContain(NO_EXISTE);
    expect(dobles.FormularioCliente).not.toHaveBeenCalled();

    // La línea completa: ni el mensaje ni el detalle que devolvió la base.
    expect(registro).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(registro.mock.calls[0][0]))).toEqual({
      nivel: "error",
      mensaje: "No se pudo leer el cliente",
      codigo: ERROR_DE_CONEXION.code,
    });
  });

  it("si la consulta no trae fila, responde que no existe", async () => {
    const html = await renderizarCliente(ID, { data: null, error: null });

    expect(html).toContain(NO_EXISTE);
    expect(html).not.toContain(NO_SE_PUDO);
    expect(dobles.FormularioCliente).not.toHaveBeenCalled();
    expect(registro).not.toHaveBeenCalled();
  });

  it("con el cliente encontrado, abre el formulario con sus valores y la dirección vacía", async () => {
    const html = await renderizarCliente(ID, { data: CLIENTE, error: null });

    expect(dobles.from).toHaveBeenCalledWith("clientes");
    expect(dobles.eq).toHaveBeenCalledWith("id", ID);
    expect(dobles.FormularioCliente.mock.lastCall?.[0]).toEqual({
      id: ID,
      inicial: { ...CLIENTE, otras_senas: "" },
    });
    expect(html).not.toContain(NO_EXISTE);
    expect(html).not.toContain(NO_SE_PUDO);
    expect(registro).not.toHaveBeenCalled();
  });
});

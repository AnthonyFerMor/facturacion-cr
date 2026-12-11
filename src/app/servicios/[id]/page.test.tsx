import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PaginaEditarServicio from "./page";

// Un error de la base no puede salir como «no existe»: la persona creería que su
// servicio se borró. «No existe» queda para un id que no es un UUID y para una
// consulta sin fila, que es lo que devuelve la base con un servicio de otro emisor.

const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const SERVICIO = {
  codigo_cabys: "8313100000100",
  descripcion_cabys: "Servicios de consultoría en software",
  detalle: "Desarrollo de software a la medida",
  unidad_medida: "Sp",
  precio_unitario: 1200.5,
  moneda: "USD",
};
const NO_EXISTE = "Ese servicio no existe. Vuelva a la lista de servicios.";
const NO_SE_PUDO =
  "No se pudo cargar el servicio. Recargue la página en un momento.";

/** El error que devuelve el cliente de Supabase cuando la base no contesta. */
const ERROR_DE_CONEXION = {
  code: "08006",
  details: null,
  hint: null,
  message: "Respuesta de prueba: 08006",
};

type Respuesta = { data: typeof SERVICIO | null; error: unknown };

const dobles = vi.hoisted(() => ({
  clienteConSesion: vi.fn(),
  from: vi.fn(),
  eq: vi.fn(),
  FormularioServicio: vi.fn<(props: unknown) => null>(() => null),
}));

// Dobles de la sesión y de Supabase: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
// El formulario se prueba por los valores con que abre, que es lo que decide la pantalla.
vi.mock("../formulario", () => ({
  FormularioServicio: dobles.FormularioServicio,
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
async function renderizarServicio(id: string, respuesta: Respuesta) {
  dobles.eq.mockReturnValue({ maybeSingle: async () => respuesta });
  dobles.from.mockReturnValue({ select: () => ({ eq: dobles.eq }) });
  dobles.clienteConSesion.mockResolvedValue({
    supabase: { from: dobles.from },
    usuario: "usuario",
  });
  const { prelude } = await prerender(
    <PaginaEditarServicio
      params={Promise.resolve({ id })}
      searchParams={Promise.resolve({})}
    />,
  );
  return new Response(prelude).text();
}

describe("pantalla de editar servicio", () => {
  let registro: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    registro = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    registro.mockRestore();
  });

  it("con un id que no es un UUID, responde que no existe sin consultar la base", async () => {
    const html = await renderizarServicio("no-es-un-id", {
      data: SERVICIO,
      error: null,
    });

    expect(html).toContain(NO_EXISTE);
    expect(dobles.from).not.toHaveBeenCalled();
    expect(dobles.FormularioServicio).not.toHaveBeenCalled();
    expect(registro).not.toHaveBeenCalled();
  });

  it("si la consulta falla, avisa que no se pudo cargar y no dice que no existe", async () => {
    const html = await renderizarServicio(ID, {
      data: null,
      error: ERROR_DE_CONEXION,
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain(NO_SE_PUDO);
    expect(html).not.toContain(NO_EXISTE);
    expect(dobles.FormularioServicio).not.toHaveBeenCalled();

    // La línea completa: ni el mensaje ni el detalle que devolvió la base.
    expect(registro).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(registro.mock.calls[0][0]))).toEqual({
      nivel: "error",
      mensaje: "No se pudo leer el servicio",
      codigo: ERROR_DE_CONEXION.code,
    });
  });

  it("si la consulta no trae fila, responde que no existe", async () => {
    const html = await renderizarServicio(ID, { data: null, error: null });

    expect(html).toContain(NO_EXISTE);
    expect(html).not.toContain(NO_SE_PUDO);
    expect(dobles.FormularioServicio).not.toHaveBeenCalled();
    expect(registro).not.toHaveBeenCalled();
  });

  it("con el servicio encontrado, abre el formulario con el precio escrito con coma", async () => {
    const html = await renderizarServicio(ID, { data: SERVICIO, error: null });

    expect(dobles.from).toHaveBeenCalledWith("servicios");
    expect(dobles.eq).toHaveBeenCalledWith("id", ID);
    expect(dobles.FormularioServicio.mock.lastCall?.[0]).toEqual({
      id: ID,
      inicial: { ...SERVICIO, precio_unitario: "1200,50" },
    });
    expect(html).not.toContain(NO_EXISTE);
    expect(html).not.toContain(NO_SE_PUDO);
    expect(registro).not.toHaveBeenCalled();
  });
});

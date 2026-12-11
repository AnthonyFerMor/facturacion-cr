import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SERVICIO_NUEVO } from "@/servidor/servicios/esquema";

import PaginaNuevoServicio from "./page";

// Si la lectura del emisor falla, la pantalla no puede pedir que se complete el
// emisor: a quien ya lo guardó se le pediría crearlo otra vez.

const AVISO = "No se pudo cargar la página. Recárguela en un momento.";
const SIN_EMISOR =
  "Antes de guardar un servicio, complete los datos del emisor.";

/** El error que devuelve el cliente de Supabase cuando la base no contesta. */
const ERROR_DE_CONEXION = {
  code: "08006",
  details: null,
  hint: null,
  message: "Respuesta de prueba: 08006",
};

type Respuesta = { data: { id: string } | null; error: unknown };

const dobles = vi.hoisted(() => ({
  clienteConSesion: vi.fn(),
  from: vi.fn(),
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

/** El HTML del alta, ya resuelto lo que espera dentro de <Suspense>. */
async function renderizarNuevoServicio(respuesta: Respuesta) {
  dobles.from.mockReturnValue({
    select: () => ({ maybeSingle: async () => respuesta }),
  });
  dobles.clienteConSesion.mockResolvedValue({
    supabase: { from: dobles.from },
    usuario: "usuario",
  });
  const { prelude } = await prerender(<PaginaNuevoServicio />);
  return new Response(prelude).text();
}

describe("pantalla de nuevo servicio", () => {
  let registro: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    registro = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    registro.mockRestore();
  });

  it("si la lectura del emisor falla, avisa que no se pudo cargar y no pide crear el emisor ni abre el formulario", async () => {
    const html = await renderizarNuevoServicio({
      data: null,
      error: ERROR_DE_CONEXION,
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain(AVISO);
    expect(html).not.toContain(SIN_EMISOR);
    expect(dobles.FormularioServicio).not.toHaveBeenCalled();

    // La línea completa: ni el mensaje ni el detalle que devolvió la base.
    expect(registro).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(registro.mock.calls[0][0]))).toEqual({
      nivel: "error",
      mensaje: "No se pudo leer el emisor",
      codigo: ERROR_DE_CONEXION.code,
    });
  });

  it("sin emisor, pide completarlo con el enlace a /emisor y no abre el formulario", async () => {
    const html = await renderizarNuevoServicio({ data: null, error: null });

    expect(html).toContain(SIN_EMISOR);
    expect(html).toContain('href="/emisor"');
    expect(html).not.toContain(AVISO);
    expect(dobles.FormularioServicio).not.toHaveBeenCalled();
    expect(registro).not.toHaveBeenCalled();
  });

  it("con emisor, abre el formulario vacío", async () => {
    const html = await renderizarNuevoServicio({
      data: { id: "5d1e3f7a-2b4c-4d6e-8f0a-1b2c3d4e5f6a" },
      error: null,
    });

    expect(dobles.from).toHaveBeenCalledWith("emisores");
    expect(dobles.FormularioServicio.mock.lastCall?.[0]).toEqual({
      inicial: SERVICIO_NUEVO,
    });
    expect(html).not.toContain(SIN_EMISOR);
    expect(html).not.toContain(AVISO);
    expect(registro).not.toHaveBeenCalled();
  });
});

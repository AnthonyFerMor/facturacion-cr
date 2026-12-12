import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PaginaCredenciales from "./page";

// Las credenciales son del emisor. Si la lectura del emisor falla, la pantalla no
// puede tomarla como «sin emisor»: le pediría completar el emisor a quien ya lo
// guardó. Y sin emisor no abre el formulario, porque no habría a quién guardarlas.

const AVISO = "No se pudo cargar el emisor. Recargue la página en un momento.";
const ENLACE_AL_EMISOR = 'href="/emisor"';

/** El error que devuelve el cliente de Supabase cuando la base no contesta. */
const ERROR_DE_CONEXION = {
  code: "08006",
  details: null,
  hint: null,
  message: "Respuesta de prueba: 08006",
};

type Respuesta = { data: { ambiente: string } | null; error: unknown };

const dobles = vi.hoisted(() => ({
  crearClienteSupabase: vi.fn(),
  from: vi.fn(),
  FormularioCredenciales: vi.fn<(props: unknown) => null>(() => null),
}));

// Dobles de la sesión y de Supabase: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  crearClienteSupabase: dobles.crearClienteSupabase,
}));
// redirect sigue cortando el render con su error; el doble anota a dónde manda.
vi.mock(import("next/navigation"), async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, redirect: vi.fn(original.redirect) };
});
// El formulario tiene sus propias pruebas; acá importa si la pantalla lo abre o no.
vi.mock("./formulario", () => ({
  FormularioCredenciales: dobles.FormularioCredenciales,
}));
// El marco de la página tiene sus propias consultas y no es lo que se prueba acá.
vi.mock("@/componentes/pagina", () => ({
  Pagina: ({ children }: { children: ReactNode }) => children,
}));
// PorVisita necesita el enrutador de Next.js, que no existe fuera de la app.
vi.mock("@/componentes/por-visita", () => ({
  PorVisita: ({ children }: { children: ReactNode }) => children,
}));

/** Un cliente de Supabase con o sin sesión que contesta la lectura del emisor. */
function supabase(sesion: boolean, respuesta: Respuesta) {
  dobles.from.mockReturnValue({
    select: () => ({ maybeSingle: async () => respuesta }),
  });
  return {
    auth: {
      getClaims: async () => ({
        data: sesion ? { claims: { sub: "usuario" } } : null,
        error: null,
      }),
    },
    from: dobles.from,
  };
}

/** El HTML de la pantalla, ya resuelto lo que espera dentro de <Suspense>. */
async function renderizarCredenciales(
  respuesta: Respuesta,
  { sesion = true } = {},
) {
  dobles.crearClienteSupabase.mockResolvedValue(supabase(sesion, respuesta));
  const errores: unknown[] = [];
  const { prelude } = await prerender(<PaginaCredenciales />, {
    onError: (error) => {
      errores.push(error);
    },
  });
  return { html: await new Response(prelude).text(), errores };
}

describe("pantalla de credenciales", () => {
  let registro: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    registro = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    registro.mockRestore();
  });

  it("sin sesión manda a /entrar y no consulta el emisor", async () => {
    const { html, errores } = await renderizarCredenciales(
      { data: { ambiente: "pruebas" }, error: null },
      { sesion: false },
    );

    // React reintenta el render después del error, así que no se cuentan las llamadas.
    expect(redirect).toHaveBeenCalledWith("/entrar");
    expect(errores).toContainEqual(
      expect.objectContaining({ message: "NEXT_REDIRECT" }),
    );
    expect(dobles.from).not.toHaveBeenCalled();
    expect(dobles.FormularioCredenciales).not.toHaveBeenCalled();
    expect(html).not.toContain(ENLACE_AL_EMISOR);
    expect(registro).not.toHaveBeenCalled();
  });

  it("si la lectura del emisor falla, avisa y no abre el formulario ni manda a completar el emisor", async () => {
    const { html } = await renderizarCredenciales({
      data: null,
      error: ERROR_DE_CONEXION,
    });

    expect(dobles.from).toHaveBeenCalledExactlyOnceWith("emisores");
    expect(html).toContain('role="alert"');
    expect(html).toContain(AVISO);
    expect(html).not.toContain(ENLACE_AL_EMISOR);
    expect(dobles.FormularioCredenciales).not.toHaveBeenCalled();

    // La línea completa: ni el mensaje ni el detalle que devolvió la base.
    expect(registro).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(registro.mock.calls[0][0]))).toEqual({
      nivel: "error",
      mensaje: "No se pudo leer el emisor",
      codigo: ERROR_DE_CONEXION.code,
    });
  });

  it("sin emisor guardado, manda a completar el emisor y no abre el formulario", async () => {
    const { html } = await renderizarCredenciales({ data: null, error: null });

    expect(html).toContain(ENLACE_AL_EMISOR);
    expect(html).toContain("Complete primero los datos del emisor");
    expect(html).not.toContain(AVISO);
    expect(dobles.FormularioCredenciales).not.toHaveBeenCalled();
    expect(registro).not.toHaveBeenCalled();
  });

  it("con el emisor guardado, abre el formulario para su ambiente", async () => {
    const { html } = await renderizarCredenciales({
      data: { ambiente: "pruebas" },
      error: null,
    });

    expect(dobles.FormularioCredenciales.mock.lastCall?.[0]).toEqual({
      ambiente: "pruebas",
    });
    expect(html).not.toContain(AVISO);
    expect(html).not.toContain(ENLACE_AL_EMISOR);
    expect(registro).not.toHaveBeenCalled();
  });
});

import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EMISOR_NUEVO } from "@/servidor/emisor/esquema";

import PaginaEmisor from "./page";

// Si la lectura del emisor falla, la pantalla no puede abrir el formulario vacío:
// guardarlo reemplazaría el emisor que ya existe, porque guardarEmisor hace un
// upsert por usuario_id.

const CORREO_DE_LA_SESION = "mariana@ejemplo.test";
const EMISOR = {
  tipo_identificacion: "01",
  numero_identificacion: "100000042",
  nombre: "Mariana Solís Vargas",
  correo: "facturas@ejemplo.test",
  codigo_postal: "11501" as string | null,
  otras_senas: "Calle inventada, casa 42" as string | null,
  actividad_economica: "6201.0",
  sucursal: "001",
  terminal: "00001",
  ambiente: "pruebas",
};
const AVISO = "No se pudo cargar el emisor. Recargue la página en un momento.";

/** El error que devuelve el cliente de Supabase cuando la base no contesta. */
const ERROR_DE_CONEXION = {
  code: "08006",
  details: null,
  hint: null,
  message: "Respuesta de prueba: 08006",
};

type Respuesta = { data: typeof EMISOR | null; error: unknown };

const dobles = vi.hoisted(() => ({
  crearClienteSupabase: vi.fn(),
  FormularioEmisor: vi.fn<(props: unknown) => null>(() => null),
}));

// Dobles de la sesión y de Supabase: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  crearClienteSupabase: dobles.crearClienteSupabase,
}));
// El formulario se prueba por los valores con que abre, que es lo que decide la pantalla.
vi.mock("./formulario", () => ({ FormularioEmisor: dobles.FormularioEmisor }));
// El marco de la página tiene sus propias consultas y no es lo que se prueba acá.
vi.mock("@/componentes/pagina", () => ({
  Pagina: ({ children }: { children: ReactNode }) => children,
}));
// PorVisita necesita el enrutador de Next.js, que no existe fuera de la app.
vi.mock("@/componentes/por-visita", () => ({
  PorVisita: ({ children }: { children: ReactNode }) => children,
}));

/** Un cliente de Supabase con sesión que contesta la lectura del emisor. */
function supabaseQueContesta(respuesta: Respuesta) {
  return {
    auth: {
      getClaims: async () => ({
        data: { claims: { sub: "usuario", email: CORREO_DE_LA_SESION } },
      }),
    },
    from: () => ({ select: () => ({ maybeSingle: async () => respuesta }) }),
  };
}

/** El HTML de la pantalla, ya resuelto lo que espera dentro de <Suspense>. */
async function renderizarEmisor(respuesta: Respuesta) {
  dobles.crearClienteSupabase.mockResolvedValue(supabaseQueContesta(respuesta));
  const { prelude } = await prerender(<PaginaEmisor />);
  return new Response(prelude).text();
}

/** Los valores con que abrió el formulario. */
function valoresIniciales() {
  return dobles.FormularioEmisor.mock.lastCall?.[0];
}

describe("pantalla del emisor", () => {
  let registro: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    registro = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    registro.mockRestore();
  });

  it("si la lectura falla, avisa que no se pudo cargar y no abre el formulario", async () => {
    const html = await renderizarEmisor({
      data: null,
      error: ERROR_DE_CONEXION,
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain(AVISO);
    expect(dobles.FormularioEmisor).not.toHaveBeenCalled();

    // La línea completa: ni el mensaje ni el detalle que devolvió la base.
    expect(registro).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(registro.mock.calls[0][0]))).toEqual({
      nivel: "error",
      mensaje: "No se pudo leer el emisor",
      codigo: ERROR_DE_CONEXION.code,
    });
  });

  it("sin emisor guardado, abre el formulario nuevo con el correo de la sesión", async () => {
    const html = await renderizarEmisor({ data: null, error: null });

    expect(valoresIniciales()).toEqual({
      inicial: { ...EMISOR_NUEVO, correo: CORREO_DE_LA_SESION },
    });
    expect(html).not.toContain(AVISO);
    expect(registro).not.toHaveBeenCalled();
  });

  it("con el emisor guardado, abre el formulario con sus datos", async () => {
    const html = await renderizarEmisor({ data: EMISOR, error: null });

    expect(valoresIniciales()).toEqual({ inicial: EMISOR });
    expect(html).not.toContain(AVISO);
    expect(registro).not.toHaveBeenCalled();
  });

  it("con un emisor de antes de que se pidiera la dirección, la abre vacía", async () => {
    await renderizarEmisor({
      data: { ...EMISOR, codigo_postal: null, otras_senas: null },
      error: null,
    });

    expect(valoresIniciales()).toEqual({
      inicial: { ...EMISOR, codigo_postal: "", otras_senas: "" },
    });
  });
});

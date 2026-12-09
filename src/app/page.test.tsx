import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Inicio from "./page";

// El inicio lee el emisor y cuenta los clientes y los servicios. Si una de esas
// consultas falla, no puede mostrarse como un archivo vacío: le diría a quien ya
// guardó su emisor que todavía no tiene uno y lo mandaría a crearlo de nuevo.

const EMISOR = {
  nombre: "Mariana Solís Vargas",
  tipo_identificacion: "01",
  numero_identificacion: "100000042",
  correo: "mariana@ejemplo.test",
  actividad_economica: "6201.0",
  sucursal: "001",
  terminal: "00001",
};
const CLIENTES = 7;
const SERVICIOS = 12;
const AVISO = "No se pudo cargar su archivo. Recargue la página en un momento.";
const SIN_EMISOR = [
  "Todavía no hay un emisor",
  "Crear el emisor",
  "Sin guardar",
];

/** El error que devuelve el cliente de Supabase cuando la base no contesta. */
const ERROR_DE_CONEXION = {
  code: "08006",
  details: null,
  hint: null,
  message: "Respuesta de prueba: 08006",
};

type Respuestas = {
  emisores: { data: typeof EMISOR | null; error: unknown };
  clientes: { count: number | null; error: unknown };
  servicios: { count: number | null; error: unknown };
};

const dobles = vi.hoisted(() => ({ crearClienteSupabase: vi.fn() }));

// Dobles de la sesión y de Supabase: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  crearClienteSupabase: dobles.crearClienteSupabase,
}));
// El marco de la página (pestañas y «Salir») tiene sus propias consultas y no es
// lo que se prueba acá.
vi.mock("@/componentes/pagina", () => ({
  Pagina: ({ children }: { children: ReactNode }) => children,
}));

/** Un cliente de Supabase con sesión que contesta cada consulta del inicio. */
function supabaseQueContesta(respuestas: Respuestas) {
  return {
    auth: {
      getClaims: async () => ({ data: { claims: { sub: "usuario" } } }),
    },
    from: (tabla: keyof Respuestas) => ({
      select: () =>
        tabla === "emisores"
          ? { maybeSingle: async () => respuestas.emisores }
          : Promise.resolve(respuestas[tabla]),
    }),
  };
}

/** El HTML del inicio, ya resuelto lo que espera dentro de <Suspense>. */
async function renderizarInicio(cambios: Partial<Respuestas> = {}) {
  dobles.crearClienteSupabase.mockResolvedValue(
    supabaseQueContesta({
      emisores: { data: EMISOR, error: null },
      clientes: { count: CLIENTES, error: null },
      servicios: { count: SERVICIOS, error: null },
      ...cambios,
    }),
  );
  const { prelude } = await prerender(<Inicio />);
  return new Response(prelude).text();
}

describe("inicio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each<[string, Partial<Respuestas>]>([
    ["del emisor", { emisores: { data: null, error: ERROR_DE_CONEXION } }],
    [
      "de los clientes",
      { clientes: { count: null, error: ERROR_DE_CONEXION } },
    ],
    [
      "de los servicios",
      { servicios: { count: null, error: ERROR_DE_CONEXION } },
    ],
  ])(
    "si falla la consulta %s, avisa que no se pudo cargar y no ofrece crear el emisor",
    async (_consulta, fallo) => {
      const html = await renderizarInicio(fallo);

      expect(html).toContain('role="alert"');
      expect(html).toContain(AVISO);
      for (const texto of [...SIN_EMISOR, EMISOR.nombre, "Guardados"]) {
        expect(html).not.toContain(texto);
      }
    },
  );

  it("con el emisor guardado muestra su membrete y las cifras", async () => {
    const html = await renderizarInicio();

    expect(html).toContain(EMISOR.nombre);
    expect(html).toContain("Guardados");
    expect(html).toContain(`>${CLIENTES}<`);
    expect(html).toContain(`>${SERVICIOS}<`);
    for (const texto of [AVISO, ...SIN_EMISOR]) {
      expect(html).not.toContain(texto);
    }
  });

  it("sin emisor ofrece crearlo y muestra las cifras", async () => {
    const html = await renderizarInicio({
      emisores: { data: null, error: null },
    });

    for (const texto of SIN_EMISOR) {
      expect(html).toContain(texto);
    }
    expect(html).toContain(`>${CLIENTES}<`);
    expect(html).toContain(`>${SERVICIOS}<`);
    expect(html).not.toContain(AVISO);
  });
});

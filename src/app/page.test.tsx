import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Inicio from "./page";

// El inicio lee el emisor y cuenta los clientes y los servicios. Si una de esas
// consultas falla, no puede mostrarse como un archivo vacío: le diría a quien ya
// guardó su emisor que todavía no tiene uno y lo mandaría a crearlo de nuevo.

const EMISOR = {
  nombre: "Mariana Solís Vargas",
  tipo_identificacion: "01",
  numero_identificacion: "100000042",
  correo: "mariana@ejemplo.test",
  codigo_postal: "11501" as string | null,
  otras_senas: "Calle inventada, casa 42" as string | null,
  actividad_economica: "6201.0",
  sucursal: "001",
  terminal: "00001",
};
const CLIENTES = 7;
const SERVICIOS = 12;
const FALTA_LA_DIRECCION = "Falta la dirección";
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

/** Un conteo rechazado: se pide con HEAD, así que el error llega sin cuerpo y sin código. */
const CONTEO_RECHAZADO = { count: null, error: { message: "" }, status: 403 };

/** Lo que trae cualquier consulta cuando no se pudo abrir la conexión. */
const SIN_RESPUESTA = {
  error: { ...ERROR_DE_CONEXION, code: "", message: "TypeError: fetch failed" },
  status: 0,
};

type Respuestas = {
  emisores: { data: typeof EMISOR | null; error: unknown; status?: number };
  clientes: { count: number | null; error: unknown; status?: number };
  servicios: { count: number | null; error: unknown; status?: number };
};

const dobles = vi.hoisted(() => ({ crearClienteSupabase: vi.fn() }));

// Dobles de la sesión y de Supabase: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  crearClienteSupabase: dobles.crearClienteSupabase,
}));
// El marco de la página (secciones y «Salir») tiene sus propias consultas y no es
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
  let registro: ReturnType<typeof vi.spyOn>;

  /** Las líneas que quedaron en el registro, completas. */
  function lineasDelRegistro() {
    return registro.mock.calls.map((llamada: unknown[]) =>
      JSON.parse(String(llamada[0])),
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    registro = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    registro.mockRestore();
  });

  it.each<[string, Partial<Respuestas>, string, string]>([
    [
      "del emisor",
      { emisores: { data: null, error: ERROR_DE_CONEXION } },
      "No se pudo leer el emisor",
      "08006",
    ],
    [
      "de los clientes",
      { clientes: CONTEO_RECHAZADO },
      "No se pudieron contar los clientes",
      "http-403",
    ],
    [
      "de los servicios",
      { servicios: CONTEO_RECHAZADO },
      "No se pudieron contar los servicios",
      "http-403",
    ],
  ])(
    "si falla la consulta %s, avisa que no se pudo cargar, no ofrece crear el emisor y la registra",
    async (_consulta, fallo, mensaje, codigo) => {
      const html = await renderizarInicio(fallo);

      expect(html).toContain('role="alert"');
      expect(html).toContain(AVISO);
      for (const texto of [...SIN_EMISOR, EMISOR.nombre, "Guardados"]) {
        expect(html).not.toContain(texto);
      }
      // La línea completa: ni el mensaje ni el detalle que devolvió la base.
      expect(lineasDelRegistro()).toEqual([
        { nivel: "error", mensaje, codigo },
      ]);
    },
  );

  it("si la base no contesta, registra una línea por cada lectura", async () => {
    const html = await renderizarInicio({
      emisores: { data: null, ...SIN_RESPUESTA },
      clientes: { count: null, ...SIN_RESPUESTA },
      servicios: { count: null, ...SIN_RESPUESTA },
    });

    expect(html).toContain(AVISO);
    expect(lineasDelRegistro()).toEqual(
      [
        "No se pudo leer el emisor",
        "No se pudieron contar los clientes",
        "No se pudieron contar los servicios",
      ].map((mensaje) => ({
        nivel: "error",
        mensaje,
        codigo: "sin-respuesta",
      })),
    );
  });

  it("con el emisor guardado muestra su nombre, su factura y las cifras", async () => {
    const html = await renderizarInicio();

    expect(html).toContain(EMISOR.nombre);
    expect(html).toContain("Guardados");
    expect(html).toContain(`>${CLIENTES}<`);
    expect(html).toContain(`>${SERVICIOS}<`);
    for (const texto of [AVISO, FALTA_LA_DIRECCION, ...SIN_EMISOR]) {
      expect(html).not.toContain(texto);
    }
    expect(registro).not.toHaveBeenCalled();
  });

  // Sin dirección no se emite (decisión 0020). «Guardados» le diría a la persona que con el
  // emisor ya terminó, y se enteraría al final de la primera factura.
  it.each([
    ["el código postal", { codigo_postal: null }],
    ["las otras señas", { otras_senas: null }],
  ])(
    "si al emisor le falta %s, dice que falta la dirección y no «Guardados»",
    async (_dato, cambio) => {
      const html = await renderizarInicio({
        emisores: { data: { ...EMISOR, ...cambio }, error: null },
      });

      expect(html).toContain(FALTA_LA_DIRECCION);
      expect(html).not.toContain("Guardados");
    },
  );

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
    expect(registro).not.toHaveBeenCalled();
  });
});

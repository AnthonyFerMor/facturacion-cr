import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { BusquedaEnCabys, CodigoCabys } from "@/hacienda/api-publica";

import { buscarCabys, guardarServicio } from "./acciones";
import type { ValoresDelServicio } from "./esquema";

// La acción le pasa a la API pública de Hacienda lo que escribe la persona, y
// Hacienda bloquea la IP diez minutos si se pasa el límite de solicitudes. Por eso
// solo busca, y solo para quien tiene sesión, un texto de 3 a 100 caracteres.

const dobles = vi.hoisted(() => {
  const select = vi.fn();
  const eq = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));
  const insert = vi.fn();
  const from = vi.fn(() => ({ insert, update }));
  return {
    clienteConSesion: vi.fn(),
    buscarEnCabys: vi.fn(),
    from,
    insert,
    update,
    eq,
    select,
  };
});

// Dobles de la sesión, de Supabase y de Hacienda: las pruebas no tocan la base
// ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
vi.mock("@/hacienda/api-publica", () => ({
  buscarEnCabys: dobles.buscarEnCabys,
}));
// Fuera de una solicitud de Next, revalidatePath falla.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// redirect sigue cortando la acción con su error; el doble anota a dónde manda.
vi.mock(import("next/navigation"), async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, redirect: vi.fn(original.redirect) };
});

/** Un código CAByS inventado de 13 dígitos que empieza con `primerDigito`. */
function codigo(primerDigito: number, orden: number): CodigoCabys {
  return {
    codigo: `${primerDigito}${String(orden).padStart(12, "0")}`,
    descripcion: `Código ${primerDigito}-${orden}`,
  };
}

function hacienda(resultados: CodigoCabys[]) {
  dobles.buscarEnCabys.mockResolvedValue({ ok: true, resultados });
}

const SIN_RESULTADOS = { ok: true, resultados: [], total: 0 };

describe("buscarCabys", () => {
  beforeEach(() => {
    dobles.clienteConSesion.mockReset().mockResolvedValue({
      supabase: {},
      usuario: "usuario-de-prueba",
    });
    dobles.buscarEnCabys.mockReset();
    hacienda([codigo(8, 1)]);
  });

  it.each([
    ["2 caracteres", "ab"],
    ["2 caracteres entre espacios", "   ab   "],
    ["101 caracteres", "x".repeat(101)],
  ])(
    "con %s devuelve la lista vacía sin buscar en Hacienda",
    async (_caso, texto) => {
      expect(await buscarCabys(texto)).toEqual(SIN_RESULTADOS);
      expect(dobles.buscarEnCabys).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["3 caracteres", "abc", "abc"],
    ["100 caracteres", "x".repeat(100), "x".repeat(100)],
    ["100 caracteres entre espacios", ` ${"x".repeat(100)} `, "x".repeat(100)],
  ])(
    "con %s busca en Hacienda sin los espacios",
    async (_caso, texto, enviado) => {
      await buscarCabys(texto);

      expect(dobles.buscarEnCabys).toHaveBeenCalledExactlyOnceWith(enviado);
    },
  );

  // Desde el primer dígito se sabe que un código de bien no se puede guardar en un
  // servicio: pedirlo gastaría una consulta del límite de Hacienda.
  it.each([0, 1, 2, 3, 4])(
    "con los 13 dígitos de un código que empieza con %i no busca en Hacienda",
    async (digito) => {
      const deBien = codigo(digito, 1).codigo;

      expect(await buscarCabys(` ${deBien} `)).toEqual(SIN_RESULTADOS);
      expect(dobles.buscarEnCabys).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["los 13 dígitos de un servicio", "8313100000100"],
    ["palabras que empiezan con un dígito de bien", "4 horas de soporte"],
  ])("con %s busca en Hacienda", async (_caso, texto) => {
    await buscarCabys(texto);

    expect(dobles.buscarEnCabys).toHaveBeenCalledExactlyOnceWith(texto);
  });

  // Los códigos de bienes no se pueden guardar en un servicio (decisión 0013).
  it("deja fuera los códigos de bienes, los que empiezan con 0 a 4", async () => {
    const porPrimerDigito = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((digito) =>
      codigo(digito, 1),
    );
    hacienda(porPrimerDigito);

    expect(await buscarCabys("software")).toEqual({
      ok: true,
      resultados: porPrimerDigito.slice(5),
      total: 5,
    });
  });

  it("devuelve los primeros 10 servicios y en el total cuenta todos", async () => {
    const servicios = Array.from({ length: 12 }, (_, orden) =>
      codigo(8, orden),
    );
    hacienda([codigo(4, 1), ...servicios, codigo(2, 1)]);

    expect(await buscarCabys("software")).toEqual({
      ok: true,
      resultados: servicios.slice(0, 10),
      total: 12,
    });
  });

  it("si Hacienda no contesta, devuelve esa respuesta", async () => {
    const sinRespuesta: BusquedaEnCabys = {
      ok: false,
      motivo: "sin-respuesta",
    };
    dobles.buscarEnCabys.mockResolvedValue(sinRespuesta);

    expect(await buscarCabys("software")).toEqual(sinRespuesta);
  });

  it("sin sesión manda a entrar y no busca en Hacienda", async () => {
    dobles.clienteConSesion.mockImplementation(async () => redirect("/entrar"));

    await expect(buscarCabys("software")).rejects.toThrow("NEXT_REDIRECT");
    expect(dobles.buscarEnCabys).not.toHaveBeenCalled();
  });
});

// Las políticas RLS deciden qué servicios puede crear y cambiar cada persona, y la
// base contesta con códigos de Postgres que la persona no entiende. La acción los
// convierte en mensajes, y con datos que no pasan la revisión no llega a la base.

const ID = "3f1c2a4e-8b7d-4e2f-9a6b-1c2d3e4f5a6b";
const SERVICIO: ValoresDelServicio = {
  codigo_cabys: "8314300000000",
  descripcion_cabys: "Servicios de diseño y desarrollo de software originales",
  detalle: "Desarrollo de software",
  unidad_medida: "h",
  precio_unitario: "45,50",
  moneda: "USD",
};
/** El servicio como lo deja la revisión: el precio, como número. */
const SERVICIO_REVISADO = { ...SERVICIO, precio_unitario: 45.5 };
const AVISO_SIN_EMISOR =
  "Antes de guardar un servicio, complete los datos del emisor.";
const MENSAJE_GENERAL =
  "No se pudo guardar el servicio. Intente de nuevo en un momento.";
const YA_NO_EXISTE =
  "Ese servicio ya no existe. Vuelva a la lista de servicios.";

function guardar(
  id: string | null,
  cambios: Partial<ValoresDelServicio> = {},
): ReturnType<typeof guardarServicio> {
  const datos = new FormData();
  for (const [campo, valor] of Object.entries({ ...SERVICIO, ...cambios })) {
    datos.set(campo, valor);
  }
  return guardarServicio(id, {}, datos);
}

/** El error de un código de Postgres, como lo manda PostgREST y lo pasa su cliente. */
function errorDePostgres(codigo: string) {
  return {
    code: codigo,
    details: null,
    hint: null,
    message: `Respuesta de prueba: ${codigo}`,
  };
}

describe("guardarServicio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dobles.clienteConSesion.mockResolvedValue({
      supabase: { from: dobles.from },
      usuario: "usuario-de-prueba",
    });
    dobles.insert.mockResolvedValue({ error: null });
    dobles.select.mockResolvedValue({ data: [{ id: ID }], error: null });
    // El error que no se reconoce va al log; qué se escribe ahí no se prueba acá.
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["crear", null],
    ["cambiar", ID],
  ])(
    "al %s con datos que no pasan la revisión devuelve los errores por campo sin pedir la sesión",
    async (_caso, id) => {
      expect(
        await guardar(id, { codigo_cabys: "4321000000000", detalle: "" }),
      ).toEqual({
        errores: {
          codigo_cabys: expect.any(String),
          detalle: expect.any(String),
        },
      });
      expect(dobles.clienteConSesion).not.toHaveBeenCalled();
      expect(dobles.from).not.toHaveBeenCalled();
    },
  );

  it("crea el servicio, revalida la lista y manda a ella", async () => {
    await expect(guardar(null)).rejects.toThrow("NEXT_REDIRECT");

    expect(dobles.from).toHaveBeenCalledExactlyOnceWith("servicios");
    expect(dobles.insert).toHaveBeenCalledExactlyOnceWith(SERVICIO_REVISADO);
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(
      "/servicios",
      "layout",
    );
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/servicios");
  });

  // La política de insert solo frena a quien todavía no tiene emisor.
  it("al crear sin emisor (42501) pide completar los datos del emisor", async () => {
    dobles.insert.mockResolvedValue({ error: errorDePostgres("42501") });

    expect(await guardar(null)).toEqual({ error: AVISO_SIN_EMISOR });
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each(["23514", "08006"])(
    "al crear con el código %s devuelve el mensaje general",
    async (codigo) => {
      dobles.insert.mockResolvedValue({ error: errorDePostgres(codigo) });

      expect(await guardar(null)).toEqual({ error: MENSAJE_GENERAL });
      expect(redirect).not.toHaveBeenCalled();
    },
  );

  it("cambia el servicio de ese id, revalida la lista y manda a ella", async () => {
    await expect(guardar(ID)).rejects.toThrow("NEXT_REDIRECT");

    expect(dobles.from).toHaveBeenCalledExactlyOnceWith("servicios");
    expect(dobles.update).toHaveBeenCalledExactlyOnceWith(SERVICIO_REVISADO);
    expect(dobles.eq).toHaveBeenCalledExactlyOnceWith("id", ID);
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(
      "/servicios",
      "layout",
    );
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/servicios");
  });

  it.each([
    ["vacío", ""],
    ["un número", "123"],
    ["un texto cualquiera", "' OR 1=1 --"],
  ])(
    "con un id %s responde que ya no existe sin llamar a update",
    async (_caso, id) => {
      expect(await guardar(id)).toEqual({ error: YA_NO_EXISTE });
      expect(dobles.update).not.toHaveBeenCalled();
    },
  );

  // Las políticas RLS esconden los servicios de otro emisor: el cambio no los
  // encuentra, igual que a uno borrado.
  it("si el cambio no devuelve filas, responde que ya no existe", async () => {
    dobles.select.mockResolvedValue({ data: [], error: null });

    expect(await guardar(ID)).toEqual({ error: YA_NO_EXISTE });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("si el cambio falla, devuelve el mensaje general", async () => {
    dobles.select.mockResolvedValue({
      data: null,
      error: errorDePostgres("08006"),
    });

    expect(await guardar(ID)).toEqual({ error: MENSAJE_GENERAL });
    expect(redirect).not.toHaveBeenCalled();
  });
});

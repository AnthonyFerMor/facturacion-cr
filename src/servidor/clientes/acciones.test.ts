import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { guardarCliente } from "./acciones";
import type { ValoresDelCliente } from "./esquema";

// Las políticas RLS deciden qué clientes puede crear y cambiar cada persona, y la
// base contesta con códigos de Postgres que la persona no entiende. La acción los
// convierte en mensajes, y con datos que no pasan la revisión no llega a la base.

const ID = "3f1c2a4e-8b7d-4e2f-9a6b-1c2d3e4f5a6b";
const VALIDO: ValoresDelCliente = {
  nombre: "Estudio Boreal Ejemplo GmbH",
  tipo_identificacion: "05",
  numero_identificacion: "DE000000017",
  correo: "pagos@estudio-boreal.test",
  otras_senas: "Musterstrasse 12, 10115 Berlín, Alemania",
};
const AVISO_SIN_EMISOR =
  "Antes de guardar un cliente, complete los datos del emisor.";
const MENSAJE_GENERAL =
  "No se pudo guardar el cliente. Intente de nuevo en un momento.";
const YA_NO_EXISTE = "Ese cliente ya no existe. Vuelva a la lista de clientes.";

const dobles = vi.hoisted(() => {
  const select = vi.fn();
  const eq = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));
  const insert = vi.fn();
  const from = vi.fn(() => ({ insert, update }));
  return { clienteConSesion: vi.fn(), from, insert, update, eq, select };
});

// Dobles de la sesión y de Supabase: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
// Fuera de una solicitud de Next, revalidatePath falla.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// redirect sigue cortando la acción con su error; el doble anota a dónde manda.
vi.mock(import("next/navigation"), async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, redirect: vi.fn(original.redirect) };
});

function guardar(
  id: string | null,
  cambios: Partial<ValoresDelCliente> = {},
): ReturnType<typeof guardarCliente> {
  const datos = new FormData();
  for (const [campo, valor] of Object.entries({ ...VALIDO, ...cambios })) {
    datos.set(campo, valor);
  }
  return guardarCliente(id, {}, datos);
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

describe("guardarCliente", () => {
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
      expect(await guardar(id, { nombre: "AB", correo: "pagos" })).toEqual({
        errores: { nombre: expect.any(String), correo: expect.any(String) },
      });
      expect(dobles.clienteConSesion).not.toHaveBeenCalled();
      expect(dobles.from).not.toHaveBeenCalled();
    },
  );

  it("crea el cliente, revalida la lista y manda a ella", async () => {
    await expect(guardar(null)).rejects.toThrow("NEXT_REDIRECT");

    expect(dobles.from).toHaveBeenCalledExactlyOnceWith("clientes");
    expect(dobles.insert).toHaveBeenCalledExactlyOnceWith(VALIDO);
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(
      "/clientes",
      "layout",
    );
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/clientes");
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

  it("cambia el cliente de ese id, revalida la lista y manda a ella", async () => {
    await expect(guardar(ID)).rejects.toThrow("NEXT_REDIRECT");

    expect(dobles.from).toHaveBeenCalledExactlyOnceWith("clientes");
    expect(dobles.update).toHaveBeenCalledExactlyOnceWith(VALIDO);
    expect(dobles.eq).toHaveBeenCalledExactlyOnceWith("id", ID);
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(
      "/clientes",
      "layout",
    );
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/clientes");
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

  // Las políticas RLS esconden los clientes de otro emisor: el cambio no los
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

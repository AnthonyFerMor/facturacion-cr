import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConsultaDeActividades } from "@/hacienda/api-publica";

import { buscarActividades, guardarEmisor } from "./acciones";
import type { ValoresDelEmisor } from "./esquema";

// La acción le pasa a la API pública de Hacienda lo que escribe la persona, y
// Hacienda bloquea la IP diez minutos si se pasa el límite de solicitudes. Por eso
// solo consulta, y solo a quien tiene sesión, un número con el formato de su tipo.

const dobles = vi.hoisted(() => {
  const upsert = vi.fn();
  const from = vi.fn(() => ({ upsert }));
  return {
    clienteConSesion: vi.fn(),
    consultarActividades: vi.fn(),
    from,
    upsert,
  };
});

// Dobles de la sesión, de Supabase y de Hacienda: las pruebas no tocan la base
// ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
vi.mock("@/hacienda/api-publica", () => ({
  consultarActividades: dobles.consultarActividades,
}));
// Fuera de una solicitud de Next, revalidatePath falla.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const RESPUESTA_DE_HACIENDA: ConsultaDeActividades = {
  ok: true,
  nombre: "MARIANA SOLIS VARGAS",
  actividades: [
    { codigo: "6201.0", descripcion: "Programación", principal: true },
  ],
};

describe("buscarActividades", () => {
  beforeEach(() => {
    dobles.clienteConSesion.mockReset().mockResolvedValue({
      supabase: {},
      usuario: "usuario-de-prueba",
    });
    dobles.consultarActividades
      .mockReset()
      .mockResolvedValue(RESPUESTA_DE_HACIENDA);
  });

  it.each([
    ["cédula física con 8 dígitos", "01", "12345678"],
    ["cédula física con cero al inicio", "01", "012345678"],
    ["cédula jurídica con 11 dígitos", "02", "12345678901"],
    ["un texto cualquiera", "01", "' OR 1=1 --"],
    ["un tipo que no existe", "09", "123456789"],
  ])(
    "con %s responde no inscrita sin consultar a Hacienda",
    async (_caso, tipo, numero) => {
      expect(await buscarActividades(tipo, numero)).toEqual({
        ok: false,
        motivo: "no-inscrita",
      });
      expect(dobles.consultarActividades).not.toHaveBeenCalled();
    },
  );

  it("con un número válido devuelve lo que contesta Hacienda", async () => {
    const consulta = await buscarActividades("01", "112345678");

    expect(dobles.consultarActividades).toHaveBeenCalledExactlyOnceWith(
      "112345678",
    );
    expect(consulta).toBe(RESPUESTA_DE_HACIENDA);
  });

  it("sin sesión manda a entrar y no consulta a Hacienda", async () => {
    dobles.clienteConSesion.mockImplementation(async () => redirect("/entrar"));

    await expect(buscarActividades("01", "112345678")).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(dobles.consultarActividades).not.toHaveBeenCalled();
  });
});

// Cada persona tiene un solo emisor, el de su sesión: guardar lo crea o lo
// reemplaza. La base contesta con códigos de Postgres que la persona no entiende,
// y la acción los convierte en mensajes.

const USUARIO = "usuario-de-la-sesion";
const EMISOR: ValoresDelEmisor = {
  tipo_identificacion: "01",
  numero_identificacion: "100000042",
  nombre: "Mariana Solís Vargas",
  correo: "mariana@ejemplo.test",
  codigo_postal: "11501",
  otras_senas: "Calle inventada, casa 42",
  actividad_economica: "6201.0",
  sucursal: "001",
  terminal: "00001",
  ambiente: "simulado",
};
const MENSAJE_GENERAL =
  "No se pudo guardar el emisor. Intente de nuevo en un momento.";

function guardar(
  campos: Record<string, string>,
): ReturnType<typeof guardarEmisor> {
  const datos = new FormData();
  for (const [campo, valor] of Object.entries(campos)) {
    datos.set(campo, valor);
  }
  return guardarEmisor({}, datos);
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

describe("guardarEmisor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dobles.clienteConSesion.mockResolvedValue({
      supabase: { from: dobles.from },
      usuario: USUARIO,
    });
    dobles.upsert.mockResolvedValue({ error: null });
    // El error que no se reconoce va al log; qué se escribe ahí no se prueba acá.
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it("con datos que no pasan la revisión devuelve los errores por campo sin pedir la sesión", async () => {
    expect(await guardar({ ...EMISOR, nombre: "Ana", sucursal: "1" })).toEqual({
      errores: { nombre: expect.any(String), sucursal: expect.any(String) },
    });
    expect(dobles.clienteConSesion).not.toHaveBeenCalled();
    expect(dobles.from).not.toHaveBeenCalled();
  });

  it("guarda el emisor del usuario de la sesión, nuevo o ya creado", async () => {
    expect(await guardar(EMISOR)).toEqual({ guardado: true });

    expect(dobles.from).toHaveBeenCalledExactlyOnceWith("emisores");
    expect(dobles.upsert).toHaveBeenCalledExactlyOnceWith(
      { usuario_id: USUARIO, ...EMISOR },
      { onConflict: "usuario_id" },
    );
  });

  // El inicio, la factura y el modo de la barra muestran al emisor. Sin esto, el navegador
  // enseña las pantallas ya visitadas y sigue diciendo «Falta la dirección».
  it("al guardar vuelve a pedir las pantallas que lo muestran", async () => {
    await guardar(EMISOR);
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/", "layout");

    vi.mocked(revalidatePath).mockClear();
    dobles.upsert.mockResolvedValue({ error: errorDePostgres("08006") });
    await guardar(EMISOR);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("guarda el ambiente elegido", async () => {
    expect(await guardar({ ...EMISOR, ambiente: "pruebas" })).toEqual({
      guardado: true,
    });

    expect(dobles.upsert).toHaveBeenCalledExactlyOnceWith(
      { usuario_id: USUARIO, ...EMISOR, ambiente: "pruebas" },
      { onConflict: "usuario_id" },
    );
  });

  // La lista no deja elegir otro, pero a la acción la puede llamar cualquiera.
  it("con un ambiente que no existe marca el error en ese campo y no guarda", async () => {
    expect(await guardar({ ...EMISOR, ambiente: "produccion" })).toEqual({
      errores: { ambiente: "Elija un ambiente de la lista" },
    });
    expect(dobles.upsert).not.toHaveBeenCalled();
  });

  // Con otro usuario_id, la persona escribiría sobre el emisor de otra cuenta.
  it("guarda con el usuario de la sesión aunque el formulario traiga otro usuario_id", async () => {
    await guardar({ ...EMISOR, usuario_id: "usuario-de-otra-persona" });

    expect(dobles.upsert).toHaveBeenCalledExactlyOnceWith(
      { usuario_id: USUARIO, ...EMISOR },
      { onConflict: "usuario_id" },
    );
  });

  // Lo único que puede repetirse es la identificación, que ya es de otro emisor.
  it("con una identificación repetida (23505) marca el error en ese campo", async () => {
    dobles.upsert.mockResolvedValue({ error: errorDePostgres("23505") });

    expect(await guardar(EMISOR)).toEqual({
      errores: {
        numero_identificacion: "Esa identificación ya es de otro emisor",
      },
    });
  });

  it.each(["42501", "08006"])(
    "con el código %s devuelve el mensaje general",
    async (codigo) => {
      dobles.upsert.mockResolvedValue({ error: errorDePostgres(codigo) });

      expect(await guardar(EMISOR)).toEqual({ error: MENSAJE_GENERAL });
    },
  );
});

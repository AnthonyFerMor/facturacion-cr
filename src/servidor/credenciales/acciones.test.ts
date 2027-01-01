import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { guardarCredenciales, probarConexion } from "./acciones";

// Con estas credenciales se firma a nombre del emisor. La acción solo guarda para el
// emisor que devuelve la sesión, solo una llave que se abre con su PIN, y nunca
// devuelve al navegador ni escribe en el registro el PIN, la contraseña o la llave.

const dobles = vi.hoisted(() => {
  // entorno.ts exige estas dos variables al cargarse, y cifradas.ts lo importa.
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54721");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "clave-publica-inventada");
  const maybeSingle = vi.fn();
  const select = vi.fn(() => ({ maybeSingle }));
  const from = vi.fn(() => ({ select }));
  return {
    clienteConSesion: vi.fn(),
    from,
    select,
    maybeSingle,
    revisarLlave: vi.fn(),
    guardarCifradas: vi.fn(),
    abrirUsuario: vi.fn(),
    probar: vi.fn(),
  };
});

vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
vi.mock("@/hacienda/llave", () => ({ revisarLlave: dobles.revisarLlave }));
vi.mock(import("./cifradas"), async (importOriginal) => ({
  ...(await importOriginal()),
  guardarCifradas: dobles.guardarCifradas,
  abrirUsuario: dobles.abrirUsuario,
}));
vi.mock("@/hacienda/pasarela-sdk", () => ({
  crearPasarelaSdk: () => ({ probarConexion: dobles.probar }),
}));

const EMISOR = {
  id: "6f1c2a4e-3b7d-4c8e-9a10-2b3c4d5e6f70",
  ambiente: "simulado",
};
const PIN = "4821";
const CONTRASENA = "contraseña inventada";
const BYTES_DE_LA_LLAVE = new Uint8Array([0x30, 0x82, 0x0a, 0x01, 0xff]);
const VENCE_EN = new Date("2028-03-01T12:00:00Z");
const SIN_ESTADO = {};

function formulario(cambios: Record<string, string> = {}) {
  const datos = new FormData();
  datos.set("usuario", " cpf-01-0000-0000@ejemplo.test ");
  datos.set("contrasena", CONTRASENA);
  datos.set("llave", new File([BYTES_DE_LA_LLAVE], "llave.p12"));
  datos.set("pin", PIN);
  datos.set("ambiente", EMISOR.ambiente);
  for (const [campo, valor] of Object.entries(cambios)) {
    datos.set(campo, valor);
  }
  return datos;
}

describe("guardarCredenciales", () => {
  let registro: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    dobles.clienteConSesion.mockReset().mockResolvedValue({
      supabase: { from: dobles.from },
      usuario: "usuario-de-prueba",
    });
    dobles.maybeSingle
      .mockReset()
      .mockResolvedValue({ data: EMISOR, error: null });
    dobles.revisarLlave
      .mockReset()
      .mockResolvedValue({ ok: true, venceEn: VENCE_EN });
    dobles.guardarCifradas.mockReset().mockResolvedValue({ ok: true });
    registro = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    registro.mockRestore();
  });

  it("guarda para el emisor de la sesión los cuatro datos y el vencimiento", async () => {
    const estado = await guardarCredenciales(SIN_ESTADO, formulario());

    expect(estado).toEqual({ guardada: { venceEn: VENCE_EN.toISOString() } });
    expect(dobles.from).toHaveBeenCalledWith("emisores");
    expect(dobles.guardarCifradas).toHaveBeenCalledTimes(1);
    const [emisor, credenciales] = dobles.guardarCifradas.mock.calls[0];
    expect(emisor).toEqual(EMISOR);
    expect(credenciales).toEqual({
      usuario: "cpf-01-0000-0000@ejemplo.test",
      contrasena: CONTRASENA,
      llave: Buffer.from(BYTES_DE_LA_LLAVE),
      pin: PIN,
      certificadoVenceEn: VENCE_EN,
    });
  });

  it("revisa la misma llave que guarda, con el PIN del formulario", async () => {
    await guardarCredenciales(SIN_ESTADO, formulario());

    expect(dobles.revisarLlave).toHaveBeenCalledWith(
      Buffer.from(BYTES_DE_LA_LLAVE),
      PIN,
    );
  });

  it("lo que vuelve al navegador no trae el PIN, la contraseña ni la llave", async () => {
    const estado = await guardarCredenciales(SIN_ESTADO, formulario());

    const visible = JSON.stringify(estado);
    expect(visible).not.toContain(PIN);
    expect(visible).not.toContain(CONTRASENA);
    expect(visible).not.toContain(
      Buffer.from(BYTES_DE_LA_LLAVE).toString("base64"),
    );
  });

  it("sin emisor no abre la llave ni guarda nada", async () => {
    dobles.maybeSingle.mockResolvedValue({ data: null, error: null });

    const estado = await guardarCredenciales(SIN_ESTADO, formulario());

    expect(estado.error).toBe(
      "Antes de cargar las credenciales, complete los datos del emisor.",
    );
    expect(dobles.revisarLlave).not.toHaveBeenCalled();
    expect(dobles.guardarCifradas).not.toHaveBeenCalled();
  });

  it("con datos que no pasan el esquema no lee el emisor ni guarda", async () => {
    const estado = await guardarCredenciales(
      SIN_ESTADO,
      formulario({ pin: "12" }),
    );

    expect(estado.errores?.pin).toBe("El PIN son 4 dígitos");
    expect(dobles.from).not.toHaveBeenCalled();
    expect(dobles.guardarCifradas).not.toHaveBeenCalled();
  });

  it("una llave que no abre con su PIN no se guarda", async () => {
    dobles.revisarLlave.mockResolvedValue({ ok: false, motivo: "pin" });

    const estado = await guardarCredenciales(SIN_ESTADO, formulario());

    expect(estado).toEqual({
      errores: { pin: "El PIN no abre esta llave. Revise el PIN o el archivo" },
    });
    expect(dobles.guardarCifradas).not.toHaveBeenCalled();
  });

  // Guardar reemplaza las credenciales que ya tenga ese ambiente: si la pantalla
  // decía otro, se perderían las que la persona no quería tocar.
  it.each([
    ["cambió con la pantalla abierta", "pruebas", "simulado"],
    ["no viene en el formulario", "simulado", ""],
  ])(
    "si el ambiente %s, no abre la llave ni guarda",
    async (_, guardado, enPantalla) => {
      dobles.maybeSingle.mockResolvedValue({
        data: { ...EMISOR, ambiente: guardado },
        error: null,
      });

      const estado = await guardarCredenciales(
        SIN_ESTADO,
        formulario({ ambiente: enPantalla }),
      );

      expect(estado.error).toContain("El ambiente del emisor cambió");
      expect(dobles.revisarLlave).not.toHaveBeenCalled();
      expect(dobles.guardarCifradas).not.toHaveBeenCalled();
    },
  );

  it("guarda para el ambiente de pruebas si es el del emisor", async () => {
    const enPruebas = { ...EMISOR, ambiente: "pruebas" };
    dobles.maybeSingle.mockResolvedValue({ data: enPruebas, error: null });

    await guardarCredenciales(
      SIN_ESTADO,
      formulario({ ambiente: enPruebas.ambiente }),
    );

    expect(dobles.guardarCifradas.mock.calls[0]?.[0]).toEqual(enPruebas);
  });

  it("un emisor con un ambiente desconocido no se guarda", async () => {
    dobles.maybeSingle.mockResolvedValue({
      data: { ...EMISOR, ambiente: "produccion" },
      error: null,
    });

    const estado = await guardarCredenciales(SIN_ESTADO, formulario());

    expect(estado.error).toBe(
      "No se pudieron guardar las credenciales. Intente de nuevo.",
    );
    expect(dobles.guardarCifradas).not.toHaveBeenCalled();
  });

  describe("cuando guardar falla", () => {
    it.each([
      [
        "la base rechaza la fila",
        () =>
          dobles.guardarCifradas.mockResolvedValue({
            ok: false,
            codigo: "42501",
          }),
        "42501",
      ],
      [
        "falta la llave maestra",
        () =>
          dobles.guardarCifradas.mockRejectedValue(
            new Error("Falta la variable de entorno LLAVE_MAESTRA_V1."),
          ),
        "configuracion",
      ],
    ])(
      "si %s, da un mensaje general y registra solo el código",
      async (_, preparar, codigo) => {
        preparar();

        const estado = await guardarCredenciales(SIN_ESTADO, formulario());

        expect(estado).toEqual({
          error: "No se pudieron guardar las credenciales. Intente de nuevo.",
        });
        expect(registro).toHaveBeenCalledTimes(1);
        const linea = String(registro.mock.calls[0][0]);
        expect(JSON.parse(linea)).toMatchObject({ codigo, nivel: "error" });
        expect(linea).not.toContain(PIN);
        expect(linea).not.toContain(CONTRASENA);
        expect(linea).not.toContain("LLAVE_MAESTRA");
      },
    );
  });
});

// La respuesta tiene que decir la verdad: «aceptó» solo si Hacienda aceptó.
describe("probarConexion", () => {
  const emisor = (ambiente: string) => {
    dobles.maybeSingle.mockResolvedValue({
      data: { id: EMISOR.id, ambiente },
      error: null,
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    dobles.clienteConSesion.mockResolvedValue({
      supabase: { from: dobles.from },
    });
    dobles.abrirUsuario.mockResolvedValue({
      usuario: "usuario inventado",
      contrasena: CONTRASENA,
    });
  });

  it.each([
    [{ ok: true }, "ok", "aceptó"],
    [{ ok: false, motivo: "credenciales-rechazadas" }, "mal", "rechazó"],
    [{ ok: false, motivo: "sin-respuesta" }, "espera", "no respondió"],
  ])("con %o contesta en tono «%s»", async (resultado, tono, texto) => {
    emisor("pruebas");
    dobles.probar.mockResolvedValue(resultado);

    const { respuesta } = await probarConexion();
    expect(respuesta).toMatchObject({ tono });
    expect(respuesta?.texto).toContain(texto);
    expect(respuesta?.texto).not.toContain(CONTRASENA);
  });

  it("en el modo simulado no abre las credenciales ni dice que sirven", async () => {
    emisor("simulado");

    const { respuesta } = await probarConexion();
    expect(respuesta).toMatchObject({ tono: "neutro" });
    expect(respuesta?.texto).toContain("no se comprueban");
    expect(dobles.abrirUsuario).not.toHaveBeenCalled();
  });

  it("sin credenciales cargadas, lo dice", async () => {
    emisor("pruebas");
    dobles.abrirUsuario.mockResolvedValue(null);

    expect((await probarConexion()).respuesta?.texto).toContain(
      "Todavía no cargó",
    );
    expect(dobles.probar).not.toHaveBeenCalled();
  });
});

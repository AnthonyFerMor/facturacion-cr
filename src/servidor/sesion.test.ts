import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { type EstadoEntrar, pedirEnlace } from "./sesion";

// La pantalla de entrada no puede decir qué correos tienen cuenta: si Supabase
// contesta que el correo no tiene cuenta, se responde igual que con un envío bueno.
// Tampoco muestra los códigos de error de Supabase.

const CORREO = "persona@ejemplo.test";
const ESTADO_INICIAL: EstadoEntrar = { paso: "formulario", correo: "" };
const AVISO_DE_LIMITE =
  "Ya se pidió un enlace hace poco. Espere un minuto y vuelva a intentar.";
const MENSAJE_GENERICO =
  "No se pudo enviar el enlace. Intente de nuevo en un momento.";

const dobles = vi.hoisted(() => ({
  crearClienteSupabase: vi.fn(),
  signInWithOtp: vi.fn(),
}));

// Un doble del cliente de Supabase: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  crearClienteSupabase: dobles.crearClienteSupabase,
}));

function pedir(correo: string): Promise<EstadoEntrar> {
  const datos = new FormData();
  datos.set("correo", correo);
  return pedirEnlace(ESTADO_INICIAL, datos);
}

function supabaseResponde(error: Error | null) {
  dobles.signInWithOtp.mockResolvedValue({
    data: { user: null, session: null },
    error,
  });
}

/** El error con que Supabase Auth contesta un código, como lo arma su cliente. */
function errorDeSupabase(codigo: string): AuthApiError {
  return new AuthApiError(`Respuesta de prueba: ${codigo}`, 400, codigo);
}

describe("pedirEnlace", () => {
  beforeEach(() => {
    dobles.signInWithOtp.mockReset();
    dobles.crearClienteSupabase
      .mockReset()
      .mockResolvedValue({ auth: { signInWithOtp: dobles.signInWithOtp } });
    supabaseResponde(null);
    // El error que no se reconoce va al log; qué se escribe ahí no se prueba acá.
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["vacío", ""],
    ["sin arroba", "persona.ejemplo.test"],
    ["sin dominio", "persona@"],
  ])(
    "con un correo %s devuelve el error del campo sin llamar a Supabase",
    async (_caso, escrito) => {
      expect(await pedir(escrito)).toEqual({
        paso: "formulario",
        correo: escrito,
        error: "Escriba un correo válido, como nombre@ejemplo.com",
      });
      expect(dobles.crearClienteSupabase).not.toHaveBeenCalled();
    },
  );

  it("con un correo válido pide el enlace sin los espacios y lo da por enviado", async () => {
    expect(await pedir(`  ${CORREO}  `)).toEqual({
      paso: "enviado",
      correo: CORREO,
    });
    expect(dobles.signInWithOtp).toHaveBeenCalledExactlyOnceWith({
      email: CORREO,
    });
  });

  it.each(["otp_disabled", "signup_disabled"])(
    "con %s, que dice que el correo no tiene cuenta, devuelve lo mismo que un envío sin error",
    async (codigo) => {
      const conEnvio = await pedir(CORREO);
      supabaseResponde(errorDeSupabase(codigo));

      expect(await pedir(CORREO)).toEqual(conEnvio);
    },
  );

  it.each(["over_email_send_rate_limit", "over_request_rate_limit"])(
    "con %s devuelve el aviso de esperar un minuto",
    async (codigo) => {
      supabaseResponde(errorDeSupabase(codigo));

      expect(await pedir(CORREO)).toEqual({
        paso: "formulario",
        correo: CORREO,
        error: AVISO_DE_LIMITE,
      });
    },
  );

  it.each([
    ["un código que no se reconoce", errorDeSupabase("unexpected_failure")],
    ["un error de red sin código", new AuthRetryableFetchError("caída", 503)],
  ])("con %s devuelve el mensaje genérico", async (_caso, error) => {
    supabaseResponde(error);

    expect(await pedir(CORREO)).toEqual({
      paso: "formulario",
      correo: CORREO,
      error: MENSAJE_GENERICO,
    });
  });
});

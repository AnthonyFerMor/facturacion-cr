import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { type EstadoEntrar, pedirEnlace, salir } from "./sesion";

// La pantalla de entrada no puede decir qué correos tienen cuenta: si Supabase
// contesta que el correo no tiene cuenta, se responde igual que con un envío bueno.
// Tampoco muestra los códigos de error de Supabase.

const CORREO = "persona@ejemplo.test";
const ESTADO_INICIAL: EstadoEntrar = { paso: "formulario", correo: "" };
const AVISO_DE_LIMITE =
  "Ya se pidió un enlace hace poco. Espere un minuto y vuelva a intentar.";
const MENSAJE_GENERICO =
  "No se pudo enviar el enlace. Intente de nuevo en un momento.";

const SUPABASE_URL = vi.hoisted(() => "http://127.0.0.1:54721");

const dobles = vi.hoisted(() => {
  // entorno.ts exige estas dos variables al cargarse, y las pruebas de salir usan
  // el cliente de verdad, que lo importa.
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "clave-publica-inventada");
  return {
    cookies: vi.fn(),
    crearClienteSupabase: vi.fn(),
    signInWithOtp: vi.fn(),
  };
});

// Un doble del cliente de Supabase: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  crearClienteSupabase: dobles.crearClienteSupabase,
}));
// Fuera de una solicitud de Next, cookies() y connection() fallan.
vi.mock("next/headers", () => ({ cookies: dobles.cookies }));
vi.mock(import("next/server"), async (importOriginal) => ({
  ...(await importOriginal()),
  connection: async () => {},
}));
// redirect sigue cortando la acción con su error; el doble anota a dónde manda.
vi.mock(import("next/navigation"), async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, redirect: vi.fn(original.redirect) };
});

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

// Quien aprieta «Salir» llega a /entrar y da la sesión por cerrada. Si la cookie
// quedara, el próximo que abra la app en ese navegador entraría con su cuenta.
// Estas pruebas usan el cliente de @supabase/ssr de verdad; lo único falso son las
// cookies del navegador y la red.

const COOKIE_DE_SESION = "sb-127-auth-token";
const LOGOUT_GLOBAL = `${SUPABASE_URL}/auth/v1/logout?scope=global`;
const UNA_HORA_EN_SEGUNDOS = 3600;

/** Una sesión vigente, como la guarda @supabase/ssr en su cookie. */
function cookieDeSesion(): string {
  const sesion = {
    access_token: "token-de-acceso-inventado",
    refresh_token: "token-de-renovacion-inventado",
    token_type: "bearer",
    expires_in: UNA_HORA_EN_SEGUNDOS,
    expires_at: Math.floor(Date.now() / 1000) + UNA_HORA_EN_SEGUNDOS,
    user: { id: "usuario-de-prueba", aud: "authenticated" },
  };
  return `base64-${Buffer.from(JSON.stringify(sesion)).toString("base64url")}`;
}

/**
 * Las cookies de un navegador para cookies() de Next. Una cookie que llega con
 * maxAge 0 se borra, como hace el navegador.
 */
function navegadorConSesion(): Map<string, string> {
  const guardadas = new Map([[COOKIE_DE_SESION, cookieDeSesion()]]);
  dobles.cookies.mockResolvedValue({
    getAll: () => [...guardadas].map(([name, value]) => ({ name, value })),
    set(name: string, value: string, opciones?: { maxAge?: number }) {
      if (opciones?.maxAge === 0) {
        guardadas.delete(name);
      } else {
        guardadas.set(name, value);
      }
    },
  });
  return guardadas;
}

/** Lo que contesta Supabase Auth a cada solicitud; la red de verdad no se toca. */
function authContesta(respuesta: () => Promise<Response>) {
  const fetchFalso = vi.fn<typeof fetch>(respuesta);
  vi.stubGlobal("fetch", fetchFalso);
  return fetchFalso;
}

describe("salir", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const real = await vi.importActual<
      typeof import("@/servidor/supabase/cliente")
    >("@/servidor/supabase/cliente");
    dobles.crearClienteSupabase
      .mockReset()
      .mockImplementation(real.crearClienteSupabase);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("con Auth contestando revoca la sesión en todos los dispositivos, borra la cookie y manda a /entrar", async () => {
    const guardadas = navegadorConSesion();
    const fetchFalso = authContesta(
      async () => new Response(null, { status: 204 }),
    );

    await expect(salir()).rejects.toThrow("NEXT_REDIRECT");

    expect(fetchFalso).toHaveBeenCalledOnce();
    expect(fetchFalso.mock.calls[0][0]).toBe(LOGOUT_GLOBAL);
    expect(guardadas.has(COOKIE_DE_SESION)).toBe(false);
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/entrar");
  });

  it.each([
    [
      "la red caída",
      async (): Promise<Response> => {
        throw new TypeError("fetch failed");
      },
    ],
    [
      "un error 500",
      async () =>
        Response.json(
          { code: 500, msg: "Respuesta de prueba" },
          { status: 500 },
        ),
    ],
  ])(
    "con %s en Auth igual borra la cookie y manda a /entrar",
    async (_caso, respuesta) => {
      const guardadas = navegadorConSesion();
      const fetchFalso = authContesta(respuesta);

      await expect(salir()).rejects.toThrow("NEXT_REDIRECT");

      expect(fetchFalso.mock.calls[0][0]).toBe(LOGOUT_GLOBAL);
      expect(guardadas.has(COOKIE_DE_SESION)).toBe(false);
      expect(redirect).toHaveBeenCalledExactlyOnceWith("/entrar");
    },
  );
});

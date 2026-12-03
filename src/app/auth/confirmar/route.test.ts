import { AuthApiError } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

// El enlace del correo trae un token de un solo uso. Solo un token que Supabase
// acepta abre la sesión; cualquier otro enlace vuelve a la entrada con un aviso.

const ORIGEN = "http://localhost:3000";
const TOKEN = "token-hash-de-prueba";
const A_LA_APP = `${ORIGEN}/`;
const A_LA_ENTRADA = `${ORIGEN}/entrar?error=enlace`;

const dobles = vi.hoisted(() => ({ verifyOtp: vi.fn() }));

// Un doble del cliente de Supabase: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  crearClienteSupabase: async () => ({
    auth: { verifyOtp: dobles.verifyOtp },
  }),
}));

function solicitud(parametros: Record<string, string>): NextRequest {
  const url = new URL("/auth/confirmar", ORIGEN);
  for (const [nombre, valor] of Object.entries(parametros)) {
    url.searchParams.set(nombre, valor);
  }
  return new NextRequest(url);
}

function supabaseResponde(error: Error | null) {
  dobles.verifyOtp.mockResolvedValue({
    data: { user: null, session: null },
    error,
  });
}

describe("GET /auth/confirmar", () => {
  beforeEach(() => {
    dobles.verifyOtp.mockReset();
    supabaseResponde(null);
  });

  it("con un token que Supabase acepta abre la sesión y manda a /", async () => {
    const respuesta = await GET(
      solicitud({ token_hash: TOKEN, type: "email" }),
    );

    expect(dobles.verifyOtp).toHaveBeenCalledExactlyOnceWith({
      type: "email",
      token_hash: TOKEN,
    });
    expect(respuesta.status).toBe(307);
    expect(respuesta.headers.get("location")).toBe(A_LA_APP);
  });

  it("con un token que Supabase rechaza manda a /entrar?error=enlace", async () => {
    supabaseResponde(
      new AuthApiError("Token has expired or is invalid", 403, "otp_expired"),
    );

    const respuesta = await GET(
      solicitud({ token_hash: TOKEN, type: "email" }),
    );

    expect(dobles.verifyOtp).toHaveBeenCalledOnce();
    expect(respuesta.headers.get("location")).toBe(A_LA_ENTRADA);
  });

  it.each([
    ["sin token_hash", { type: "email" }],
    ["sin type", { token_hash: TOKEN }],
    ["con type=magiclink", { token_hash: TOKEN, type: "magiclink" }],
    ["con type=recovery", { token_hash: TOKEN, type: "recovery" }],
  ])(
    "%s manda a /entrar?error=enlace sin llamar a Supabase",
    async (_caso, parametros) => {
      const respuesta = await GET(solicitud(parametros));

      expect(dobles.verifyOtp).not.toHaveBeenCalled();
      expect(respuesta.status).toBe(307);
      expect(respuesta.headers.get("location")).toBe(A_LA_ENTRADA);
    },
  );
});

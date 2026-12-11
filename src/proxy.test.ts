import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { proxy } from "./proxy";

// El proxy es la puerta de toda la app: decide qué rutas piden sesión. Si deja pasar
// una ruta que debía pedirla, quien no entró ve datos de otra persona.

const ORIGEN = "http://localhost:3000";
const CLAIMS = { sub: "usuario-de-prueba" };

const dobles = vi.hoisted(() => {
  // entorno.ts exige estas dos variables al cargarse, y el proxy lo importa.
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54721");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "clave-publica-inventada");
  return { getClaims: vi.fn() };
});

// Un doble del cliente de Supabase: las pruebas no tocan la base ni la red.
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getClaims: dobles.getClaims } }),
}));

function sinSesion() {
  dobles.getClaims.mockResolvedValue({ data: null, error: null });
}

function conSesion() {
  dobles.getClaims.mockResolvedValue({
    data: { claims: CLAIMS },
    error: null,
  });
}

function solicitud(
  ruta: string,
  opciones?: ConstructorParameters<typeof NextRequest>[1],
): NextRequest {
  return new NextRequest(new URL(ruta, ORIGEN), opciones);
}

/** NextResponse.next() marca así la respuesta que deja seguir a la pantalla. */
function pasa(respuesta: Response): boolean {
  return (
    respuesta.headers.get("x-middleware-next") === "1" &&
    respuesta.headers.get("location") === null
  );
}

describe("proxy", () => {
  beforeEach(() => {
    dobles.getClaims.mockReset();
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("sin sesión manda /clientes a /entrar y no conserva la query", async () => {
    sinSesion();

    const respuesta = await proxy(solicitud("/clientes?pagina=2&orden=nombre"));

    expect(respuesta.status).toBe(307);
    expect(respuesta.headers.get("location")).toBe(`${ORIGEN}/entrar`);
  });

  it.each([
    "/entrar",
    "/auth/confirmar",
    "/api/trabajos/procesar",
    "/robots.txt",
  ])("sin sesión deja pasar la ruta pública %s", async (ruta) => {
    sinSesion();

    expect(pasa(await proxy(solicitud(ruta)))).toBe(true);
  });

  // Si la comparación fuera por prefijo, estas rutas pasarían sin sesión.
  it.each(["/entrar-x", "/api/trabajos/procesar/otro"])(
    "sin sesión manda a /entrar la ruta %s, que solo empieza igual que una pública",
    async (ruta) => {
      sinSesion();

      const respuesta = await proxy(solicitud(ruta));

      expect(respuesta.status).toBe(307);
      expect(respuesta.headers.get("location")).toBe(`${ORIGEN}/entrar`);
    },
  );

  // La acción comprueba la sesión y su redirección sí llega al navegador. Con la del
  // proxy, la persona termina en la pantalla de error en vez de en /entrar.
  it("sin sesión deja pasar la llamada a una acción del servidor", async () => {
    sinSesion();

    const respuesta = await proxy(
      solicitud("/servicios/nuevo", {
        method: "POST",
        headers: { "next-action": "id-de-prueba" },
      }),
    );

    expect(pasa(respuesta)).toBe(true);
  });

  // El encabezado solo no alcanza: con él en un GET, Next.js mostraría la pantalla.
  it.each([
    ["un GET con el encabezado de una acción", "GET", { "next-action": "x" }],
    ["un POST que no es de una acción", "POST", undefined],
  ])("sin sesión manda a /entrar %s", async (_, method, headers) => {
    sinSesion();

    const respuesta = await proxy(
      solicitud("/servicios/nuevo", { method, headers }),
    );

    expect(respuesta.status).toBe(307);
    expect(respuesta.headers.get("location")).toBe(`${ORIGEN}/entrar`);
  });

  it("con sesión deja pasar /clientes", async () => {
    conSesion();

    expect(pasa(await proxy(solicitud("/clientes")))).toBe(true);
  });
});

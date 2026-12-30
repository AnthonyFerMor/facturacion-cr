import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Cola, Trabajo } from "@/servidor/trabajos/procesador";

import { POST } from "./route";

// La ruta no pide sesión: lo único que la protege es el secreto. Sin él no se crea
// el cliente de servicio, que salta las políticas RLS, ni se toca la cola.

const SECRETO = "secreto-de-prueba-0123456789";
const CLIENTE_DE_SERVICIO = { doble: "cliente de servicio" };

const dobles = vi.hoisted(() => {
  // entorno.ts exige estas dos variables al cargarse, y la ruta lo importa.
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54721");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "clave-publica-inventada");
  return { crearClienteDeServicio: vi.fn(), crearCola: vi.fn() };
});

vi.mock("@/servidor/supabase/servicio", () => ({
  crearClienteDeServicio: dobles.crearClienteDeServicio,
}));
vi.mock("@/servidor/trabajos/cola", () => ({ crearCola: dobles.crearCola }));
vi.mock("@/servidor/trabajos/ejecutores", () => ({
  EJECUTORES: { prueba: async () => {} },
}));

function solicitud(encabezados: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/trabajos/procesar", {
    method: "POST",
    headers: encabezados,
  });
}

describe("POST /api/trabajos/procesar", () => {
  let cerrados: string[];

  beforeEach(() => {
    vi.stubEnv("SECRETO_TRABAJOS", SECRETO);
    const pendientes: Trabajo[] = [
      { id: "t1", tipo: "prueba", comprobanteId: null, paso: 0, intento: 1 },
    ];
    cerrados = [];
    const cola: Cola = {
      tomar: async () => pendientes.shift() ?? null,
      cerrar: async (trabajo) => {
        cerrados.push(trabajo.id);
      },
      reprogramar: async () => "pendiente",
    };
    dobles.crearClienteDeServicio
      .mockReset()
      .mockReturnValue(CLIENTE_DE_SERVICIO);
    dobles.crearCola.mockReset().mockReturnValue(cola);
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["sin el encabezado authorization", {}],
    ["con un secreto equivocado", { authorization: "Bearer no-es-el-secreto" }],
  ])(
    "responde 401 %s, sin cuerpo y sin crear el cliente de servicio",
    async (_caso, encabezados) => {
      const respuesta = await POST(solicitud(encabezados));

      expect(respuesta.status).toBe(401);
      expect(await respuesta.text()).toBe("");
      expect(dobles.crearClienteDeServicio).not.toHaveBeenCalled();
      expect(dobles.crearCola).not.toHaveBeenCalled();
      expect(cerrados).toEqual([]);
    },
  );

  it("con el secreto correcto procesa la cola y responde el resumen en JSON", async () => {
    const respuesta = await POST(
      solicitud({ authorization: `Bearer ${SECRETO}` }),
    );

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("content-type")).toContain("application/json");
    expect(await respuesta.json()).toEqual({
      hechos: 1,
      reprogramados: 0,
      fallidos: 0,
    });
    expect(dobles.crearCola).toHaveBeenCalledWith(CLIENTE_DE_SERVICIO);
    expect(cerrados).toEqual(["t1"]);
  });
});

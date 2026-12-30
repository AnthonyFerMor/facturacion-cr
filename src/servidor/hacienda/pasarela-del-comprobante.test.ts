import { beforeEach, expect, it, vi } from "vitest";

import { crearClienteDeServicio } from "../supabase/servicio";
import { abrirPasarela } from "./pasarela-del-comprobante";

// Con qué pasarela se manda cada comprobante. La del SDK va con un doble: ninguna prueba
// llama a Hacienda. El simulador y la bitácora se prueban en integracion/.

const dobles = vi.hoisted(() => {
  // entorno.ts exige estas tres variables.
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54721");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "clave-publica-inventada");
  vi.stubEnv("SUPABASE_SECRET_KEY", "clave-secreta-inventada");
  return { crearPasarelaSdk: vi.fn(), abrirUsuario: vi.fn() };
});

vi.mock("@/hacienda/pasarela-sdk", () => ({
  crearPasarelaSdk: dobles.crearPasarelaSdk,
}));
vi.mock("../credenciales/cifradas", () => ({
  abrirUsuario: dobles.abrirUsuario,
}));

const CREDENCIALES = { usuario: "u-inventado", contrasena: "c-inventada" };
const comprobante = { id: "c1", emisor_id: "e1" };

beforeEach(() => {
  dobles.crearPasarelaSdk.mockReset();
  dobles.abrirUsuario.mockReset().mockResolvedValue(CREDENCIALES);
});

// Un comprobante simulado que llegara a Hacienda sería una factura que nadie emitió.
it("un comprobante simulado va al simulador y ni se abren las credenciales", async () => {
  const pasarela = await abrirPasarela(crearClienteDeServicio(), {
    ...comprobante,
    ambiente: "simulado",
  });

  expect(pasarela).not.toBeNull();
  expect(dobles.abrirUsuario).not.toHaveBeenCalled();
  expect(dobles.crearPasarelaSdk).not.toHaveBeenCalled();
});

it("uno del ambiente de pruebas va a Hacienda, con las credenciales de su emisor", async () => {
  await abrirPasarela(crearClienteDeServicio(), {
    ...comprobante,
    ambiente: "pruebas",
  });

  expect(dobles.abrirUsuario).toHaveBeenCalledExactlyOnceWith({
    id: "e1",
    ambiente: "pruebas",
  });
  expect(dobles.crearPasarelaSdk).toHaveBeenCalledExactlyOnceWith(CREDENCIALES);
});

it("sin credenciales cargadas no hay pasarela", async () => {
  dobles.abrirUsuario.mockResolvedValue(null);

  expect(
    await abrirPasarela(crearClienteDeServicio(), {
      ...comprobante,
      ambiente: "pruebas",
    }),
  ).toBeNull();
  expect(dobles.crearPasarelaSdk).not.toHaveBeenCalled();
});

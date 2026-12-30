import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { procesarAlTerminar } from "./procesar-cola";

// Quien emite no espera a Hacienda: el procesador corre después de la respuesta.

const dobles = vi.hoisted(() => {
  // entorno.ts exige estas dos variables al cargarse.
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54721");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "clave-publica-inventada");
  return { after: vi.fn(), tomar: vi.fn() };
});

vi.mock("next/server", () => ({ after: dobles.after }));
vi.mock("../supabase/servicio", () => ({ crearClienteDeServicio: () => ({}) }));
vi.mock("./cola", () => ({ crearCola: () => ({ tomar: dobles.tomar }) }));

const salidaDeErrores = vi.spyOn(console, "error");

/** Corre lo que quedó para después de la respuesta, como hace Next.js. */
const terminarLaRespuesta = () => dobles.after.mock.calls[0][0]();

beforeEach(() => {
  dobles.after.mockReset();
  dobles.tomar.mockReset().mockResolvedValue(null);
  salidaDeErrores.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

it("procesa la cola cuando ya salió la respuesta, y no antes", async () => {
  procesarAlTerminar();
  expect(dobles.tomar).not.toHaveBeenCalled();

  await terminarLaRespuesta();
  expect(dobles.tomar).toHaveBeenCalledOnce();
});

// El comprobante ya está emitido y su trabajo sigue en la cola: lo retoma pg_cron.
it("si la cola no responde lo registra, sin tocar lo que hizo la acción", async () => {
  dobles.tomar.mockRejectedValue(new Error("texto-del-error"));
  procesarAlTerminar();

  await terminarLaRespuesta();

  expect(
    salidaDeErrores.mock.calls.map(([linea]) => JSON.parse(linea)),
  ).toEqual([
    {
      nivel: "error",
      mensaje: "No se pudo procesar la cola al terminar una acción",
    },
  ]);
});

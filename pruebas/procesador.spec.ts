import { expect, test } from "@playwright/test";

// El procesador de trabajos es la única ruta de la app que no pide sesión y hace
// trabajo del servidor. Lo que la protege es su secreto.
process.loadEnvFile(".env.local");
const RUTA = "/api/trabajos/procesar";

test("sin el secreto, el procesador responde 401 y no procesa nada", async ({
  request,
}) => {
  const sinEncabezado = await request.post(RUTA, { maxRedirects: 0 });
  expect(sinEncabezado.status()).toBe(401);

  const conOtroSecreto = await request.post(RUTA, {
    headers: { Authorization: "Bearer no-es-el-secreto" },
    maxRedirects: 0,
  });
  expect(conOtroSecreto.status()).toBe(401);
});

test("con el secreto, el procesador corre y responde su resumen", async ({
  request,
}) => {
  const respuesta = await request.post(RUTA, {
    headers: { Authorization: `Bearer ${process.env.SECRETO_TRABAJOS}` },
  });

  expect(respuesta.status()).toBe(200);
  expect(await respuesta.json()).toEqual({
    hechos: expect.any(Number),
    reprogramados: expect.any(Number),
    fallidos: expect.any(Number),
  });
});

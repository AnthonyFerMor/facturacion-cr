import { expect, test } from "@playwright/test";

import { entrar } from "./apoyo";

const RUTA = "/api/pdf/prueba";

// La prueba de Vitest arma el PDF desde el código fuente. Esta comprueba que también sale
// de la app compilada, donde la librería y la fuente se cargan por otro camino.
test("con sesión, la app compilada responde el PDF de prueba", async ({
  page: pagina,
}) => {
  await entrar(pagina, `pdf-${Date.now()}@ejemplo.test`);

  const respuesta = await pagina.request.get(RUTA, { maxRedirects: 0 });

  expect(respuesta.status()).toBe(200);
  expect(respuesta.headers()["content-type"]).toBe("application/pdf");
  expect((await respuesta.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("sin sesión, el PDF de prueba manda a entrar", async ({
  request: solicitud,
}) => {
  const respuesta = await solicitud.get(RUTA, { maxRedirects: 0 });

  expect(respuesta.status()).toBe(307);
  expect(respuesta.headers()["location"]).toMatch(/\/entrar$/);
});

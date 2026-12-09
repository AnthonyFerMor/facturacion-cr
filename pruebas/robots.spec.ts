import { expect, test } from "@playwright/test";

// Si el proxy pidiera sesión para robots.txt, el buscador recibiría la pantalla de
// entrada en vez de las reglas, y podría indexar las direcciones de la app.
test("robots.txt responde sin sesión y no deja indexar ninguna pantalla", async ({
  request: solicitud,
}) => {
  const respuesta = await solicitud.get("/robots.txt", { maxRedirects: 0 });

  expect(respuesta.status()).toBe(200);
  const lineas = (await respuesta.text()).split("\n");
  expect(lineas).toContain("User-Agent: *");
  expect(lineas).toContain("Disallow: /");
});

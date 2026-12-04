import { expect, test } from "@playwright/test";

import { entrar, revisarAxe, tabHasta } from "./apoyo";

// Sin sesión, el proxy manda a /entrar: la página 404 la ve quien ya entró.
const DIRECCION_QUE_NO_EXISTE = "/esta-pantalla-no-existe";

test("una dirección que no existe responde 404 con su página en español", async ({
  page: pagina,
}) => {
  await entrar(pagina, `no-encontrada-${Date.now()}@ejemplo.test`);

  const respuesta = await pagina.goto(DIRECCION_QUE_NO_EXISTE);

  expect(respuesta?.status()).toBe(404);
  await expect(pagina).toHaveTitle("Página no encontrada · Facturación CR");
  await expect(
    pagina.getByRole("heading", { level: 1, name: "Esa página no existe" }),
  ).toBeVisible();
  await revisarAxe(pagina);

  await tabHasta(pagina, pagina.getByRole("link", { name: "Ir al inicio" }));
  await pagina.keyboard.press("Enter");
  await expect(pagina).toHaveURL("/");
});

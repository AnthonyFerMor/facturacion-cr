import { expect, test, type Response } from "@playwright/test";

import { entrar } from "./apoyo";

// Los valores van escritos acá y no se leen de next.config.ts: si alguien quita uno
// de la configuración, la prueba tiene que fallar.
const ENCABEZADOS_ESPERADOS = {
  "content-security-policy": "frame-ancestors 'none'",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
};

async function revisarEncabezados(respuesta: Response | null) {
  if (!respuesta) {
    throw new Error("La navegación no devolvió respuesta");
  }
  const encabezados = await respuesta.allHeaders();
  for (const [nombre, valor] of Object.entries(ENCABEZADOS_ESPERADOS)) {
    expect(encabezados[nombre], nombre).toBe(valor);
  }
}

test("la pantalla de entrada no se deja cargar en un iframe ni adivinar su tipo", async ({
  page: pagina,
}) => {
  const respuesta = await pagina.goto("/entrar");

  expect(respuesta?.status()).toBe(200);
  await revisarEncabezados(respuesta);
});

test("una pantalla con sesión lleva los mismos encabezados", async ({
  page: pagina,
}) => {
  const correo = `encabezados-${Date.now()}@ejemplo.test`;
  await entrar(pagina, correo);

  const respuesta = await pagina.goto("/");

  // Sin sesión, / manda a /entrar y la prueba miraría la pantalla equivocada.
  expect(respuesta?.status()).toBe(200);
  expect(respuesta?.request().redirectedFrom()).toBeNull();
  await expect(pagina).toHaveURL("/");
  // La barra muestra la cuenta de la sesión.
  await expect(
    pagina.getByRole("banner").getByText(correo, { exact: true }),
  ).toBeVisible();
  await revisarEncabezados(respuesta);
});

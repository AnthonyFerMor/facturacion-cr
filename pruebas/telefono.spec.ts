import { expect, type Page, test } from "@playwright/test";

import { entrar, revisarAxe } from "./apoyo";

const TELEFONO = { width: 390, height: 844 };

// En un teléfono, una tabla ancha puede dejar el precio fuera de la pantalla sin que nada
// lo avise. Cada dato tiene que verse sin desplazar nada de lado.
async function nadaQuedaAfuera(pagina: Page) {
  const ancho = await pagina.evaluate(
    () => document.documentElement.scrollWidth,
  );
  expect(ancho).toBeLessThanOrEqual(TELEFONO.width);

  const celdas = await pagina.getByRole("cell").all();
  expect(celdas.length).toBeGreaterThan(0);
  for (const celda of celdas) {
    const caja = await celda.boundingBox();
    expect(caja).not.toBeNull();
    expect((caja?.x ?? 0) + (caja?.width ?? 0)).toBeLessThanOrEqual(
      TELEFONO.width,
    );
  }
}

test.use({ viewport: TELEFONO });

test("en un teléfono se ven todos los datos de las listas y se cambia de sección", async ({
  page: pagina,
}) => {
  await entrar(pagina, "mariana@ejemplo.test");
  await revisarAxe(pagina);

  await pagina
    .getByRole("navigation", { name: "Secciones" })
    .getByRole("link", { name: "Servicios" })
    .click();
  await expect(pagina).toHaveURL("/servicios");
  const servicio = pagina.getByRole("row", { name: /^Desarrollo de software/ });
  await expect(servicio).toContainText("8314300000000");
  await expect(servicio).toContainText(/USD\s45,00/);
  await nadaQuedaAfuera(pagina);
  await revisarAxe(pagina);

  await pagina.goto("/clientes");
  await expect(
    pagina.getByRole("row", { name: /Northfield Ejemplo LLC/ }),
  ).toContainText("pagos@northfield-ejemplo.test");
  await nadaQuedaAfuera(pagina);
  await revisarAxe(pagina);

  await pagina.goto("/emisor");
  await expect(
    pagina.getByRole("button", { name: "Guardar emisor" }),
  ).toBeVisible();
  await revisarAxe(pagina);
});

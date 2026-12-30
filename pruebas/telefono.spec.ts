import { expect, type Page, test } from "@playwright/test";

import { entrar, revisarAxe } from "./apoyo";

const TELEFONO = { width: 390, height: 844 };

async function sinDesborde(pagina: Page) {
  const ancho = await pagina.evaluate(
    () => document.documentElement.scrollWidth,
  );
  expect(ancho).toBeLessThanOrEqual(TELEFONO.width);
}

// En un teléfono, una tabla ancha puede dejar el precio fuera de la pantalla sin que nada
// lo avise. Cada dato tiene que verse sin desplazar nada de lado.
async function nadaQuedaAfuera(pagina: Page) {
  await sinDesborde(pagina);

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

test("en un teléfono se llena y se revisa una factura sin que nada quede afuera", async ({
  page: pagina,
}) => {
  await entrar(pagina, "mariana@ejemplo.test");
  await pagina
    .getByRole("navigation", { name: "Secciones" })
    .getByRole("link", { name: "Facturas" })
    .click();
  await pagina.getByRole("link", { name: "Nueva factura" }).click();
  await pagina
    .getByLabel("A quién le factura")
    .selectOption("Estudio Boreal Ejemplo GmbH");
  const linea = pagina.getByRole("group", { name: "Línea 1" });
  await linea.getByLabel("Servicio").selectOption("Desarrollo de software");
  // Con los avisos a la vista, que es lo más alto y ancho que se pone una línea.
  await linea.getByLabel("Cantidad").fill("1,250");
  await linea.getByLabel("Precio en USD").fill("1,200");
  await expect(linea.getByText("Se va a guardar como")).toHaveCount(2);
  await sinDesborde(pagina);
  await revisarAxe(pagina);

  await pagina.getByRole("button", { name: "Revisar y emitir" }).click();
  await expect(
    pagina.getByRole("heading", { name: "Revise antes de emitir" }),
  ).toBeVisible();
  await sinDesborde(pagina);
  await revisarAxe(pagina);

  // 1,25 × 1,20 = 1,50. Se borra para dejar la base como estaba.
  await pagina.goto("/facturas");
  const fila = pagina
    .getByRole("row", { name: /Estudio Boreal Ejemplo GmbH/ })
    .first();
  await expect(fila).toContainText(/USD\s1,50/);
  await nadaQuedaAfuera(pagina);
  await revisarAxe(pagina);
  await fila.getByRole("link").click();
  await pagina.getByRole("link", { name: "Volver a editar" }).first().click();
  await pagina.getByRole("button", { name: "Borrar este borrador" }).click();
  await pagina.getByRole("button", { name: "Sí, borrarlo" }).click();
  await expect(pagina).toHaveURL("/facturas");
});

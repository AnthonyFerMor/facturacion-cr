import { expect, test, type Page } from "@playwright/test";

import { entrar } from "./apoyo";

// Las dos consultas a Hacienda son acciones del servidor. Si el navegador pierde la
// conexión, la acción se rechaza, y ese error no puede llevarse el formulario con lo
// que la persona escribió. La redirección a /entrar de una sesión vencida llega por
// el mismo camino y sí tiene que pasar.
const DETALLE = "Revisión de código sin conexión";
const CORREO = "sin-conexion@ejemplo.test";

/** Las acciones del servidor son los POST: las pantallas se piden con GET. */
async function cortarLasAcciones(pagina: Page) {
  await pagina.route("**/*", (ruta) =>
    ruta.request().method() === "POST" ? ruta.abort() : ruta.fallback(),
  );
}

async function buscarSoftware(pagina: Page) {
  await pagina
    .getByRole("searchbox", { name: "Buscar en el catálogo CAByS" })
    .fill("software");
}

async function consultarEmisor(pagina: Page) {
  await pagina.getByRole("button", { name: "Consultar en Hacienda" }).click();
}

test.beforeEach(async ({ page: pagina }) => {
  await entrar(pagina, "mariana@ejemplo.test");
});

test("sin conexión, las consultas a Hacienda no borran lo escrito", async ({
  page: pagina,
}) => {
  await cortarLasAcciones(pagina);

  await test.step("la búsqueda CAByS del servicio", async () => {
    await pagina.goto("/servicios/nuevo");
    const detalle = pagina.getByRole("textbox", {
      name: "Detalle",
      exact: true,
    });
    await detalle.fill(DETALLE);
    await buscarSoftware(pagina);

    await expect(
      pagina.getByText(
        "Hacienda no respondió. Escriba el código y su descripción a mano.",
      ),
    ).toBeVisible();
    await expect(detalle).toHaveValue(DETALLE);
  });

  await test.step("la consulta de actividades del emisor", async () => {
    await pagina.goto("/emisor");
    const correo = pagina.getByRole("textbox", { name: "Correo", exact: true });
    await correo.fill(CORREO);
    await consultarEmisor(pagina);

    await expect(
      pagina.getByText(
        "Hacienda no respondió. Puede escribir el código de la actividad a mano y consultar más tarde.",
      ),
    ).toBeVisible();
    await expect(correo).toHaveValue(CORREO);
  });
});

for (const { consulta, ruta, consultar } of [
  {
    consulta: "la búsqueda CAByS",
    ruta: "/servicios/nuevo",
    consultar: buscarSoftware,
  },
  {
    consulta: "la consulta de actividades",
    ruta: "/emisor",
    consultar: consultarEmisor,
  },
]) {
  test(`con la sesión vencida, ${consulta} lleva a la entrada`, async ({
    page: pagina,
    context: contexto,
  }) => {
    await pagina.goto(ruta);
    await contexto.clearCookies();
    await consultar(pagina);

    await expect(pagina).toHaveURL("/entrar");
    await expect(
      pagina.getByRole("heading", { level: 1, name: "Entrar", exact: true }),
    ).toBeVisible();
  });
}

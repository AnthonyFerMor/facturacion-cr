import { expect, test, type Response } from "@playwright/test";

import { entrar } from "./apoyo";

// Los valores van escritos acá y no se leen de next.config.ts: si alguien quita uno
// de la configuración, la prueba tiene que fallar.
const ENCABEZADOS_ESPERADOS = {
  "content-security-policy":
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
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

test("con la política puesta, se entra, se guarda el emisor y se sale", async ({
  page: pagina,
}) => {
  // Chrome avisa en la consola cada vez que la política bloquea algo.
  const bloqueos: string[] = [];
  pagina.on("console", (mensaje) => {
    if (mensaje.text().includes("Content Security Policy")) {
      bloqueos.push(mensaje.text());
    }
  });
  // La identificación del emisor no se repite entre emisores: va con la hora para
  // que el recorrido se pueda repetir sobre la misma base. 9 dígitos sin cero al inicio.
  const cedula = String(100_000_000 + (Date.now() % 900_000_000));

  await entrar(pagina, `emisor-${cedula}@ejemplo.test`);

  const respuesta = await pagina.goto("/emisor");
  await revisarEncabezados(respuesta);
  await pagina
    .getByRole("textbox", { name: "Número", exact: true })
    .fill(cedula);
  await pagina
    .getByRole("textbox", { name: "Nombre", exact: true })
    .fill("Recorrido de la política");
  await pagina.getByRole("textbox", { name: "Código postal" }).fill("11501");
  await pagina
    .getByRole("textbox", { name: "Otras señas" })
    .fill("Calle inventada, casa 42");
  await pagina
    .getByRole("textbox", { name: "Código de actividad" })
    .fill("6201.0");
  await pagina.getByRole("button", { name: "Guardar emisor" }).click();
  await expect(pagina.getByText("Emisor guardado")).toBeVisible();

  await pagina.getByRole("button", { name: "Salir" }).click();
  await expect(pagina).toHaveURL("/entrar");

  expect(bloqueos).toEqual([]);
});

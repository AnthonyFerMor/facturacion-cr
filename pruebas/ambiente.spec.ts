import { expect, test } from "@playwright/test";

import { entrar, revisarAxe } from "./apoyo";

// El ambiente decide si las facturas van a Hacienda y qué credenciales se usan. El
// recorrido usa un emisor propio: el de la persona de ejemplo se queda en simulado,
// que es donde otro recorrido busca sus credenciales.
test("el emisor empieza en simulado, pasa a pruebas y sigue ahí al recargar", async ({
  page: pagina,
}) => {
  // La identificación no se repite entre emisores: va con la hora para poder repetir
  // el recorrido sobre la misma base. 9 dígitos sin cero al inicio.
  const cedula = String(100_000_000 + (Date.now() % 900_000_000));
  const ambiente = pagina.getByLabel("Ambiente");
  const aviso = pagina.getByText(
    "Cada ambiente lleva sus propias credenciales",
  );

  await test.step("un emisor nuevo se guarda en simulado", async () => {
    await entrar(pagina, `ambiente-${cedula}@ejemplo.test`);
    await pagina.goto("/emisor");
    await expect(ambiente).toHaveValue("simulado");
    await pagina
      .getByRole("textbox", { name: "Número", exact: true })
      .fill(cedula);
    await pagina
      .getByRole("textbox", { name: "Nombre", exact: true })
      .fill("Recorrido del ambiente");
    await pagina.getByRole("textbox", { name: "Código postal" }).fill("11501");
    await pagina
      .getByRole("textbox", { name: "Otras señas" })
      .fill("Calle inventada, casa 42");
    await pagina
      .getByRole("textbox", { name: "Código de actividad" })
      .fill("6201.0");
    await pagina.getByRole("button", { name: "Guardar emisor" }).click();
    await expect(pagina.getByText("Emisor guardado")).toBeVisible();

    await pagina.goto("/credenciales");
    await expect(
      pagina.getByText("Modo simulado", { exact: true }),
    ).toBeVisible();
    await revisarAxe(pagina);
  });

  await test.step("al cambiar de ambiente, avisa de las credenciales", async () => {
    await pagina.goto("/emisor");
    await expect(aviso).toHaveCount(0);
    await ambiente.selectOption({ label: "Ambiente de pruebas de Hacienda" });
    await expect(aviso).toBeVisible();
    await revisarAxe(pagina);
  });

  await test.step("se guarda, y la lista no vuelve al valor anterior", async () => {
    await pagina.getByRole("button", { name: "Guardar emisor" }).click();
    await expect(pagina.getByText("Emisor guardado")).toBeVisible();
    await expect(ambiente).toHaveValue("pruebas");
  });

  await test.step("al recargar sigue en pruebas, y las credenciales también", async () => {
    await pagina.reload();
    await expect(ambiente).toHaveValue("pruebas");
    await pagina.goto("/credenciales");
    await expect(
      pagina.getByText("Ambiente de pruebas de Hacienda"),
    ).toBeVisible();
  });
});

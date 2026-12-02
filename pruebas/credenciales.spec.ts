import { expect, test } from "@playwright/test";

import { generarLlaveDePrueba } from "../scripts/generar-llave.mjs";
import { entrar, revisarAxe } from "./apoyo";

// La carga de credenciales con una llave generada en el momento: con un PIN
// equivocado se rechaza sin detalles internos, y con el suyo se abre.
const PIN = "4821";

test("la llave de prueba se rechaza con otro PIN y se abre con el suyo", async ({
  page: pagina,
}) => {
  const llave = {
    name: "prueba.p12",
    mimeType: "application/x-pkcs12",
    buffer: generarLlaveDePrueba({ pin: PIN }),
  };
  const archivo = pagina.getByLabel("Archivo de la llave");
  const pin = pagina.getByLabel("PIN");
  const guardar = pagina.getByRole("button", { name: "Guardar credenciales" });

  await test.step("entra la persona de ejemplo y abre sus credenciales", async () => {
    await entrar(pagina, "mariana@ejemplo.test");
    await pagina
      .getByRole("link", { name: "Credenciales de Hacienda" })
      .click();
    await expect(pagina).toHaveURL("/credenciales");
    await revisarAxe(pagina);
  });

  await test.step("el navegador pide los datos que faltan sin enviar nada", async () => {
    await guardar.click();
    await expect(
      pagina.getByText("Elija el archivo .p12 de la llave"),
    ).toBeVisible();
    await expect(pagina.getByText("El PIN son 4 dígitos")).toBeVisible();
    await revisarAxe(pagina);
  });

  await test.step("con un PIN equivocado, la llave no se abre", async () => {
    await pagina.getByLabel("Usuario").fill("cpf-01-0000-0000@ejemplo.test");
    await pagina.getByLabel("Contraseña").fill("contraseña inventada");
    await archivo.setInputFiles(llave);
    await pin.fill("0000");
    await guardar.click();
    await expect(
      pagina.getByText("El PIN no abre esta llave. Revise el PIN o el archivo"),
    ).toBeVisible();
  });

  await test.step("con su PIN, se abre y dice cuándo vence", async () => {
    // Al enviar, el navegador vacía el campo de archivo.
    await archivo.setInputFiles(llave);
    await pin.fill(PIN);
    const respuesta = pagina.waitForResponse(
      (r) =>
        r.request().method() === "POST" && r.url().endsWith("/credenciales"),
    );
    await guardar.click();
    await expect(
      pagina.getByText("La llave se abrió con su PIN. El certificado vence el"),
    ).toBeVisible();
    // Lo que contestó el servidor no trae de vuelta el PIN ni la contraseña.
    const cuerpo = await (await respuesta).text();
    expect(cuerpo).toContain("venceEn");
    expect(cuerpo).not.toContain(PIN);
    expect(cuerpo).not.toContain("contraseña inventada");
  });
});

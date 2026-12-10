import { expect, test } from "@playwright/test";

import { generarLlaveDePrueba } from "../scripts/generar-llave.mjs";
import { entrar, revisarAxe } from "./apoyo";

// La carga de credenciales con una llave generada en el momento: con un PIN
// equivocado se rechaza sin detalles internos, y con el suyo se guarda cifrada.
// Para mirar la base, la prueba usa la llave de servicio y la llave maestra de
// .env.local, las mismas que usa la app. Los módulos del servidor se importan
// adentro de la prueba: entorno.ts lee las variables al cargarse, y un import de
// arriba se cargaría antes que loadEnvFile.
process.loadEnvFile(".env.local");
const PIN = "4821";
const TEXTO_CIFRADO = /^v\d+\.[\w-]{16}\.[\w-]{22}\.[\w-]+$/;

test("la llave de prueba se rechaza con otro PIN y se guarda cifrada con el suyo", async ({
  page: pagina,
}) => {
  const llave = {
    name: "prueba.p12",
    mimeType: "application/x-pkcs12",
    buffer: generarLlaveDePrueba({ pin: PIN }),
  };
  const usuario = pagina.getByLabel("Usuario");
  const contrasena = pagina.getByLabel("Contraseña");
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
    // El foco va al primer campo con error, y el lector de pantalla lee el
    // error junto con el campo: no hay que volver hacia arriba a buscarlo.
    await expect(usuario).toBeFocused();
    await expect(usuario).toHaveAccessibleDescription(
      /Escriba el usuario que le dio Hacienda/,
    );
    await revisarAxe(pagina);
  });

  await test.step("sin el archivo, el foco va al campo del archivo", async () => {
    await usuario.fill("cpf-01-0000-0000@ejemplo.test");
    await contrasena.fill("contraseña inventada");
    await guardar.click();
    await expect(
      pagina.getByText("Elija el archivo .p12 de la llave"),
    ).toBeVisible();
    await expect(archivo).toBeFocused();
  });

  await test.step("con un PIN equivocado, la llave no se abre", async () => {
    await usuario.fill("cpf-01-0000-0000@ejemplo.test");
    await contrasena.fill("contraseña inventada");
    await archivo.setInputFiles(llave);
    await pin.fill("0000");
    await guardar.click();
    await expect(
      pagina.getByText("El PIN no abre esta llave. Revise el PIN o el archivo"),
    ).toBeVisible();
    // Con un error, lo escrito se queda para corregir solo lo que falló.
    await expect(usuario).toHaveValue("cpf-01-0000-0000@ejemplo.test");
    await expect(contrasena).toHaveValue("contraseña inventada");
    await expect(archivo).toHaveValue(/prueba\.p12$/);
    await expect(pin).toHaveValue("0000");
  });

  await test.step("con su PIN, se guarda y dice cuándo vence", async () => {
    // Solo se corrige el PIN: la llave elegida antes del error se envía de nuevo.
    await pin.fill(PIN);
    const respuesta = pagina.waitForResponse(
      (r) =>
        r.request().method() === "POST" && r.url().endsWith("/credenciales"),
    );
    await guardar.click();
    const guardadas = pagina.getByText(
      "Credenciales guardadas. El certificado vence el",
    );
    await expect(guardadas).toBeVisible();
    // La pantalla dice que no se vuelven a mostrar: después de guardarlas no
    // quedan escritas, y el aviso de que se guardaron sigue a la vista.
    await expect(usuario).toHaveValue("");
    await expect(contrasena).toHaveValue("");
    await expect(archivo).toHaveValue("");
    await expect(pin).toHaveValue("");
    await expect(guardadas).toBeVisible();
    // Lo que contestó el servidor no trae de vuelta el PIN ni la contraseña.
    const cuerpo = await (await respuesta).text();
    expect(cuerpo).toContain("venceEn");
    expect(cuerpo).not.toContain(PIN);
    expect(cuerpo).not.toContain("contraseña inventada");
  });

  await test.step("en la base quedan cifradas y la llave vuelve entera", async () => {
    const { descifrar } = await import("../src/servidor/cifrado");
    const { crearClienteDeServicio } =
      await import("../src/servidor/supabase/servicio");
    const supabase = crearClienteDeServicio();
    const { data: emisor } = await supabase
      .from("emisores")
      .select("id")
      .eq("correo", "mariana@ejemplo.test")
      .single();
    const { data: fila } = await supabase
      .from("credenciales_hacienda")
      .select("*")
      .eq("emisor_id", emisor!.id)
      .eq("ambiente", "simulado")
      .single();

    for (const campo of ["usuario", "contrasena", "llave", "pin"] as const) {
      expect(fila![campo], campo).toMatch(TEXTO_CIFRADO);
    }
    expect(
      descifrar(fila!.llave, {
        emisor: emisor!.id,
        ambiente: "simulado",
        campo: "llave",
      }),
    ).toEqual({ ok: true, valor: llave.buffer });
  });
});

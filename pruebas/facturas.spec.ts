import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

import { expect, type Page, test } from "@playwright/test";

import { generarLlaveDePrueba } from "../scripts/generar-llave.mjs";
import { entrar, revisarAxe, tabHasta } from "./apoyo";

// El recorrido de la etapa 3: una factura se llena, se revisa, se emite una sola vez aunque
// se apriete dos y se baja firmada. Cada prueba usa una persona propia, con sus clientes y
// sus servicios ya guardados, para poder repetirla sobre la misma base.
//
// Los módulos del servidor se importan adentro de las funciones: entorno.ts lee las
// variables al cargarse, y un import de arriba se cargaría antes que loadEnvFile.
process.loadEnvFile(".env.local");
const PIN = "4821";
const CLIENTE = "Northfield Ejemplo LLC";
const DIRECCION = {
  codigo_postal: "11501",
  otras_senas: "Calle inventada, casa 42",
};

async function base() {
  const { crearClienteDeServicio } =
    await import("../src/servidor/supabase/servicio");
  return crearClienteDeServicio();
}

/** Una cuenta con su emisor, un cliente del exterior y dos servicios en dólares. */
async function crearPersona(direccion: Partial<typeof DIRECCION> = DIRECCION) {
  const supabase = await base();
  // 9 dígitos sin cero al inicio, con la hora: la identificación no se repite.
  const cedula = String(100_000_000 + (Date.now() % 900_000_000));
  const correo = `factura-${cedula}@ejemplo.test`;
  const cuenta = await supabase.auth.admin.createUser({
    email: correo,
    email_confirm: true,
  });
  const { data: emisor } = await supabase
    .from("emisores")
    .insert({
      usuario_id: cuenta.data.user!.id,
      tipo_identificacion: "01",
      numero_identificacion: cedula,
      nombre: "Recorrido de la factura",
      correo,
      actividad_economica: "6201.0",
      ...direccion,
    })
    .select("id")
    .single();
  const emisor_id = emisor!.id;
  const clientes = await supabase.from("clientes").insert({
    emisor_id,
    numero_identificacion: "US000000042",
    nombre: CLIENTE,
    correo: "pagos@northfield-ejemplo.test",
  });
  const servicios = await supabase.from("servicios").insert([
    {
      emisor_id,
      detalle: "Desarrollo de software",
      codigo_cabys: "8314300000000",
      descripcion_cabys:
        "Servicios de diseño y desarrollo de software originales",
      unidad_medida: "h",
      precio_unitario: 45,
      moneda: "USD",
    },
    {
      emisor_id,
      detalle: "Consultoría mensual en software",
      codigo_cabys: "8313100000100",
      descripcion_cabys: "Servicios de consultoría en software",
      unidad_medida: "Sp",
      precio_unitario: 1200,
      moneda: "USD",
    },
  ]);
  expect([clientes.error, servicios.error]).toEqual([null, null]);
  return { correo, emisor: emisor_id };
}

/** Lo que dice del XML bajado un programa que no es la app. */
function verificarXml(archivo: string, llave: Buffer) {
  const salida = execFileSync(
    process.execPath,
    ["pruebas/verificar-xml.mjs", archivo],
    { input: llave, env: { ...process.env, PIN }, encoding: "utf8" },
  );
  return JSON.parse(salida);
}

/** Los comprobantes del emisor, como están en la base. */
async function comprobantesDe(emisor: string) {
  const supabase = await base();
  const { data } = await supabase
    .from("comprobantes")
    .select("id, estado, consecutivo")
    .eq("emisor_id", emisor);
  return data!;
}

const linea = (pagina: Page, numero: number) =>
  pagina.getByRole("group", { name: `Línea ${numero}` });
const titulo = (pagina: Page, texto: string) =>
  pagina.getByRole("heading", { level: 1, name: texto });

test("una factura se llena con el teclado, se revisa, se emite una sola vez y se baja firmada", async ({
  page: pagina,
  browser,
  baseURL,
}) => {
  const { correo, emisor } = await crearPersona({});
  const guardar = pagina.getByRole("button", { name: "Guardar borrador" });
  const revisar = pagina.getByRole("button", { name: "Revisar y emitir" });
  const emitir = pagina.getByRole("button", { name: "Emitir factura" });
  const llave = generarLlaveDePrueba({ pin: PIN });
  let factura = "";

  await test.step("el inicio dice que al emisor le falta la dirección", async () => {
    await entrar(pagina, correo);
    const fila = pagina.getByRole("link", { name: /Datos del emisor/ });
    await expect(fila).toContainText("Falta la dirección");
    await expect(fila).not.toContainText("Guardados");
    await revisarAxe(pagina);
  });

  await test.step("sin facturas, la lista lleva a hacer la primera", async () => {
    await pagina
      .getByRole("navigation", { name: "Secciones" })
      .getByRole("link", { name: "Facturas" })
      .click();
    await expect(
      pagina.getByRole("heading", { name: "Todavía no hay facturas" }),
    ).toBeVisible();
    await revisarAxe(pagina);

    await tabHasta(pagina, pagina.getByRole("link", { name: "Nueva factura" }));
    await pagina.keyboard.press("Enter");
    await expect(pagina).toHaveURL("/facturas/nueva");
    await expect(
      pagina.getByText("Al emisor le falta la dirección"),
    ).toBeVisible();
    await revisarAxe(pagina);
  });

  await test.step("sin llenar nada, dice qué falta y va al primer campo", async () => {
    await revisar.click();
    const cliente = pagina.getByLabel("A quién le factura");
    await expect(cliente).toBeFocused();
    await expect(cliente).toHaveAccessibleDescription(/Elija un cliente/);
    await expect(pagina.getByText("Escriba la cantidad")).toBeVisible();
    await revisarAxe(pagina);
  });

  await test.step("se llena con dos líneas, solo con el teclado", async () => {
    await pagina.keyboard.type("Northfield");
    await pagina.keyboard.press("Tab");
    await pagina.keyboard.type("Desarrollo");
    await pagina.keyboard.press("Tab");
    await pagina.keyboard.type("40");
    await tabHasta(
      pagina,
      pagina.getByRole("button", { name: "Agregar otra línea" }),
    );
    await pagina.keyboard.press("Enter");
    // El foco queda en la línea nueva: no hay que buscarla.
    await expect(linea(pagina, 2).getByLabel("Servicio")).toBeFocused();
    // Hasta antes de la tilde: Playwright manda la «í» como texto pegado, no como tecla.
    await pagina.keyboard.type("Consult");
    await pagina.keyboard.press("Tab");
    await pagina.keyboard.type("1,5");

    // El servicio pone su precio.
    await expect(linea(pagina, 1).getByLabel("Precio en USD")).toHaveValue(
      "45,00",
    );
    await expect(linea(pagina, 2).getByLabel("Precio en USD")).toHaveValue(
      "1200,00",
    );
  });

  // 40 × 45 = 1 800 y 1,5 × 1 200 = 1 800: 3 600 dólares. Por 445,67 son 1 604 412 colones.
  await test.step("los totales van en dólares, en colones y con el tipo de cambio", async () => {
    const formulario = pagina.getByRole("main").locator("form");
    await expect(formulario).toContainText(/Total\s*USD\s3\s600,00/);
    await expect(formulario).toContainText(/Equivale a ₡1\s604\s412,00/);
    await expect(formulario).toContainText(/₡445,67 por dólar\./);
  });

  await test.step("la tarifa se elige y enlaza a la norma", async () => {
    await expect(
      pagina.getByRole("combobox", { name: "Tarifa del IVA" }),
    ).toHaveValue("10");
    await expect(
      pagina.getByRole("link", { name: /Leer la norma/ }),
    ).toHaveAttribute("href", /^https:\/\/sinalevi\.go\.cr\/.*param1=32526/);
  });

  await test.step("guardar dos veces deja un solo borrador y no saca de la pantalla", async () => {
    await guardar.click();
    await expect(pagina.getByText(/^Guardado a las \d\d:\d\d$/)).toBeVisible();
    await linea(pagina, 1).getByLabel("Cantidad").fill("20");
    const respuesta = pagina.waitForResponse(
      (r) => r.request().method() === "POST",
    );
    await guardar.click();
    await respuesta;
    await expect(guardar).not.toHaveAttribute("aria-disabled", "true");
    await expect(pagina).toHaveURL("/facturas/nueva");
    await expect(linea(pagina, 1).getByLabel("Cantidad")).toHaveValue("20");
    expect(await comprobantesDe(emisor)).toHaveLength(1);
  });

  // 20 × 45 + 1 800 = 2 700.
  await test.step("el borrador está en la lista, se edita y el cambio queda", async () => {
    await pagina.goto("/facturas");
    const fila = pagina.getByRole("row", { name: new RegExp(CLIENTE) });
    await expect(fila).toContainText("Borrador");
    await expect(fila).toContainText(/USD\s2\s700,00/);
    await revisarAxe(pagina);

    await fila.getByRole("link", { name: CLIENTE }).click();
    await expect(titulo(pagina, "Revise antes de emitir")).toBeVisible();
    await pagina.getByRole("link", { name: "Volver a editar" }).first().click();
    await expect(pagina).toHaveURL(/\/editar$/);
    await expect(linea(pagina, 1).getByLabel("Cantidad")).toHaveValue("20");
    await revisarAxe(pagina);
    await linea(pagina, 1).getByLabel("Cantidad").fill("40");
    await revisar.click();
  });

  await test.step("la vista previa muestra la factura completa y no deja emitir sin dirección", async () => {
    await expect(titulo(pagina, "Revise antes de emitir")).toBeVisible();
    factura = pagina.url();
    const contenido = pagina.getByRole("main");
    for (const texto of [
      CLIENTE,
      "Desarrollo de software",
      "Consultoría mensual en software",
      /USD\s3\s600,00/,
      /₡1\s604\s412,00/,
      /₡445,67/,
      "Modo simulado",
    ]) {
      await expect(contenido).toContainText(texto);
    }
    await expect(emitir).toHaveCount(0);
    await revisarAxe(pagina);
  });

  await test.step("la dirección se completa y el aviso desaparece", async () => {
    await pagina.getByRole("link", { name: "Completar la dirección" }).click();
    await expect(pagina).toHaveURL("/emisor");
    await pagina
      .getByRole("button", { name: "Completar la dirección" })
      .click();
    await expect(pagina.getByLabel("Código postal")).toBeFocused();
    await pagina.keyboard.type(DIRECCION.codigo_postal);
    await pagina.getByLabel("Otras señas").fill(DIRECCION.otras_senas);
    await pagina.getByRole("button", { name: "Guardar emisor" }).click();
    await expect(pagina.getByText("Emisor guardado")).toBeVisible();
    await expect(
      pagina.getByRole("button", { name: "Completar la dirección" }),
    ).toHaveCount(0);
  });

  await test.step("sin llave no se emite, y dice dónde cargarla", async () => {
    await pagina.goto(factura);
    await emitir.click();
    await expect(
      pagina.getByText("Falta la llave con que se firma la factura."),
    ).toBeVisible();
    expect(await comprobantesDe(emisor)).toMatchObject([
      { estado: "borrador", consecutivo: null },
    ]);
    await revisarAxe(pagina);

    await pagina.getByRole("link", { name: "Cargar las credenciales" }).click();
    await pagina.getByLabel("Usuario").fill("cpf-01-0000-0000@ejemplo.test");
    await pagina.getByLabel("Contraseña").fill("contraseña inventada");
    await pagina.getByLabel("Archivo de la llave").setInputFiles({
      name: "prueba.p12",
      mimeType: "application/x-pkcs12",
      buffer: llave,
    });
    await pagina.getByLabel("PIN").fill(PIN);
    await pagina.getByRole("button", { name: "Guardar credenciales" }).click();
    await expect(pagina.getByText("Credenciales guardadas")).toBeVisible();
  });

  await test.step("al volver ya no dice que falta la llave, y un doble clic emite un solo comprobante", async () => {
    await pagina.goBack();
    await expect(emitir).toBeVisible();
    await expect(
      pagina.getByText("Falta la llave con que se firma la factura."),
    ).toHaveCount(0);
    await emitir.dblclick();
    await expect(titulo(pagina, "Factura emitida")).toBeVisible();
    // El foco pasa al título: un lector de pantalla anuncia que ya salió.
    await expect(titulo(pagina, "Factura emitida")).toBeFocused();

    // Solo una emitida tiene número. El estado no se mira, porque avanza solo.
    expect(await comprobantesDe(emisor)).toMatchObject([
      { consecutivo: "00100001090000000001" },
    ]);
  });

  await test.step("se ve la clave en sus seis partes y se baja el XML firmado", async () => {
    const clave = pagina
      .locator("section")
      .filter({ has: pagina.getByRole("heading", { name: "Clave" }) });
    for (const parte of [
      "país",
      "fecha",
      "emisor",
      "consecutivo",
      "situación",
      "código de seguridad",
    ]) {
      await expect(clave.getByText(parte, { exact: true })).toBeVisible();
    }
    // La línea de tiempo sale de la bitácora que escribe la base.
    await expect(
      pagina.getByRole("listitem").filter({ hasText: "Emitida, sin enviar" }),
    ).toBeVisible();
    await revisarAxe(pagina);

    const bajada = pagina.waitForEvent("download");
    await pagina
      .getByRole("link", { name: "Descargar el XML firmado" })
      .click();
    const archivo = await bajada;
    expect(archivo.suggestedFilename()).toMatch(/^506\d{47}\.xml$/);
    const ruta = await archivo.path();
    expect(await readFile(ruta, "utf8")).toContain(
      "<TotalComprobante>3600</TotalComprobante>",
    );
    expect(verificarXml(ruta, llave)).toEqual({ xsd: true, firma: true });
  });

  await test.step("la emitida no se puede editar", async () => {
    await pagina.goto(`${factura}/editar`);
    await expect(
      pagina.getByText("ya se emitió y no se puede cambiar"),
    ).toBeVisible();
    await expect(guardar).toHaveCount(0);
  });

  await test.step("otra persona no la ve ni baja su XML", async () => {
    const contexto = await browser.newContext({ baseURL });
    const otra = await contexto.newPage();
    await entrar(otra, `otra-${correo}`);
    await otra.goto(factura);
    await expect(otra.getByText("Esa factura no existe")).toBeVisible();
    const respuesta = await otra.request.get(`${factura}/xml`);
    expect(respuesta.status()).toBe(404);
    await contexto.close();
  });
});

test("un borrador se borra, después de preguntarlo", async ({
  page: pagina,
}) => {
  const { correo, emisor } = await crearPersona();
  await entrar(pagina, correo);
  await pagina.goto("/facturas/nueva");
  await pagina.getByLabel("A quién le factura").selectOption(CLIENTE);
  await linea(pagina, 1)
    .getByLabel("Servicio")
    .selectOption("Desarrollo de software");
  await linea(pagina, 1).getByLabel("Cantidad").fill("3");
  await pagina.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(pagina.getByText(/^Guardado a las/)).toBeVisible();

  const borrar = pagina.getByRole("button", { name: "Borrar este borrador" });
  const pregunta = pagina.getByRole("dialog", {
    name: "¿Borrar este borrador?",
  });
  await borrar.click();
  await expect(
    pregunta.getByRole("button", { name: "Cancelar" }),
  ).toBeFocused();
  await revisarAxe(pagina);
  await pagina.keyboard.press("Escape");
  await expect(pregunta).toBeHidden();
  expect(await comprobantesDe(emisor)).toHaveLength(1);

  await borrar.click();
  await pregunta.getByRole("button", { name: "Sí, borrarlo" }).click();
  await expect(pagina).toHaveURL("/facturas");
  await expect(
    pagina.getByRole("heading", { name: "Todavía no hay facturas" }),
  ).toBeVisible();
  expect(await comprobantesDe(emisor)).toEqual([]);
});

// «1,200» se guarda como uno con veinte. La persona lo tiene que ver mientras lo escribe, en
// el servicio y en la línea de la factura.
test("un precio escrito como miles avisa cómo se va a guardar", async ({
  page: pagina,
}) => {
  const { correo } = await crearPersona();
  await entrar(pagina, correo);
  const aviso = pagina
    .getByRole("status")
    .filter({ hasText: "Se va a guardar como" });

  await test.step("en un servicio", async () => {
    await pagina.goto("/servicios/nuevo");
    const precio = pagina.getByRole("textbox", { name: "Precio unitario" });
    await precio.fill("1,200");
    await expect(aviso).toContainText(/USD\s1,20\. Si quiso decir 1\s200/);
    await expect(precio).toHaveAccessibleDescription(/escriba 1200/);
    await revisarAxe(pagina);
    await precio.fill("1200");
    await expect(aviso).toHaveCount(0);
  });

  await test.step("en una factura", async () => {
    await pagina.goto("/facturas/nueva");
    const primera = linea(pagina, 1);
    await primera
      .getByLabel("Servicio")
      .selectOption("Consultoría mensual en software");
    await expect(aviso).toHaveCount(0);
    await primera.getByLabel("Precio en USD").fill("1.200");
    await expect(aviso).toContainText(/USD\s1,20\. Si quiso decir 1\s200/);
    await revisarAxe(pagina);
  });
});

import { expect, test } from "@playwright/test";

import { generarLlaveDePrueba } from "../scripts/generar-llave.mjs";

// El procesador de trabajos es la única ruta de la app que no pide sesión y hace
// trabajo del servidor. Lo que la protege es su secreto.
process.loadEnvFile(".env.local");
const RUTA = "/api/trabajos/procesar";
const PIN = "4821";

test("sin el secreto, el procesador responde 401 y no procesa nada", async ({
  request,
}) => {
  const sinEncabezado = await request.post(RUTA, { maxRedirects: 0 });
  expect(sinEncabezado.status()).toBe(401);

  const conOtroSecreto = await request.post(RUTA, {
    headers: { Authorization: "Bearer no-es-el-secreto" },
    maxRedirects: 0,
  });
  expect(conOtroSecreto.status()).toBe(401);
});

test("con el secreto, el procesador corre y responde su resumen", async ({
  request,
}) => {
  const respuesta = await request.post(RUTA, {
    headers: { Authorization: `Bearer ${process.env.SECRETO_TRABAJOS}` },
  });

  expect(respuesta.status()).toBe(200);
  expect(await respuesta.json()).toEqual({
    hechos: expect.any(Number),
    reprogramados: expect.any(Number),
    fallidos: expect.any(Number),
  });
});

// Las pruebas de integración corren los trabajos fuera de Next. Al empaquetar la app, el
// validador del SDK puede perder un archivo que abre al lado de su código: entonces ninguna
// factura se firma, y solo se ve acá.
test("la app compilada firma una factura y la envía", async ({ request }) => {
  // Se importan adentro porque leen las variables de entorno al cargarse.
  const { crearBorradores, crearPersona, dato, emitir } =
    await import("../integracion/apoyo");
  const { guardarCifradas } =
    await import("../src/servidor/credenciales/cifradas");
  const { crearClienteDeServicio } =
    await import("../src/servidor/supabase/servicio");
  const supabase = crearClienteDeServicio();
  const persona = await crearPersona();
  await guardarCifradas(
    { id: persona.emisorId, ambiente: "simulado" },
    {
      usuario: "usuario-inventado",
      contrasena: "contraseña inventada",
      llave: generarLlaveDePrueba({ pin: PIN }),
      pin: PIN,
      certificadoVenceEn: new Date(),
    },
  );
  const [id] = await crearBorradores(persona, 1);
  dato(await emitir(persona, id));

  await request.post(RUTA, {
    headers: { Authorization: `Bearer ${process.env.SECRETO_TRABAJOS}` },
  });

  const comprobante = dato(
    await supabase
      .from("comprobantes")
      .select("estado, mensaje")
      .eq("id", id)
      .single(),
  );
  await supabase.auth.admin.deleteUser(persona.usuarioId);
  expect(comprobante).toEqual({ estado: "enviado", mensaje: null });
});

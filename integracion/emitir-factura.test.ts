import { X509Certificate } from "node:crypto";

import { loadP12, verifySignedDocumentXml } from "@dojocoding/hacienda-sdk";
import { afterAll, beforeAll, expect, it } from "vitest";

import { diaDeCostaRica } from "@/dominio/fechas";
import { aTexto, desdeTexto } from "@/dominio/montos";
import { validarContraXsd } from "@/hacienda/xsd";
import {
  emitirBorrador,
  prepararEmision,
} from "@/servidor/comprobantes/emision";
import { leerFactura } from "@/servidor/comprobantes/factura";
import { obtenerXmlFirmado } from "@/servidor/comprobantes/xml-firmado";
import { guardarCifradas } from "@/servidor/credenciales/cifradas";
import { crearClienteDeServicio } from "@/servidor/supabase/servicio";
import { guardarManual } from "@/servidor/tipo-de-cambio/tipo-de-cambio";

import { generarLlaveDePrueba } from "../scripts/generar-llave.mjs";
import { crearPersona, dato, type Persona } from "./apoyo";

// Lo que hace la app cuando la persona aprieta «Emitir», con su sesión y contra Postgres y
// Storage de verdad: guardar el borrador, mirarlo y emitirlo.

const PIN = "4821";
const servicio = crearClienteDeServicio();
// El bucket privado que crea la migración de la firma.
const archivos = servicio.storage.from("comprobantes");

const LINEAS = [
  {
    codigo_cabys: "8314300000000",
    detalle: "Desarrollo de software",
    unidad_medida: "h",
    cantidad: "40",
    precio_unitario: "45",
    codigo_tarifa: "10",
  },
  // 1,5 × 33,33333 da 49,999995: con HALF_UP sube a 50.
  {
    codigo_cabys: "8313100000100",
    detalle: "Consultoría mensual en software",
    unidad_medida: "Sp",
    cantidad: "1.5",
    precio_unitario: "33.33333",
    codigo_tarifa: "10",
  },
];
const TOTAL = "1850.00000";

let persona: Persona;
let otra: Persona;
let certificado: string;

async function guardar(lineas = LINEAS, id?: string): Promise<string> {
  return dato(
    await persona.sesion.rpc("guardar_borrador", {
      p_cliente_id: persona.clienteId,
      p_lineas: lineas,
      p_comprobante_id: id,
    }),
  );
}

/** Lo que muestra la vista previa: los montos, el tipo de cambio y la huella. */
async function mirar(id: string) {
  const lectura = await leerFactura(persona.sesion, id);
  if (!lectura.ok || lectura.factura?.estado !== "borrador") {
    throw new Error("El borrador no se pudo leer.");
  }
  const vista = await prepararEmision(
    persona.sesion,
    lectura.factura,
    new Date(),
  );
  if (!vista.ok) {
    throw new Error(vista.falta);
  }
  return vista;
}

async function fila(id: string) {
  return dato(
    await servicio
      .from("comprobantes")
      .select("estado, consecutivo, total_comprobante::text, tipo_cambio::text")
      .eq("id", id)
      .single(),
  );
}

async function ultimoNumero(): Promise<number> {
  const { data, error } = await servicio
    .from("consecutivos")
    .select("ultimo_numero")
    .eq("emisor_id", persona.emisorId)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return data?.ultimo_numero ?? 0;
}

beforeAll(async () => {
  persona = await crearPersona();
  otra = await crearPersona();
  const hoy = diaDeCostaRica(new Date());
  const venta = desdeTexto("508.25");
  if (!hoy.ok || !venta.ok) {
    throw new Error("La fecha o el tipo de cambio de la prueba no sirven.");
  }
  // Con uno guardado, la emisión no le pregunta a Hacienda.
  expect(await guardarManual(persona.sesion, hoy.dia, venta.monto)).toEqual({
    ok: true,
  });
});

afterAll(async () => {
  // Borrar la cuenta no borra los archivos.
  const hoy = diaDeCostaRica(new Date());
  if (hoy.ok) {
    const [anio, mes] = hoy.dia.split("-");
    const carpeta = `${persona.emisorId}/simulado/${anio}/${mes}`;
    const guardados = dato(await archivos.list(carpeta));
    await archivos.remove(guardados.map(({ name }) => `${carpeta}/${name}`));
  }
  for (const { usuarioId } of [persona, otra]) {
    const { error } = await servicio.auth.admin.deleteUser(usuarioId);
    expect(error).toBeNull();
  }
});

// Un número gastado en una factura que no se puede firmar deja un hueco hasta que la persona
// cargue la llave.
it("sin una llave cargada no emite ni gasta un número", async () => {
  const id = await guardar();
  const { huella } = await mirar(id);

  expect(await emitirBorrador(persona.sesion, id, huella)).toEqual({
    ok: false,
    motivo: "sin-llave",
  });
  expect(await fila(id)).toMatchObject({ estado: "borrador" });
  expect(await ultimoNumero()).toBe(0);
});

it("con la llave cargada emite los montos que calculó el servidor, y su XML sale firmado y válido", async () => {
  const llave = generarLlaveDePrueba({ pin: PIN });
  certificado = (await loadP12(llave, PIN)).certificatePem;
  dato({
    data: await guardarCifradas(
      { id: persona.emisorId, ambiente: "simulado" },
      {
        usuario: "usuario-inventado",
        contrasena: "contraseña inventada",
        llave,
        pin: PIN,
        certificadoVenceEn: new X509Certificate(certificado).validToDate,
      },
    ),
    error: null,
  });
  const id = await guardar();
  const vista = await mirar(id);
  expect(aTexto(vista.montos.resumen.totalComprobante)).toBe(TOTAL);

  expect(await emitirBorrador(persona.sesion, id, vista.huella)).toEqual({
    ok: true,
  });

  const cambio = aTexto(vista.tipoDeCambio.venta);
  const emitida = await fila(id);
  expect(emitida).toMatchObject({
    estado: "en_cola",
    total_comprobante: TOTAL,
    tipo_cambio: cambio,
  });

  const resultado = await obtenerXmlFirmado(id);
  if (!resultado.ok) {
    throw new Error(resultado.motivo);
  }
  const { xml } = resultado.firmado;
  expect(xml).toContain(`>${emitida.consecutivo}</NumeroConsecutivo>`);
  // El XML lleva los montos sin los ceros de la derecha.
  expect(xml).toContain(
    `<TotalComprobante>${Number(TOTAL)}</TotalComprobante>`,
  );
  expect(xml).toContain(`<TipoCambio>${Number(cambio)}</TipoCambio>`);
  expect(await validarContraXsd(xml, { firmado: true })).toEqual({ ok: true });
  expect(
    await verifySignedDocumentXml(xml, {
      trustedSignerCertificates: [certificado],
    }),
  ).toMatchObject({ valid: true });
});

// La pantalla apaga el botón al primer clic, pero dos pestañas o una red lenta mandan dos.
it("un doble clic emite un solo comprobante y las dos respuestas dicen que salió", async () => {
  const id = await guardar();
  const { huella } = await mirar(id);
  const anterior = await ultimoNumero();

  expect(
    await Promise.all([
      emitirBorrador(persona.sesion, id, huella),
      emitirBorrador(persona.sesion, id, huella),
    ]),
  ).toEqual([{ ok: true }, { ok: true }]);

  expect(await ultimoNumero()).toBe(anterior + 1);
  expect(await fila(id)).toMatchObject({ estado: "en_cola" });

  // Un clic que llega tarde encuentra la factura emitida.
  expect(await emitirBorrador(persona.sesion, id, huella)).toEqual({
    ok: true,
  });
  expect(await ultimoNumero()).toBe(anterior + 1);
});

it("si el borrador cambió después de la vista previa, no emite lo que la persona no vio", async () => {
  const id = await guardar();
  const { huella } = await mirar(id);
  const anterior = await ultimoNumero();
  await guardar([{ ...LINEAS[0], cantidad: "400" }], id);

  expect(await emitirBorrador(persona.sesion, id, huella)).toEqual({
    ok: false,
    motivo: "cambio",
  });
  expect(await fila(id)).toMatchObject({ estado: "borrador" });
  expect(await ultimoNumero()).toBe(anterior);

  // Con lo que hay ahora a la vista, sí.
  const vista = await mirar(id);
  expect(await emitirBorrador(persona.sesion, id, vista.huella)).toEqual({
    ok: true,
  });
  expect(await fila(id)).toMatchObject({ total_comprobante: "18000.00000" });
});

it("la sesión de otra persona no emite un borrador ajeno", async () => {
  const id = await guardar();
  const { huella } = await mirar(id);

  expect(await emitirBorrador(otra.sesion, id, huella)).toEqual({
    ok: false,
    motivo: "no-existe",
  });
  expect(await fila(id)).toMatchObject({ estado: "borrador" });
});

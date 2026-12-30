import { X509Certificate } from "node:crypto";

import { loadP12, verifySignedDocumentXml } from "@dojocoding/hacienda-sdk";
import { afterAll, beforeAll, expect, it } from "vitest";

import { BUCKET_DE_COMPROBANTES } from "@/servidor/comprobantes/archivos";
import { obtenerXmlFirmado } from "@/servidor/comprobantes/xml-firmado";
import { guardarCifradas } from "@/servidor/credenciales/cifradas";
import { crearClienteDeServicio } from "@/servidor/supabase/servicio";

import { generarLlaveDePrueba } from "../scripts/generar-llave.mjs";
import {
  aceptar,
  anular,
  crearBorradores,
  crearPersona,
  dato,
  emitir,
  type Persona,
} from "./apoyo";

// El XML firmado contra Postgres y Storage de verdad, con una llave cifrada en la base.
// Una vez guardado tiene que ser siempre el mismo: es el que recibe Hacienda.

const PIN = "4821";
const servicio = crearClienteDeServicio();
const archivos = servicio.storage.from(BUCKET_DE_COMPROBANTES);

// A esta hora ya es enero en UTC, y en Costa Rica todavía es diciembre.
const EMISION = new Date("2027-01-01T03:00:00Z");

let persona: Persona;
let certificado: string;

async function emitirUno(): Promise<string> {
  const [id] = await crearBorradores(persona, 1);
  dato(await emitir(persona, id, { emision: EMISION }));
  return id;
}

async function firmado(id: string) {
  const resultado = await obtenerXmlFirmado(id);
  if (!resultado.ok) {
    throw new Error(resultado.motivo);
  }
  return resultado.firmado;
}

async function claveGuardada(id: string) {
  const { clave } = dato(
    await servicio.from("comprobantes").select("clave").eq("id", id).single(),
  );
  return clave;
}

const rutaDe = (clave: string) =>
  `${persona.emisorId}/simulado/2026/12/${clave}.xml`;

const contenidoDe = async (clave: string) =>
  dato(await archivos.download(rutaDe(clave))).text();

beforeAll(async () => {
  persona = await crearPersona();
});

afterAll(async () => {
  // Borrar la cuenta no borra los archivos.
  const carpeta = `${persona.emisorId}/simulado/2026/12`;
  const guardados = dato(await archivos.list(carpeta));
  await archivos.remove(guardados.map(({ name }) => `${carpeta}/${name}`));
  const { error } = await servicio.auth.admin.deleteUser(persona.usuarioId);
  expect(error).toBeNull();
});

it("sin una llave cargada no guarda nada, ni la clave", async () => {
  const id = await emitirUno();

  expect(await obtenerXmlFirmado(id)).toEqual({
    ok: false,
    motivo: "sin-llave",
  });
  expect(await claveGuardada(id)).toBeNull();
});

it("un borrador no se firma", async () => {
  const [id] = await crearBorradores(persona, 1);

  await expect(obtenerXmlFirmado(id)).rejects.toThrow(
    "Un borrador no se firma",
  );
});

it("carga la llave cifrada del emisor", async () => {
  const llave = generarLlaveDePrueba({ pin: PIN });
  certificado = (await loadP12(llave, PIN)).certificatePem;

  expect(
    await guardarCifradas(
      { id: persona.emisorId, ambiente: "simulado" },
      {
        usuario: "usuario-inventado",
        contrasena: "contraseña inventada",
        llave,
        pin: PIN,
        certificadoVenceEn: new X509Certificate(certificado).validToDate,
      },
    ),
  ).toEqual({ ok: true });
});

it("firma, guarda el archivo en la carpeta del mes de Costa Rica y escribe la clave", async () => {
  const id = await emitirUno();

  const { clave, fechaEmision, xml } = await firmado(id);

  expect(fechaEmision).toBe("2026-12-31T21:00:00-06:00");
  expect(await claveGuardada(id)).toBe(clave);
  expect(await contenidoDe(clave)).toBe(xml);
  expect(
    await verifySignedDocumentXml(xml, {
      trustedSignerCertificates: [certificado],
    }),
  ).toMatchObject({ valid: true });
});

// Cada firma lleva su hora, así que firmar de nuevo daría otro XML.
it("repetirlo devuelve el mismo XML, sin firmar otra vez", async () => {
  const id = await emitirUno();

  const primero = await firmado(id);

  expect(await firmado(id)).toEqual(primero);
});

it("dos llamadas a la vez terminan con el mismo XML", async () => {
  const id = await emitirUno();

  const [uno, otro] = await Promise.all([firmado(id), firmado(id)]);

  expect(uno).toEqual(otro);
  expect(await contenidoDe(uno.clave)).toBe(uno.xml);
});

it("si se cortó después de guardar el archivo, sigue con ese y escribe la clave", async () => {
  const id = await emitirUno();
  const fila = dato(
    await servicio
      .from("comprobantes")
      .select("consecutivo, emisor_numero_identificacion")
      .eq("id", id)
      .single(),
  );
  const clave = `50631122600${fila.emisor_numero_identificacion}${fila.consecutivo}112345678`;
  const anterior = "<XmlDeLaLlamadaQueSeCorto/>";
  dato(
    await archivos.upload(rutaDe(clave), anterior, {
      contentType: "application/xml",
    }),
  );

  expect(await firmado(id)).toMatchObject({ clave, xml: anterior });
  expect(await claveGuardada(id)).toBe(clave);
});

// La clave y la fecha de la referencia salen de la factura, que se lee junto con la nota.
it("la nota de crédito dice a qué factura anula", async () => {
  const id = await emitirUno();
  const factura = await firmado(id);
  await aceptar(id);
  const unaHoraDespues = new Date("2027-01-01T04:00:00Z");
  const nota = dato(await anular(persona, id, { emision: unaHoraDespues }));

  const { xml } = await firmado(nota.id);

  expect(xml.replace(/>\s+</g, "><")).toContain(
    "<InformacionReferencia><TipoDocIR>19</TipoDocIR>" +
      `<Numero>${factura.clave}</Numero>` +
      `<FechaEmisionIR>${factura.fechaEmision}</FechaEmisionIR>` +
      "<Codigo>01</Codigo>",
  );
});

// El archivo tiene los datos fiscales del emisor y de su cliente.
it("ni el dueño lo baja con su sesión, ni hay una dirección pública", async () => {
  const { clave } = await firmado(await emitirUno());

  const conSesion = await persona.sesion.storage
    .from(BUCKET_DE_COMPROBANTES)
    .download(rutaDe(clave));
  expect(conSesion.error).not.toBeNull();

  const { publicUrl } = archivos.getPublicUrl(rutaDe(clave)).data;
  expect((await fetch(publicUrl)).ok).toBe(false);
});

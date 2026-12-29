import { afterAll, beforeAll, expect, it } from "vitest";

import { BUCKET_DE_COMPROBANTES } from "@/servidor/comprobantes/archivos";
import { obtenerPdf } from "@/servidor/comprobantes/pdf";
import { obtenerXmlFirmado } from "@/servidor/comprobantes/xml-firmado";
import { guardarCifradas } from "@/servidor/credenciales/cifradas";
import { crearClienteDeServicio } from "@/servidor/supabase/servicio";

import { generarLlaveDePrueba } from "../scripts/generar-llave.mjs";
import {
  crearBorradores,
  crearPersona,
  dato,
  emitir,
  type Persona,
} from "./apoyo";

// El PDF contra Postgres y Storage de verdad. Una vez guardado tiene que ser siempre el
// mismo: el que recibió el cliente y el que se descarga después.

const PIN = "4821";
const servicio = crearClienteDeServicio();
const archivos = servicio.storage.from(BUCKET_DE_COMPROBANTES);

// A esta hora ya es enero en UTC, y en Costa Rica todavía es diciembre.
const EMISION = new Date("2027-01-01T03:00:00Z");

let persona: Persona;
let carpeta: string;

async function emitirUno(): Promise<string> {
  const [id] = await crearBorradores(persona, 1);
  dato(await emitir(persona, id, { emision: EMISION }));
  return id;
}

async function firmarUno(): Promise<string> {
  const id = await emitirUno();
  expect(await obtenerXmlFirmado(id)).toMatchObject({ ok: true });
  return id;
}

const contenidoDe = async (nombre: string) =>
  Buffer.from(
    await dato(await archivos.download(`${carpeta}/${nombre}`)).arrayBuffer(),
  );

beforeAll(async () => {
  persona = await crearPersona();
  carpeta = `${persona.emisorId}/simulado/2026/12`;
  expect(
    await guardarCifradas(
      { id: persona.emisorId, ambiente: "simulado" },
      {
        usuario: "usuario-inventado",
        contrasena: "contraseña inventada",
        llave: generarLlaveDePrueba({ pin: PIN }),
        pin: PIN,
        certificadoVenceEn: new Date("2030-01-01T00:00:00Z"),
      },
    ),
  ).toEqual({ ok: true });
});

afterAll(async () => {
  // Borrar la cuenta no borra los archivos.
  const guardados = dato(await archivos.list(carpeta));
  await archivos.remove(guardados.map(({ name }) => `${carpeta}/${name}`));
  const { error } = await servicio.auth.admin.deleteUser(persona.usuarioId);
  expect(error).toBeNull();
});

it("sin el XML firmado no hay PDF", async () => {
  const id = await emitirUno();

  await expect(obtenerPdf(id)).rejects.toThrow("después de firmar el XML");
});

it("guarda clave.pdf en la misma carpeta que clave.xml", async () => {
  const id = await firmarUno();

  const { clave, pdf } = await obtenerPdf(id);

  const guardados = dato(await archivos.list(carpeta, { search: clave }));
  expect(guardados.map(({ name }) => name).sort()).toEqual([
    `${clave}.pdf`,
    `${clave}.xml`,
  ]);
  const guardado = await contenidoDe(`${clave}.pdf`);
  expect(guardado.subarray(0, 5).toString()).toBe("%PDF-");
  expect(guardado.equals(pdf)).toBe(true);
});

// Con otro contenido ya guardado se ve de cuál de los dos sale la respuesta: dos PDF del
// mismo comprobante armados en el mismo segundo pueden ser iguales.
it("si ya había uno, devuelve ese y no lo cambia", async () => {
  const id = await firmarUno();
  const { data } = await servicio
    .from("comprobantes")
    .select("clave")
    .eq("id", id)
    .single();
  const nombre = `${data?.clave}.pdf`;
  const anterior = Buffer.from("%PDF-el que ya recibió el cliente");
  dato(
    await archivos.upload(`${carpeta}/${nombre}`, anterior, {
      contentType: "application/pdf",
    }),
  );

  const { pdf } = await obtenerPdf(id);

  expect(pdf.equals(anterior)).toBe(true);
  expect((await contenidoDe(nombre)).equals(anterior)).toBe(true);
});

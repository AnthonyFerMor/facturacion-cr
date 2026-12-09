// Cifra y descifra las credenciales de Hacienda de un emisor (decisión 0005).
// AES-256-GCM esconde el valor y además calcula una etiqueta que depende de la llave,
// del texto cifrado y del contexto: si cambia cualquiera de los tres, descifrar falla
// en vez de devolver otro valor.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { llaveMaestra, versionDeLlaveActual } from "@/servidor/entorno";

const ALGORITMO = "aes-256-gcm";
// 12 bytes es el tamaño de IV para el que GCM está pensado. Sale al azar en cada
// cifrado: repetir un IV con la misma llave deja leer los datos y falsificar etiquetas.
const BYTES_DE_IV = 12;
// Sin fijar el largo, Node acepta al descifrar etiquetas de 4 a 16 bytes, y una corta
// es mucho más fácil de adivinar.
const BYTES_DE_ETIQUETA = 16;
const VERSION = /^v([1-9]\d{0,8})$/;

/** A qué dato pertenece un valor cifrado. Descifrarlo con otro contexto falla. */
export type Contexto = {
  /** El id del emisor. */
  emisor: string;
  ambiente: "simulado" | "pruebas";
  campo: "usuario" | "contrasena" | "llave" | "pin";
};

export type Descifrado =
  | { ok: true; valor: Buffer }
  | {
      ok: false;
      // formato: el texto no es algo que cifrar() produce.
      // llave-desconocida: su versión de la llave maestra no tiene variable de entorno.
      // no-autentica: el texto, su versión o el contexto no son los del cifrado.
      motivo: "formato" | "llave-desconocida" | "no-autentica";
    };

type Partes = {
  version: number;
  iv: Buffer;
  etiqueta: Buffer;
  cifrado: Buffer;
};

/**
 * Cifra un valor con la llave maestra actual. El resultado es un texto
 * `v<versión>.<iv>.<etiqueta>.<cifrado>`, con cada parte en base64url, para una
 * columna de texto. Falla si la llave actual no está bien configurada.
 */
export function cifrar(valor: Buffer, contexto: Contexto): string {
  const version = versionDeLlaveActual();
  const llave = llaveMaestra(version);
  if (!llave) {
    throw new Error(
      `Falta la variable de entorno LLAVE_MAESTRA_V${version}, que LLAVE_MAESTRA_ACTUAL marca como la actual.`,
    );
  }
  const iv = randomBytes(BYTES_DE_IV);
  const cifrador = createCipheriv(ALGORITMO, llave, iv, {
    authTagLength: BYTES_DE_ETIQUETA,
  });
  cifrador.setAAD(datosAutenticados(version, contexto));
  const cifrado = Buffer.concat([cifrador.update(valor), cifrador.final()]);
  return [
    `v${version}`,
    ...[iv, cifrador.getAuthTag(), cifrado].map((parte) =>
      parte.toString("base64url"),
    ),
  ].join(".");
}

/** Descifra un texto de cifrar() con el mismo contexto con que se cifró. */
export function descifrar(texto: string, contexto: Contexto): Descifrado {
  const partes = leerPartes(texto);
  if (!partes) {
    return { ok: false, motivo: "formato" };
  }
  const llave = llaveMaestra(partes.version);
  if (!llave) {
    return { ok: false, motivo: "llave-desconocida" };
  }
  const descifrador = createDecipheriv(ALGORITMO, llave, partes.iv, {
    authTagLength: BYTES_DE_ETIQUETA,
  });
  descifrador.setAAD(datosAutenticados(partes.version, contexto));
  descifrador.setAuthTag(partes.etiqueta);
  try {
    const valor = Buffer.concat([
      descifrador.update(partes.cifrado),
      // final() es el que compara la etiqueta y lanza si no coincide.
      descifrador.final(),
    ]);
    return { ok: true, valor };
  } catch {
    return { ok: false, motivo: "no-autentica" };
  }
}

// Los datos autenticados no se cifran, pero la etiqueta depende de ellos. Llevan la
// versión, así que cambiar el "v1" del texto por otro número también falla. Un JSON de
// un arreglo no es ambiguo: cada texto va entre comillas y con sus comillas escapadas,
// así que dos contextos distintos nunca dan los mismos bytes, contengan lo que contengan.
function datosAutenticados(version: number, contexto: Contexto): Buffer {
  return Buffer.from(
    JSON.stringify([
      version,
      contexto.emisor,
      contexto.ambiente,
      contexto.campo,
    ]),
    "utf8",
  );
}

function leerPartes(texto: string): Partes | undefined {
  const [version, ...resto] = texto.split(".");
  const numero = VERSION.exec(version)?.[1];
  if (!numero || resto.length !== 3) {
    return undefined;
  }
  const [iv, etiqueta, cifrado] = resto.map(base64urlEstricto);
  if (
    iv?.length !== BYTES_DE_IV ||
    etiqueta?.length !== BYTES_DE_ETIQUETA ||
    !cifrado
  ) {
    return undefined;
  }
  return { version: Number(numero), iv, etiqueta, cifrado };
}

// Node ignora al decodificar los caracteres que no son base64url. Volver a codificar
// y comparar deja una sola forma válida de escribir cada parte.
function base64urlEstricto(parte: string): Buffer | undefined {
  const bytes = Buffer.from(parte, "base64url");
  return bytes.toString("base64url") === parte ? bytes : undefined;
}

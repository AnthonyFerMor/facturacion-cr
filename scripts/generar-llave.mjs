// Arma llaves .p12 de prueba en memoria, con un certificado que no sirve ante Hacienda.
// Las usan las pruebas y el script llave-de-prueba.mjs. Necesita OpenSSL.

import { execFileSync } from "node:child_process";
import { randomInt } from "node:crypto";

const BITS = 2048;
export const DIAS_DE_VIGENCIA = 365;
// Las llaves de pruebas de Hacienda llevan un PIN de cuatro dígitos.
const DIGITOS_DEL_PIN = 4;

function openssl(argumentos, opciones = {}) {
  try {
    return execFileSync("openssl", argumentos, {
      stdio: ["pipe", "pipe", "pipe"],
      ...opciones,
    });
  } catch (error) {
    // El error de Node trae la salida del comando, que puede incluir la llave privada:
    // se reemplaza por uno que solo dice qué falló.
    const motivo =
      error.code === "ENOENT"
        ? "no se encontró el programa openssl"
        : `falló "openssl ${argumentos[0]}"`;
    throw new Error(`No se pudo generar la llave: ${motivo}.`);
  }
}

/** Un PIN al azar de cuatro dígitos. */
export function pinAlAzar() {
  return String(randomInt(10 ** DIGITOS_DEL_PIN)).padStart(
    DIGITOS_DEL_PIN,
    "0",
  );
}

/**
 * Una llave RSA y un certificado propio que vence en un año, empaquetados en un .p12
 * con el PIN dado. La llave privada sin cifrar pasa de un comando al otro en memoria,
 * sin tocar el disco.
 *
 * @param {{ pin: string, bits?: number }} opciones
 * @returns {Buffer}
 */
export function generarLlaveDePrueba({ pin, bits = BITS }) {
  const llaveYCertificado = openssl([
    "req",
    "-x509",
    "-newkey",
    `rsa:${bits}`,
    "-nodes",
    "-keyout",
    "-",
    "-out",
    "-",
    "-days",
    String(DIAS_DE_VIGENCIA),
    "-subj",
    "/CN=Persona de ejemplo",
    // OpenSSL marca por defecto el certificado como de autoridad, y el SDK no acepta
    // la firma de uno así al verificarla.
    "-addext",
    "basicConstraints=critical,CA:FALSE",
  ]);
  return openssl(["pkcs12", "-export", "-passout", "env:PIN_DE_LA_LLAVE"], {
    input: llaveYCertificado,
    env: { ...process.env, PIN_DE_LA_LLAVE: pin },
  });
}

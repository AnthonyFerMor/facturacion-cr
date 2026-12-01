// Genera una llave .p12 de prueba, con un certificado que no sirve ante Hacienda.
// La guarda en .llaves/, que git ignora, y muestra su PIN. Cada corrida reemplaza
// la llave anterior. Necesita OpenSSL.
// Uso: npm run llave:prueba

import { execFileSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

const CARPETA = ".llaves";
const ARCHIVO = `${CARPETA}/prueba.p12`;
const BITS = 2048;
const DIAS_DE_VIGENCIA = 365;
// Las llaves de pruebas de Hacienda llevan un PIN de cuatro dígitos.
const DIGITOS_DEL_PIN = 4;

function openssl(argumentos, opciones = {}) {
  try {
    return execFileSync("openssl", argumentos, {
      stdio: ["pipe", "pipe", "pipe"],
      ...opciones,
    });
  } catch (error) {
    // El error de Node trae la salida del comando, que puede incluir la llave privada.
    const motivo =
      error.code === "ENOENT"
        ? "no se encontró el programa openssl"
        : `falló "openssl ${argumentos[0]}"`;
    console.error(`No se pudo generar la llave: ${motivo}.`);
    process.exit(1);
  }
}

const pin = String(randomInt(10 ** DIGITOS_DEL_PIN)).padStart(
  DIGITOS_DEL_PIN,
  "0",
);

// La llave privada sin cifrar pasa de un comando al otro en memoria, sin tocar el disco.
const llaveYCertificado = openssl([
  "req",
  "-x509",
  "-newkey",
  `rsa:${BITS}`,
  "-nodes",
  "-keyout",
  "-",
  "-out",
  "-",
  "-days",
  String(DIAS_DE_VIGENCIA),
  "-subj",
  "/CN=Persona de ejemplo",
]);

const p12 = openssl(["pkcs12", "-export", "-passout", "env:PIN_DE_LA_LLAVE"], {
  input: llaveYCertificado,
  env: { ...process.env, PIN_DE_LA_LLAVE: pin },
});

mkdirSync(CARPETA, { recursive: true });
writeFileSync(ARCHIVO, p12, { mode: 0o600 });

console.log(`
Listo. Llave de prueba en ${ARCHIVO}.
  PIN:      ${pin}
  Vigencia: ${DIAS_DE_VIGENCIA} días
`);

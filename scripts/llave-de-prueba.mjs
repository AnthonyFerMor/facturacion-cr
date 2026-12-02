// Genera una llave .p12 de prueba, la guarda en .llaves/, que git ignora, y muestra su
// PIN. Cada corrida reemplaza la anterior. Necesita OpenSSL.
// Uso: npm run llave:prueba

import { mkdirSync, writeFileSync } from "node:fs";

import {
  DIAS_DE_VIGENCIA,
  generarLlaveDePrueba,
  pinAlAzar,
} from "./generar-llave.mjs";

const CARPETA = ".llaves";
const ARCHIVO = `${CARPETA}/prueba.p12`;

function principal() {
  const pin = pinAlAzar();
  let p12;
  try {
    p12 = generarLlaveDePrueba({ pin });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  mkdirSync(CARPETA, { recursive: true });
  writeFileSync(ARCHIVO, p12, { mode: 0o600 });

  console.log(`
Listo. Llave de prueba en ${ARCHIVO}.
  PIN:      ${pin}
  Vigencia: ${DIAS_DE_VIGENCIA} días
`);
}

principal();

// Comprueba un XML firmado sin pasar por la app: que cumpla el XSD de Hacienda y que lo haya
// firmado la llave que recibe por la entrada estándar. Los recorridos lo corren en otro
// proceso, porque Playwright los compila a CommonJS y el SDK solo se importa como módulo ES.
// Uso: PIN=<pin> node pruebas/verificar-xml.mjs <archivo.xml> < llave-de-prueba.p12
import { readFile } from "node:fs/promises";
import { buffer } from "node:stream/consumers";

import {
  loadP12,
  validateDocumentXml,
  verifySignedDocumentXml,
} from "@dojocoding/hacienda-sdk";

const xml = await readFile(process.argv[2], "utf8");
const { certificatePem } = await loadP12(
  await buffer(process.stdin),
  process.env.PIN,
);

const xsd = await validateDocumentXml(xml, { requireSignature: true });
const firma = await verifySignedDocumentXml(xml, {
  trustedSignerCertificates: [certificatePem],
});
console.log(JSON.stringify({ xsd: xsd.valid, firma: firma.valid }));

import { randomBytes } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Contexto, cifrar, descifrar } from "./cifrado";

// Con estas cuatro credenciales cualquiera firma facturas a nombre del emisor. Las
// pruebas cubren lo que la decisión 0005 promete: que un texto cifrado solo vuelve a
// su valor con su llave y en su fila, que cualquier cambio se detecta, que la llave
// maestra se puede cambiar sin perder lo guardado y que ni la llave ni el valor
// aparecen en un error.

vi.hoisted(() => {
  // entorno.ts exige estas dos variables al cargarse.
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54721");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "clave-publica-inventada");
});

const CONTEXTO: Contexto = {
  emisor: "6f1c2a4e-3b7d-4c8e-9a10-2b3c4d5e6f70",
  ambiente: "simulado",
  campo: "contrasena",
};
const VALOR = Buffer.from("contraseña-inventada-ñ", "utf8");

function nuevaLlave(): string {
  return randomBytes(32).toString("base64");
}

function usarLlaves(llaves: Record<number, string>, actual: number) {
  for (const [version, llave] of Object.entries(llaves)) {
    vi.stubEnv(`LLAVE_MAESTRA_V${version}`, llave);
  }
  vi.stubEnv("LLAVE_MAESTRA_ACTUAL", String(actual));
}

/** Cambia un bit del primer byte de una parte del texto (1: iv, 2: etiqueta, 3: cifrado). */
function alterarParte(texto: string, indice: number): string {
  const partes = texto.split(".");
  const bytes = Buffer.from(partes[indice], "base64url");
  bytes[0] ^= 0x01;
  partes[indice] = bytes.toString("base64url");
  return partes.join(".");
}

function errorDe(accion: () => unknown): Error {
  try {
    accion();
  } catch (error) {
    return error as Error;
  }
  throw new Error("Se esperaba que fallara.");
}

describe("cifrado de credenciales", () => {
  let llaveV1: string;

  beforeEach(() => {
    llaveV1 = nuevaLlave();
    usarLlaves({ 1: llaveV1 }, 1);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("ida y vuelta", () => {
    it("devuelve el texto original", () => {
      const resultado = descifrar(cifrar(VALOR, CONTEXTO), CONTEXTO);

      expect(resultado).toEqual({ ok: true, valor: VALOR });
    });

    it("devuelve bytes que no son texto, como los de una llave .p12", () => {
      // 0xc3 0x28 no es UTF-8 válido: si algo pasara el valor por un string, se rompería.
      const binario = Buffer.concat([
        Buffer.from([0x00, 0xc3, 0x28, 0xff]),
        randomBytes(2048),
      ]);
      const contexto: Contexto = { ...CONTEXTO, campo: "llave" };

      const resultado = descifrar(cifrar(binario, contexto), contexto);

      expect(resultado).toEqual({ ok: true, valor: binario });
    });

    it("guarda la versión de la llave, el IV y la etiqueta en un texto de una línea", () => {
      expect(cifrar(VALOR, CONTEXTO)).toMatch(
        /^v1\.[\w-]{16}\.[\w-]{22}\.[\w-]+$/,
      );
    });
  });

  it("cifrar dos veces el mismo valor da textos e IV distintos", () => {
    const primero = cifrar(VALOR, CONTEXTO);
    const segundo = cifrar(VALOR, CONTEXTO);

    expect(primero).not.toBe(segundo);
    expect(primero.split(".")[1]).not.toBe(segundo.split(".")[1]);
  });

  describe("descifrar en otra fila falla", () => {
    it.each<[string, Partial<Contexto>]>([
      ["otro emisor", { emisor: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" }],
      ["otro ambiente", { ambiente: "pruebas" }],
      ["otro campo", { campo: "pin" }],
    ])("%s", (_, cambio) => {
      const texto = cifrar(VALOR, CONTEXTO);

      expect(descifrar(texto, { ...CONTEXTO, ...cambio })).toEqual({
        ok: false,
        motivo: "no-autentica",
      });
    });
  });

  describe("un texto alterado falla", () => {
    it.each([
      ["el IV", 1],
      ["la etiqueta", 2],
      ["el cifrado", 3],
    ])("cambiar un bit en %s", (_, indice) => {
      const texto = alterarParte(cifrar(VALOR, CONTEXTO), indice);

      expect(descifrar(texto, CONTEXTO)).toEqual({
        ok: false,
        motivo: "no-autentica",
      });
    });

    it.each([4, 8, 12])("una etiqueta recortada a %i bytes", (bytes) => {
      const partes = cifrar(VALOR, CONTEXTO).split(".");
      partes[2] = Buffer.from(partes[2], "base64url")
        .subarray(0, bytes)
        .toString("base64url");

      expect(descifrar(partes.join("."), CONTEXTO)).toMatchObject({
        ok: false,
      });
    });

    it("cambiar la versión del texto, aunque las dos versiones tengan la misma llave", () => {
      // Con la misma llave, lo único que hace fallar el descifrado es que la versión
      // está en los datos autenticados.
      usarLlaves({ 1: llaveV1, 2: llaveV1 }, 1);
      const texto = cifrar(VALOR, CONTEXTO).replace(/^v1\./, "v2.");

      expect(descifrar(texto, CONTEXTO)).toEqual({
        ok: false,
        motivo: "no-autentica",
      });
    });

    it.each([
      "",
      "texto sin formato",
      "v1.a.b",
      "v0.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA.AAAA",
      "1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA.AAAA",
      "v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA.AA AA",
      "v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA.AAAA.AAAA",
    ])("un texto que cifrar() no produce: %j", (texto) => {
      expect(descifrar(texto, CONTEXTO)).toEqual({
        ok: false,
        motivo: "formato",
      });
    });
  });

  describe("cambio de la llave maestra", () => {
    it("lo cifrado con la versión 1 se sigue leyendo cuando la actual es la 2", () => {
      const viejo = cifrar(VALOR, CONTEXTO);
      usarLlaves({ 1: llaveV1, 2: nuevaLlave() }, 2);

      const nuevo = cifrar(VALOR, CONTEXTO);

      expect(nuevo).toMatch(/^v2\./);
      expect(descifrar(viejo, CONTEXTO)).toEqual({ ok: true, valor: VALOR });
      expect(descifrar(nuevo, CONTEXTO)).toEqual({ ok: true, valor: VALOR });
    });

    it("un texto cuya versión ya no tiene variable no se puede leer", () => {
      const viejo = cifrar(VALOR, CONTEXTO);
      vi.unstubAllEnvs();
      usarLlaves({ 2: nuevaLlave() }, 2);

      expect(descifrar(viejo, CONTEXTO)).toEqual({
        ok: false,
        motivo: "llave-desconocida",
      });
    });

    it("con otra llave en la misma versión, lo viejo no se descifra", () => {
      const viejo = cifrar(VALOR, CONTEXTO);
      usarLlaves({ 1: nuevaLlave() }, 1);

      expect(descifrar(viejo, CONTEXTO)).toEqual({
        ok: false,
        motivo: "no-autentica",
      });
    });
  });

  describe("configuración de la llave maestra", () => {
    it("sin LLAVE_MAESTRA_ACTUAL, cifrar dice qué variable falta", () => {
      vi.stubEnv("LLAVE_MAESTRA_ACTUAL", "");

      expect(() => cifrar(VALOR, CONTEXTO)).toThrow("LLAVE_MAESTRA_ACTUAL");
    });

    it("con una LLAVE_MAESTRA_ACTUAL que no es un número de versión, falla", () => {
      vi.stubEnv("LLAVE_MAESTRA_ACTUAL", "v1");

      expect(() => cifrar(VALOR, CONTEXTO)).toThrow("LLAVE_MAESTRA_ACTUAL");
    });

    it("sin la llave de la versión actual, cifrar dice qué variable falta", () => {
      vi.stubEnv("LLAVE_MAESTRA_ACTUAL", "3");

      expect(() => cifrar(VALOR, CONTEXTO)).toThrow("LLAVE_MAESTRA_V3");
    });

    it.each([
      ["de 16 bytes", randomBytes(16).toString("base64")],
      ["de 33 bytes", randomBytes(33).toString("base64")],
      ["con un salto de línea al final", `${nuevaLlave()}\n`],
      ["en hexadecimal", randomBytes(32).toString("hex")],
    ])("una llave %s falla y el error no la muestra", (_, llave) => {
      vi.stubEnv("LLAVE_MAESTRA_V1", llave);

      const error = errorDe(() => cifrar(VALOR, CONTEXTO));

      expect(error.message).toContain("LLAVE_MAESTRA_V1");
      expect(String(error)).not.toContain(llave.trim());
    });

    it("al descifrar con una llave mal escrita, falla y el error no la muestra", () => {
      const texto = cifrar(VALOR, CONTEXTO);
      const llaveCorta = randomBytes(16).toString("base64");
      vi.stubEnv("LLAVE_MAESTRA_V1", llaveCorta);

      const error = errorDe(() => descifrar(texto, CONTEXTO));

      expect(error.message).toContain("LLAVE_MAESTRA_V1");
      expect(String(error)).not.toContain(llaveCorta);
    });
  });

  it("un descifrado que falla no trae el valor ni la llave", () => {
    const texto = cifrar(VALOR, CONTEXTO);

    const resultado = descifrar(texto, { ...CONTEXTO, campo: "usuario" });

    const visible = JSON.stringify(resultado);
    expect(visible).not.toContain(VALOR.toString("utf8"));
    expect(visible).not.toContain(llaveV1);
  });
});

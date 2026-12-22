// Lo que cumple toda pasarela (decisión 0002). Las mismas pruebas corren contra el
// simulador y, si hay credenciales, contra el ambiente de pruebas de Hacienda con el SDK:
// en ese caso envían dos facturas de prueba. Cómo correrlas así está en
// docs/arquitectura.md.

import { readFileSync } from "node:fs";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { TipoDeIdentificacion } from "@/dominio/identificacion";

import { generarLlaveDePrueba } from "../../scripts/generar-llave.mjs";
import {
  type Firmante,
  firmarFactura,
  recepcionesEnMemoria,
} from "./apoyo-de-pruebas";
import type {
  EstadoEnHacienda,
  PasarelaHacienda,
  ResultadoDeConsulta,
} from "./pasarela";
import { crearPasarelaSdk } from "./pasarela-sdk";
import { crearPasarelaSimulada } from "./pasarela-simulada";

type Implementacion = {
  pasarela: PasarelaHacienda;
  firmante: Firmante;
  /** Deja pasar cinco segundos, la primera espera entre consultas. */
  esperar(): Promise<void>;
};

const ESPERA_MS = 5_000;
// El ambiente de pruebas puede tardar varios minutos en responder.
const CONSULTAS_MAXIMAS = 60;
const TIEMPO_MAXIMO_MS = 2 * CONSULTAS_MAXIMAS * ESPERA_MS;

const VARIABLES = [
  "CONTRATO_USUARIO",
  "CONTRATO_CONTRASENA",
  "CONTRATO_LLAVE",
  "CONTRATO_PIN",
  "CONTRATO_TIPO_IDENTIFICACION",
  "CONTRATO_IDENTIFICACION",
  "CONTRATO_ACTIVIDAD",
] as const;

const hayCredenciales = VARIABLES.every((nombre) => process.env[nombre]);

function simulador(): Implementacion {
  const llave = generarLlaveDePrueba({ pin: "4821" });
  // El reloj se detiene después de generar la llave. Al revés, el certificado podría
  // empezar a valer un segundo después de la hora detenida, y el SDK no firmaría con él.
  vi.useFakeTimers({ toFake: ["Date"] });
  return {
    pasarela: crearPasarelaSimulada(recepcionesEnMemoria()),
    firmante: {
      tipo: "01",
      numero: "100000042",
      actividad: "620100",
      llave,
      pin: "4821",
    },
    async esperar() {
      vi.setSystemTime(Date.now() + ESPERA_MS);
    },
  };
}

function sdk(): Implementacion {
  const [usuario, contrasena, llave, pin, tipo, numero, actividad] =
    VARIABLES.map((nombre) => process.env[nombre] ?? "");
  return {
    pasarela: crearPasarelaSdk({ usuario, contrasena }),
    firmante: {
      tipo: tipo as TipoDeIdentificacion,
      numero,
      actividad,
      llave: readFileSync(llave),
      pin,
    },
    esperar: () => new Promise((seguir) => setTimeout(seguir, ESPERA_MS)),
  };
}

function contrato(crear: () => Implementacion) {
  let pasarela: PasarelaHacienda;
  let firmante: Firmante;
  let esperar: Implementacion["esperar"];

  beforeAll(() => {
    ({ pasarela, firmante, esperar } = crear());
  });

  it("acepta las credenciales", async () => {
    expect(await pasarela.probarConexion()).toEqual({ ok: true });
  });

  it("no encuentra un comprobante que nunca se envió", async () => {
    const { clave } = await firmarFactura(firmante);

    expect(await pasarela.consultar(clave)).toEqual({
      ok: false,
      motivo: "no-encontrado",
    });
  });

  it(
    "un comprobante bien hecho se recibe y termina aceptado, sin volver atrás",
    async () => {
      const comprobante = await firmarFactura(firmante);
      const { clave } = comprobante;
      expect(await pasarela.enviar(comprobante)).toEqual({ ok: true });

      const estados: EstadoEnHacienda[] = [];
      let consulta: ResultadoDeConsulta;
      do {
        consulta = await pasarela.consultar(clave);
        // Justo después de enviar, Hacienda puede decir todavía que no lo tiene.
        if (consulta.ok) {
          estados.push(consulta.estado);
        } else if (estados.length > 0 || consulta.motivo !== "no-encontrado") {
          throw new Error(`La consulta dio ${consulta.motivo}`);
        }
        await esperar();
      } while (
        !(consulta.ok && consulta.respuestaXml) &&
        estados.length < CONSULTAS_MAXIMAS
      );

      expect(consulta).toEqual({
        ok: true,
        estado: "aceptado",
        respuestaXml: expect.stringContaining(`<Clave>${clave}</Clave>`),
      });
      const orden = ["recibido", "procesando", "aceptado"];
      const posiciones = estados.map((estado) => orden.indexOf(estado));
      expect(posiciones).not.toContain(-1);
      expect(posiciones).toEqual(posiciones.toSorted((a, b) => a - b));
    },
    TIEMPO_MAXIMO_MS,
  );

  it("rechaza un envío repetido y conserva el primero", async () => {
    const comprobante = await firmarFactura(firmante);
    expect(await pasarela.enviar(comprobante)).toEqual({ ok: true });
    await esperar();

    expect(await pasarela.enviar(comprobante)).toEqual({
      ok: false,
      motivo: "envio-rechazado",
      codigo: 400,
      detalle: expect.stringMatching(/ya fue recibido/i),
    });
    expect(await pasarela.consultar(comprobante.clave)).toMatchObject({
      ok: true,
    });
  }, 60_000);
}

describe("contrato de la pasarela: simulador", () => {
  afterAll(() => {
    vi.useRealTimers();
  });

  contrato(simulador);
});

describe.skipIf(!hayCredenciales)(
  "contrato de la pasarela: SDK contra el ambiente de pruebas",
  () => {
    contrato(sdk);
  },
);

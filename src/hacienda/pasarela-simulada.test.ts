// Los casos del simulador, cada uno con su fila en la tabla de la decisión 0007. Lo que
// comparte con la implementación del SDK está en contrato-de-la-pasarela.test.ts.

import { validateDocumentXml } from "@dojocoding/hacienda-sdk";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { EXTRANJERO_NO_DOMICILIADO } from "@/dominio/identificacion";

import { generarLlaveDePrueba } from "../../scripts/generar-llave.mjs";
import {
  type Firmante,
  firmarFactura,
  recepcionesEnMemoria,
} from "./apoyo-de-pruebas";
import type { PasarelaHacienda } from "./pasarela";
import {
  CLIENTES_DEL_SIMULADOR,
  crearPasarelaSimulada,
} from "./pasarela-simulada";

const SEGUNDO_MS = 1_000;
const MINUTO_MS = 60 * SEGUNDO_MS;
const NO_ENCONTRADO = { ok: false, motivo: "no-encontrado" };

let firmante: Firmante;
let pasarela: PasarelaHacienda;

const firmar = (cliente?: string) => firmarFactura(firmante, cliente);

function pasan(milisegundos: number) {
  vi.setSystemTime(Date.now() + milisegundos);
}

beforeAll(() => {
  firmante = {
    tipo: "01",
    numero: "100000042",
    actividad: "620100",
    llave: generarLlaveDePrueba({ pin: "4821" }),
    pin: "4821",
  };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  pasarela = crearPasarelaSimulada(recepcionesEnMemoria());
});

afterEach(() => {
  vi.useRealTimers();
});

describe("lo que no recibe", () => {
  // La factura original queda sin recibir: se puede corregir y enviar con la misma clave.
  async function esperarRechazo(
    comprobante: Parameters<PasarelaHacienda["enviar"]>[0],
    detalle: string,
  ) {
    expect(await pasarela.enviar(comprobante)).toEqual({
      ok: false,
      motivo: "envio-rechazado",
      codigo: 400,
      detalle: expect.stringContaining(detalle),
    });
    expect(await pasarela.consultar(comprobante.clave)).toEqual(NO_ENCONTRADO);
  }

  it("un XML que no cumple el XSD", async () => {
    const comprobante = await firmar();

    await esperarRechazo(
      {
        ...comprobante,
        xml: comprobante.xml.replace(
          /<CondicionVenta>.*<\/CondicionVenta>/,
          "",
        ),
      },
      "CondicionVenta",
    );
  });

  it("un XML sin firma", async () => {
    const comprobante = await firmar();

    await esperarRechazo(
      {
        ...comprobante,
        xml: comprobante.xml.replace(/<ds:Signature[^]*<\/ds:Signature>/, ""),
      },
      "Signature",
    );
  });

  it("un monto cambiado después de firmar, que el XSD no nota", async () => {
    const comprobante = await firmar();

    await esperarRechazo(
      {
        ...comprobante,
        xml: comprobante.xml.replace(
          "<TotalComprobante>100<",
          "<TotalComprobante>900<",
        ),
      },
      "La firma del XML no es válida",
    );
  });

  it("un XML firmado con un certificado vencido", async () => {
    const comprobante = await firmar();
    // La llave de prueba vale 365 días.
    pasan(366 * 24 * 60 * MINUTO_MS);

    await esperarRechazo(comprobante, "La firma del XML no es válida");
  });

  it("un XML enviado con la clave de otro", async () => {
    const [uno, otro] = [await firmar(), await firmar()];

    await esperarRechazo({ ...uno, clave: otro.clave }, "La clave del envío");
  });
});

// El validador del SDK atiende cuatro a la vez. Si el quinto saliera como rechazado, una
// factura bien hecha quedaría en `error`.
it("con el validador ocupado no rechaza: es sin respuesta, y reenviar sirve", async () => {
  const comprobante = await firmar();
  const enCurso = Array.from({ length: 4 }, () =>
    validateDocumentXml(comprobante.xml),
  );

  expect(await pasarela.enviar(comprobante)).toEqual({
    ok: false,
    motivo: "sin-respuesta",
    codigo: 503,
  });
  await Promise.all(enCurso);
  expect(await pasarela.consultar(comprobante.clave)).toEqual(NO_ENCONTRADO);
  expect(await pasarela.enviar(comprobante)).toEqual({ ok: true });
});

describe("un comprobante normal", () => {
  it("pasa por recibido y procesando, y en ocho segundos está aceptado", async () => {
    const comprobante = await firmar();
    await pasarela.enviar(comprobante);
    const { clave } = comprobante;

    expect(await pasarela.consultar(clave)).toEqual({
      ok: true,
      estado: "recibido",
    });
    pasan(3 * SEGUNDO_MS);
    expect(await pasarela.consultar(clave)).toEqual({
      ok: true,
      estado: "procesando",
    });
    pasan(5 * SEGUNDO_MS);
    expect(await pasarela.consultar(clave)).toMatchObject({
      ok: true,
      estado: "aceptado",
    });
  });

  it("la respuesta cumple el XSD de Hacienda y trae los datos de la factura", async () => {
    const comprobante = await firmar();
    await pasarela.enviar(comprobante);
    pasan(MINUTO_MS);

    const consulta = await pasarela.consultar(comprobante.clave);

    const respuesta = (consulta.ok && consulta.respuestaXml) || "";
    // La del simulador va sin firma, así que no se pide.
    expect(await validateDocumentXml(respuesta)).toMatchObject({
      valid: true,
      rootElement: "MensajeHacienda",
      issues: [],
    });
    const datos = Object.fromEntries(
      [...respuesta.matchAll(/<(\w+)>([^<]*)<\/\1>/g)].map(
        ([, etiqueta, texto]) => [etiqueta, texto],
      ),
    );
    expect(datos).toEqual({
      Clave: comprobante.clave,
      NombreEmisor: "Persona Núñez de Ejemplo",
      TipoIdentificacionEmisor: "01",
      NumeroCedulaEmisor: "100000042",
      NombreReceptor: "Ejemplo &amp; Sons &lt;LLC&gt;",
      TipoIdentificacionReceptor: "05",
      NumeroCedulaReceptor: "US000000042",
      Mensaje: "1",
      EstadoMensaje: "Aceptado",
      DetalleMensaje: "Aceptado por el simulador. Sin validez tributaria.",
      MontoTotalImpuesto: "0",
      TotalFactura: "100",
    });
  });
});

describe("los casos que se eligen con el cliente", () => {
  // El identificador se escribe en la pantalla de clientes: tiene que pasar su formato.
  it.each(Object.values(CLIENTES_DEL_SIMULADOR))(
    "%s sirve como identificación de un cliente",
    (cliente) => {
      expect(cliente).toMatch(EXTRANJERO_NO_DOMICILIADO.patron);
    },
  );

  // Con minúsculas también: la pantalla de clientes las acepta.
  it.each([CLIENTES_DEL_SIMULADOR.rechazo, "SimularRechazo"])(
    "%s: se recibe y termina rechazado, con su motivo",
    async (cliente) => {
      const comprobante = await firmar(cliente);
      expect(await pasarela.enviar(comprobante)).toEqual({ ok: true });
      pasan(8 * SEGUNDO_MS);

      const consulta = await pasarela.consultar(comprobante.clave);

      expect(consulta).toEqual({
        ok: true,
        estado: "rechazado",
        respuestaXml: expect.stringContaining("<Mensaje>3</Mensaje>"),
        motivoDelRechazo:
          "Rechazo de prueba: el simulador rechaza toda factura al cliente SIMULARRECHAZO.",
      });
      const respuesta = (consulta.ok && consulta.respuestaXml) || "";
      expect((await validateDocumentXml(respuesta)).valid).toBe(true);
    },
  );

  it("demora: sigue en proceso casi cinco minutos y después se acepta", async () => {
    const comprobante = await firmar(CLIENTES_DEL_SIMULADOR.demora);
    expect(await pasarela.enviar(comprobante)).toEqual({ ok: true });

    pasan(5 * MINUTO_MS - 1);
    expect(await pasarela.consultar(comprobante.clave)).toEqual({
      ok: true,
      estado: "procesando",
    });
    pasan(1);
    expect(await pasarela.consultar(comprobante.clave)).toMatchObject({
      ok: true,
      estado: "aceptado",
    });
  });

  it.each([
    [
      "sin respuesta",
      CLIENTES_DEL_SIMULADOR.sinRespuesta,
      { ok: false, motivo: "sin-respuesta" },
    ],
    [
      "error del servidor",
      CLIENTES_DEL_SIMULADOR.errorDelServidor,
      { ok: false, motivo: "sin-respuesta", codigo: 500 },
    ],
    [
      "credenciales rechazadas",
      CLIENTES_DEL_SIMULADOR.credenciales,
      { ok: false, motivo: "credenciales-rechazadas" },
    ],
  ])(
    "%s: el comprobante no llega, tampoco al reenviarlo",
    async (_caso, cliente, resultado) => {
      const comprobante = await firmar(cliente);

      expect(await pasarela.enviar(comprobante)).toEqual(resultado);
      expect(await pasarela.enviar(comprobante)).toEqual(resultado);
      pasan(MINUTO_MS);
      expect(await pasarela.consultar(comprobante.clave)).toEqual(
        NO_ENCONTRADO,
      );
    },
  );

  // Es el caso por el que no se reenvía a ciegas: el segundo envío parece un rechazo.
  it("corte: no responde, pero el comprobante llegó y sigue su curso", async () => {
    const comprobante = await firmar(CLIENTES_DEL_SIMULADOR.corte);

    expect(await pasarela.enviar(comprobante)).toEqual({
      ok: false,
      motivo: "sin-respuesta",
    });
    expect(await pasarela.enviar(comprobante)).toMatchObject({
      motivo: "envio-rechazado",
      codigo: 400,
    });
    pasan(8 * SEGUNDO_MS);
    expect(await pasarela.consultar(comprobante.clave)).toMatchObject({
      ok: true,
      estado: "aceptado",
    });
  });
});

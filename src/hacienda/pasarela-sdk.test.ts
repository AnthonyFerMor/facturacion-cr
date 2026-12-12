// Qué resultado da cada respuesta de Hacienda (decisión 0007). Hacienda es un `fetch`
// falso, con las formas de su documentación y las que se vieron en el ambiente de
// pruebas (docs/referencias.md). No hacen falta credenciales.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ComprobanteFirmado } from "./pasarela";
import { crearPasarelaSdk } from "./pasarela-sdk";

const URL_DEL_SDK =
  "https://api-sandbox.comprobanteselectronicos.go.cr/recepcion/v1";
const CLAVE = "50610122600010000004200100001090000000001112345678";
const COMPROBANTE: ComprobanteFirmado = {
  clave: CLAVE,
  fechaEmision: "2026-12-10T23:30:00-06:00",
  emisor: { tipo: "01", numero: "100000042" },
  xml: "<FacturaElectronicaExportacion>Diseño</FacturaElectronicaExportacion>",
};

const CREDENCIALES_RECHAZADAS = {
  ok: false,
  motivo: "credenciales-rechazadas",
};
const SIN_RESPUESTA = { ok: false, motivo: "sin-respuesta" };

type Respuesta = () => Response | Promise<Response>;

const tokenValido: Respuesta = () =>
  Response.json({
    access_token: "token-inventado",
    refresh_token: "otro-token-inventado",
    expires_in: 300,
    refresh_expires_in: 36000,
    token_type: "bearer",
  });

const vacia =
  (status: number, causa?: string): Respuesta =>
  () =>
    new Response(null, {
      status,
      headers: causa ? { "X-Error-Cause": causa } : {},
    });

const seCortaLaRed: Respuesta = () =>
  Promise.reject(new TypeError("fetch failed"));

/** Reemplaza a Hacienda: una respuesta para el token y otra para la recepción. */
function simularHacienda({
  token = tokenValido,
  recepcion = vacia(500),
}: {
  token?: Respuesta;
  recepcion?: Respuesta;
}) {
  const llamadas: { url: string; opciones: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, opciones: RequestInit) => {
    if (url.endsWith("/openid-connect/token")) {
      return token();
    }
    llamadas.push({ url, opciones });
    return recepcion();
  });
  return llamadas;
}

const pasarela = () =>
  crearPasarelaSdk({
    usuario: "usuario-inventado",
    contrasena: "contraseña-inventada",
  });

beforeEach(() => {
  vi.stubEnv("HACIENDA_RECEPCION_URL", undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("enviar", () => {
  it("manda el XML en base64, con los datos del emisor y el token", async () => {
    const llamadas = simularHacienda({ recepcion: vacia(202) });

    await pasarela().enviar(COMPROBANTE);

    expect(llamadas).toHaveLength(1);
    const [{ url, opciones }] = llamadas;
    expect(url).toBe(`${URL_DEL_SDK}/recepcion`);
    expect(opciones.method).toBe("POST");
    expect(opciones.headers).toMatchObject({
      Authorization: "Bearer token-inventado",
    });
    // Sin `receptor`: la API no admite el largo de una identificación del exterior.
    expect(JSON.parse(String(opciones.body))).toEqual({
      clave: CLAVE,
      fecha: "2026-12-10T23:30:00-06:00",
      emisor: { tipoIdentificacion: "01", numeroIdentificacion: "100000042" },
      comprobanteXml: Buffer.from(COMPROBANTE.xml, "utf8").toString("base64"),
    });
  });

  it.each([201, 202])("con un %i está recibido", async (codigo) => {
    simularHacienda({ recepcion: vacia(codigo) });

    expect(await pasarela().enviar(COMPROBANTE)).toEqual({ ok: true });
  });

  it.each([400, 409])(
    "con un %i el envío está rechazado, con la causa que dio Hacienda",
    async (codigo) => {
      const causa = `El comprobante con la Clave [${CLAVE}] ya fue recibido.`;
      simularHacienda({ recepcion: vacia(codigo, causa) });

      expect(await pasarela().enviar(COMPROBANTE)).toEqual({
        ok: false,
        motivo: "envio-rechazado",
        codigo,
        detalle: causa,
      });
    },
  );

  it("un 400 sin causa queda sin detalle", async () => {
    simularHacienda({ recepcion: vacia(400) });

    expect(await pasarela().enviar(COMPROBANTE)).toEqual({
      ok: false,
      motivo: "envio-rechazado",
      codigo: 400,
    });
  });

  it.each([401, 403])("con un %i rechazó las credenciales", async (codigo) => {
    simularHacienda({ recepcion: vacia(codigo) });

    expect(await pasarela().enviar(COMPROBANTE)).toEqual(
      CREDENCIALES_RECHAZADAS,
    );
  });

  // Nada de esto prueba que el comprobante no llegó. Un segundo POST podría dar por
  // rechazada una factura que Hacienda ya tiene.
  it.each<[string, Respuesta, number?]>([
    ["un 500", vacia(500), 500],
    ["un 503", vacia(503), 503],
    ["un 429", vacia(429), 429],
    ["un 200, que no es de recibido", vacia(200), 200],
    ["un corte de red", seCortaLaRed],
    [
      "un cuerpo que no se puede leer",
      () =>
        new Response("{", {
          status: 202,
          headers: { "Content-Type": "application/json" },
        }),
    ],
  ])(
    "%s es sin respuesta, y no se envía otra vez",
    async (_caso, recepcion, codigo) => {
      const llamadas = simularHacienda({ recepcion });

      expect(await pasarela().enviar(COMPROBANTE)).toEqual({
        ...SIN_RESPUESTA,
        codigo,
      });
      expect(llamadas).toHaveLength(1);
    },
  );

  it("deja de esperar si Hacienda no contesta", async () => {
    vi.useFakeTimers();
    const llamadas = simularHacienda({
      recepcion: () => new Promise<Response>(() => {}),
    });

    const envio = pasarela().enviar(COMPROBANTE);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await envio).toEqual(SIN_RESPUESTA);
    expect(llamadas).toHaveLength(1);
  });

  // Un 400 del token no es un 400 del comprobante: el XML nunca salió.
  it("si no consigue el token, no envía nada", async () => {
    const llamadas = simularHacienda({
      token: () => Response.json({ error: "invalid_grant" }, { status: 400 }),
      recepcion: vacia(202),
    });

    expect(await pasarela().enviar(COMPROBANTE)).toEqual(
      CREDENCIALES_RECHAZADAS,
    );
    expect(llamadas).toHaveLength(0);
  });
});

describe("consultar", () => {
  const estado =
    (datos: Record<string, unknown>): Respuesta =>
    () =>
      Response.json({
        clave: CLAVE,
        fecha: "2026-12-10T23:31:00-06:00",
        ...datos,
      });

  it.each(["recibido", "procesando", "error"])(
    "devuelve el estado «%s»",
    async (indicador) => {
      const llamadas = simularHacienda({
        recepcion: estado({ "ind-estado": indicador }),
      });

      expect(await pasarela().consultar(CLAVE)).toEqual({
        ok: true,
        estado: indicador,
      });
      expect(llamadas.map(({ url }) => url)).toEqual([
        `${URL_DEL_SDK}/recepcion/${CLAVE}`,
      ]);
    },
  );

  // La respuesta firmada se archiva: tiene que volver entera.
  it("un aceptado trae la respuesta de Hacienda y ningún motivo", async () => {
    const xml =
      "<MensajeHacienda><DetalleMensaje>Aceptado en el ambiente de pruebas. Sin validez tributaria: Núñez</DetalleMensaje></MensajeHacienda>";
    simularHacienda({
      recepcion: estado({
        "ind-estado": "aceptado",
        "respuesta-xml": Buffer.from(xml).toString("base64"),
      }),
    });

    expect(await pasarela().consultar(CLAVE)).toEqual({
      ok: true,
      estado: "aceptado",
      respuestaXml: xml,
    });
  });

  it("un rechazado trae el motivo que escribió Hacienda", async () => {
    const xml =
      "<MensajeHacienda><DetalleMensaje>El nodo &lt;Receptor&gt; no es válido</DetalleMensaje></MensajeHacienda>";
    simularHacienda({
      recepcion: estado({
        "ind-estado": "rechazado",
        "respuesta-xml": Buffer.from(xml).toString("base64"),
      }),
    });

    expect(await pasarela().consultar(CLAVE)).toEqual({
      ok: true,
      estado: "rechazado",
      respuestaXml: xml,
      motivoDelRechazo: "El nodo <Receptor> no es válido",
    });
  });

  it("un rechazado sin respuesta sigue siendo un rechazado", async () => {
    simularHacienda({ recepcion: estado({ "ind-estado": "rechazado" }) });

    expect(await pasarela().consultar(CLAVE)).toEqual({
      ok: true,
      estado: "rechazado",
    });
  });

  it.each<[string, Respuesta]>([
    ["un 404", vacia(404)],
    [
      "el 400 del ambiente de pruebas",
      vacia(400, `El comprobante [${CLAVE}] no ha sido recibido.`),
    ],
  ])("con %s, Hacienda no tiene la clave", async (_caso, recepcion) => {
    simularHacienda({ recepcion });

    expect(await pasarela().consultar(CLAVE)).toEqual({
      ok: false,
      motivo: "no-encontrado",
    });
  });

  it.each([401, 403])("con un %i rechazó las credenciales", async (codigo) => {
    simularHacienda({ recepcion: vacia(codigo) });

    expect(await pasarela().consultar(CLAVE)).toEqual(CREDENCIALES_RECHAZADAS);
  });

  it.each<[string, Respuesta, number?]>([
    ["un 400 con otra causa", vacia(400, "Clave mal formada"), 400],
    ["un 500", vacia(500), 500],
    ["un corte de red", seCortaLaRed],
    ["una respuesta vacía", vacia(200)],
    ["una página en vez de datos", () => new Response("<html></html>")],
    ["un estado desconocido", estado({ "ind-estado": "archivado" })],
    [
      "el estado de otra clave",
      estado({ clave: "5".repeat(50), "ind-estado": "aceptado" }),
    ],
  ])(
    "%s es sin respuesta, y no se repite la consulta",
    async (_caso, recepcion, codigo) => {
      const llamadas = simularHacienda({ recepcion });

      expect(await pasarela().consultar(CLAVE)).toEqual({
        ...SIN_RESPUESTA,
        codigo,
      });
      expect(llamadas).toHaveLength(1);
    },
  );
});

describe("probar la conexión", () => {
  it("con un token alcanza, y no toca la recepción", async () => {
    const llamadas = simularHacienda({});

    expect(await pasarela().probarConexion()).toEqual({ ok: true });
    expect(llamadas).toHaveLength(0);
  });

  it.each([
    [400, "invalid_grant"],
    [401, "invalid_grant"],
    [403, "access_denied"],
  ])("un %i «%s» es de las credenciales", async (status, error) => {
    simularHacienda({ token: () => Response.json({ error }, { status }) });

    expect(await pasarela().probarConexion()).toEqual(CREDENCIALES_RECHAZADAS);
  });

  // Decirle a la persona que su contraseña está mal la mandaría a cambiarla por nada.
  it.each<[string, Respuesta, number?]>([
    [
      "un 400 que no es de la contraseña",
      () => Response.json({ error: "invalid_request" }, { status: 400 }),
      400,
    ],
    ["un 503", vacia(503), 503],
    ["un corte de red", seCortaLaRed],
    ["una respuesta sin token", () => Response.json({})],
  ])("%s es sin respuesta", async (_caso, token, codigo) => {
    simularHacienda({ token });

    expect(await pasarela().probarConexion()).toEqual({
      ...SIN_RESPUESTA,
      codigo,
    });
  });
});

describe("dirección del ambiente de pruebas", () => {
  const URL_DEL_ANEXO =
    "https://api.comprobanteselectronicos.go.cr/recepcion-sandbox/v1";

  it.each([
    ["la variable de entorno", URL_DEL_ANEXO, URL_DEL_ANEXO],
    ["la variable con una barra al final", `${URL_DEL_ANEXO}/`, URL_DEL_ANEXO],
    ["la del SDK si la variable está vacía", "", URL_DEL_SDK],
  ])("usa %s", async (_caso, variable, esperada) => {
    vi.stubEnv("HACIENDA_RECEPCION_URL", variable);
    const llamadas = simularHacienda({ recepcion: vacia(202) });

    await pasarela().enviar(COMPROBANTE);

    expect(llamadas[0].url).toBe(`${esperada}/recepcion`);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { aTexto } from "@/dominio/montos";

import {
  buscarEnCabys,
  consultarActividades,
  consultarTipoDeCambio,
} from "./api-publica";

/** Una respuesta con la forma que devuelve `/fe/ae`, con datos inventados. */
const RESPUESTA_DE_HACIENDA = {
  nombre: " MARIANA SOLIS VARGAS ",
  tipoIdentificacion: "01",
  regimen: { codigo: 1, descripcion: "Régimen general" },
  situacion: {
    moroso: "NO",
    omiso: "NO",
    estado: "Inscrito",
    administracionTributaria: "San José Oeste",
  },
  actividades: [
    {
      estado: "A",
      tipo: "S",
      codigo: "8549.0",
      descripcion: "Otros tipos  de enseñanza n.c.p.",
    },
    {
      estado: "I",
      tipo: "S",
      codigo: "4741.0",
      descripcion: "Venta al por menor de computadoras",
    },
    {
      estado: "A",
      tipo: "P",
      codigo: "6201.0",
      descripcion: "Actividades de programación informática",
    },
  ],
};

function hacerQueHaciendaResponda(estado: number, cuerpo: unknown) {
  const consulta = vi.fn(async () => Response.json(cuerpo, { status: estado }));
  vi.stubGlobal("fetch", consulta);
  return consulta;
}

const registro = vi.fn<typeof console.error>();

beforeEach(() => {
  registro.mockReset();
  vi.spyOn(console, "error").mockImplementation(registro);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const lineasDelRegistro = () =>
  registro.mock.calls.map(([linea]) => JSON.parse(String(linea)));

describe("consulta de actividades económicas en Hacienda", () => {
  it("pide las actividades de la identificación", async () => {
    const consulta = hacerQueHaciendaResponda(200, RESPUESTA_DE_HACIENDA);

    await consultarActividades("100000042");

    expect(consulta).toHaveBeenCalledWith(
      "https://api.hacienda.go.cr/fe/ae?identificacion=100000042",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  // Con una actividad inactiva Hacienda rechazaría la factura, y la principal es
  // la que casi siempre corresponde: por eso va primero.
  it("devuelve solo las actividades activas, con la principal primero", async () => {
    hacerQueHaciendaResponda(200, RESPUESTA_DE_HACIENDA);

    expect(await consultarActividades("100000042")).toEqual({
      ok: true,
      nombre: "MARIANA SOLIS VARGAS",
      actividades: [
        {
          codigo: "6201.0",
          descripcion: "Actividades de programación informática",
          principal: true,
        },
        {
          codigo: "8549.0",
          descripcion: "Otros tipos de enseñanza n.c.p.",
          principal: false,
        },
      ],
    });
  });

  it.each([404, 400])(
    "con un %i dice que la identificación no está inscrita",
    async (estado) => {
      hacerQueHaciendaResponda(estado, { code: estado, status: "..." });

      expect(await consultarActividades("100000042")).toEqual({
        ok: false,
        motivo: "no-inscrita",
      });
    },
  );

  // La pantalla deja escribir la actividad a mano cuando la API no contesta, así
  // que ninguna falla de la API puede salir como una excepción.
  it("con un error del servidor de Hacienda dice que no hubo respuesta", async () => {
    hacerQueHaciendaResponda(503, "Service unavailable");

    expect(await consultarActividades("100000042")).toEqual({
      ok: false,
      motivo: "sin-respuesta",
    });
  });

  it("si la conexión falla o se agota el tiempo dice que no hubo respuesta", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      }),
    );

    expect(await consultarActividades("100000042")).toEqual({
      ok: false,
      motivo: "sin-respuesta",
    });
  });

  it("si la respuesta no trae la forma esperada dice que no hubo respuesta", async () => {
    hacerQueHaciendaResponda(200, { nombre: "SIN ACTIVIDADES" });

    expect(await consultarActividades("100000042")).toEqual({
      ok: false,
      motivo: "sin-respuesta",
    });
  });
});

/** Un código con la forma que devuelve `/fe/cabys`. */
const DESARROLLO_DE_SOFTWARE = {
  codigo: "8314300000000",
  descripcion: "Servicios de diseño y  desarrollo de software originales ",
  categorias: ["Servicios prestados a las empresas y servicios de producción"],
  impuesto: 13,
  uri: "https://api.hacienda.go.cr/fe/cabys?codigo=8314300000000",
  estado: "",
};

const ENCONTRADO = {
  ok: true,
  resultados: [
    {
      codigo: "8314300000000",
      descripcion: "Servicios de diseño y desarrollo de software originales",
    },
  ],
};

describe("búsqueda en el catálogo CAByS", () => {
  it("busca por las palabras de la descripción", async () => {
    const consulta = hacerQueHaciendaResponda(200, {
      total: 1,
      cantidad: 1,
      cabys: [DESARROLLO_DE_SOFTWARE],
    });

    expect(await buscarEnCabys("desarrollo de software")).toEqual(ENCONTRADO);
    expect(consulta).toHaveBeenCalledWith(
      "https://api.hacienda.go.cr/fe/cabys?q=desarrollo%20de%20software",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  // Por código, Hacienda devuelve la lista sin el objeto que la envuelve.
  it("con 13 dígitos busca por código", async () => {
    const consulta = hacerQueHaciendaResponda(200, [DESARROLLO_DE_SOFTWARE]);

    expect(await buscarEnCabys("8314300000000")).toEqual(ENCONTRADO);
    expect(consulta).toHaveBeenCalledWith(
      "https://api.hacienda.go.cr/fe/cabys?codigo=8314300000000",
      expect.anything(),
    );
  });

  it("sin resultados devuelve la lista vacía", async () => {
    hacerQueHaciendaResponda(200, { total: 0, cantidad: 0, cabys: [] });

    expect(await buscarEnCabys("zzqxwv")).toEqual({ ok: true, resultados: [] });
  });

  // La pantalla deja escribir el código a mano cuando la API no contesta, así que
  // ninguna falla de la API puede salir como una excepción. El 429 es el aviso de
  // que se pasó el límite de solicitudes.
  it.each([429, 500, 503])(
    "con un %i dice que Hacienda no respondió",
    async (estado) => {
      hacerQueHaciendaResponda(estado, { message: "..." });

      expect(await buscarEnCabys("desarrollo")).toEqual({
        ok: false,
        motivo: "sin-respuesta",
      });
    },
  );

  it("si la conexión falla o se agota el tiempo dice que Hacienda no respondió", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      }),
    );

    expect(await buscarEnCabys("desarrollo")).toEqual({
      ok: false,
      motivo: "sin-respuesta",
    });
  });

  it("si la respuesta no trae la forma esperada dice que Hacienda no respondió", async () => {
    hacerQueHaciendaResponda(200, [DESARROLLO_DE_SOFTWARE]);

    expect(await buscarEnCabys("desarrollo")).toEqual({
      ok: false,
      motivo: "sin-respuesta",
    });
  });
});

/** Una respuesta con la forma que devuelve `/indicadores/tc/dolar`. */
function tipoDeCambio(
  venta: unknown,
  compra: unknown,
  diaDeCompra = "2026-12-12",
) {
  return {
    venta: { fecha: "2026-12-12", valor: venta },
    compra: { fecha: diaDeCompra, valor: compra },
  };
}

describe("consulta del tipo de cambio", () => {
  // La venta es la que pide el Anexo: cruzarla con la compra daría un comprobante con
  // el tipo de cambio equivocado y ningún error.
  it("devuelve el día, la venta y la compra", async () => {
    const consulta = hacerQueHaciendaResponda(200, tipoDeCambio(445.67, 439.9));

    const resultado = await consultarTipoDeCambio();

    expect(consulta).toHaveBeenCalledWith(
      "https://api.hacienda.go.cr/indicadores/tc/dolar",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    if (!resultado.ok) {
      throw new Error(resultado.motivo);
    }
    expect(resultado.dia).toBe("2026-12-12");
    expect(aTexto(resultado.venta)).toBe("445.67000");
    expect(aTexto(resultado.compra)).toBe("439.90000");
  });

  // Ninguno de estos se puede guardar: la persona escribe el tipo de cambio a mano.
  it.each([
    ["una venta de cero", tipoDeCambio(0, 439.93)],
    ["una venta negativa", tipoDeCambio(-445.67, 439.93)],
    ["una compra de cero", tipoDeCambio(445.67, 0)],
    ["una venta con más de cinco decimales", tipoDeCambio(445.123456, 439.93)],
    ["una venta que no es un número", tipoDeCambio("445,67", 439.93)],
    ["una venta vacía", tipoDeCambio(null, 439.93)],
    ["la compra de otro día", tipoDeCambio(445.67, 439.93, "2026-12-11")],
    [
      "una fecha que no es un día",
      {
        venta: { fecha: "12/12/2026", valor: 445.67 },
        compra: { fecha: "12/12/2026", valor: 439.93 },
      },
    ],
    ["otra forma", { tipo: 445.67 }],
  ])("con %s dice que no hubo respuesta", async (_caso, cuerpo) => {
    hacerQueHaciendaResponda(200, cuerpo);

    expect(await consultarTipoDeCambio()).toEqual({
      ok: false,
      motivo: "sin-respuesta",
    });
  });

  it.each([429, 500, 503])(
    "con un %i dice que no hubo respuesta, aunque traiga un valor",
    async (estado) => {
      hacerQueHaciendaResponda(estado, tipoDeCambio(445.67, 439.93));

      expect(await consultarTipoDeCambio()).toEqual({
        ok: false,
        motivo: "sin-respuesta",
      });
    },
  );

  it("si la conexión falla o se agota el tiempo dice que no hubo respuesta", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      }),
    );

    expect(await consultarTipoDeCambio()).toEqual({
      ok: false,
      motivo: "sin-respuesta",
    });
  });
});

// Sin la línea, un bloqueo por exceso de solicitudes, una caída y un cambio en la
// respuesta se ven iguales. Se compara la línea entera: un campo de más podría llevar
// la identificación, el texto buscado o la dirección al registro.
describe.each([
  ["actividades", () => consultarActividades("100000042")],
  ["cabys", () => buscarEnCabys("desarrollo de software")],
  ["cabys", () => buscarEnCabys("8314300000000")],
  ["tipo-de-cambio", () => consultarTipoDeCambio()],
])("registro de una consulta de %s que falla", (tipo, consultar) => {
  const linea = (codigo: string) => ({
    nivel: "error",
    mensaje: "No se pudo consultar la API de Hacienda",
    tipo,
    codigo,
  });

  it("dice que no hubo respuesta si la conexión falla", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );

    await consultar();

    expect(lineasDelRegistro()).toEqual([linea("sin-respuesta")]);
  });

  // El tiempo máximo también corta la lectura del cuerpo: no es un cambio de formato.
  it("dice que no hubo respuesta si el cuerpo se corta", async () => {
    const cuerpo = new ReadableStream({
      start(control) {
        control.error(new DOMException("Timeout", "TimeoutError"));
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(cuerpo)),
    );

    await consultar();

    expect(lineasDelRegistro()).toEqual([linea("sin-respuesta")]);
  });

  it("dice el estado HTTP del error", async () => {
    hacerQueHaciendaResponda(429, { message: "..." });

    await consultar();

    expect(lineasDelRegistro()).toEqual([linea("http-429")]);
  });

  it.each([
    ["con otra forma", "{}"],
    ["que no es JSON", "<html></html>"],
  ])("dice que es el formato con una respuesta %s", async (_caso, cuerpo) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(cuerpo)),
    );

    await consultar();

    expect(lineasDelRegistro()).toEqual([linea("formato")]);
  });
});

describe("respuestas de Hacienda que no se registran", () => {
  // Son una identificación que Hacienda no tiene o no reconoce, no una falla.
  it.each([404, 400])("un %i de las actividades", async (estado) => {
    hacerQueHaciendaResponda(estado, { code: estado });

    await consultarActividades("100000042");

    expect(registro).not.toHaveBeenCalled();
  });

  it("una consulta que sale bien", async () => {
    hacerQueHaciendaResponda(200, RESPUESTA_DE_HACIENDA);

    await consultarActividades("100000042");

    expect(registro).not.toHaveBeenCalled();
  });
});

// El tipo de cambio se rechaza también después de validar la forma.
describe("registro de un tipo de cambio que no se puede usar", () => {
  it.each([
    ["dos fechas distintas", tipoDeCambio(445.67, 439.93, "2026-12-11")],
    ["un valor en cero", tipoDeCambio(0, 439.93)],
  ])("con %s dice que es el formato", async (_caso, cuerpo) => {
    hacerQueHaciendaResponda(200, cuerpo);

    await consultarTipoDeCambio();

    expect(lineasDelRegistro()).toEqual([
      expect.objectContaining({ tipo: "tipo-de-cambio", codigo: "formato" }),
    ]);
  });
});

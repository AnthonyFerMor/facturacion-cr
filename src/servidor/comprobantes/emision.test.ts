import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { desdeTexto, type Monto } from "@/dominio/montos";
import type { TipoDeCambio } from "@/dominio/tipo-de-cambio";

import type { Database } from "../supabase/tipos";
import { emitirBorrador, firmarEmitida, prepararEmision } from "./emision";
import type { BorradorGuardado, FacturaEmitida } from "./factura";

// Emitir gasta un número y no tiene vuelta atrás. Todo lo que frena una emisión tiene que
// frenarla antes de llamar a la base.

const dobles = vi.hoisted(() => ({
  leerFactura: vi.fn(),
  tipoDeCambioDelDia: vi.fn(),
  vigenciaDeLaLlave: vi.fn(),
  obtenerXmlFirmado: vi.fn(),
  crearClienteDeServicio: vi.fn(),
  rpc: vi.fn(),
}));

// Dobles de la base, de Hacienda y de la firma: las pruebas no tocan la red.
vi.mock("./factura", () => ({ leerFactura: dobles.leerFactura }));
vi.mock("./xml-firmado", () => ({
  obtenerXmlFirmado: dobles.obtenerXmlFirmado,
}));
vi.mock("../tipo-de-cambio/tipo-de-cambio", () => ({
  tipoDeCambioDelDia: dobles.tipoDeCambioDelDia,
}));
vi.mock("../credenciales/vigencia", () => ({
  vigenciaDeLaLlave: dobles.vigenciaDeLaLlave,
}));
vi.mock("../supabase/servicio", () => ({
  crearClienteDeServicio: dobles.crearClienteDeServicio,
}));

const SESION = {} as SupabaseClient<Database>;
const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const EMISOR = "aaaaaaaa-0000-4000-8000-000000000001";
const AHORA = new Date("2026-12-29T15:00:00-06:00");

function monto(texto: string): Monto {
  const lectura = desdeTexto(texto);
  if (!lectura.ok) throw new Error(lectura.motivo);
  return lectura.monto;
}

const BORRADOR: BorradorGuardado = {
  estado: "borrador",
  id: ID,
  emisor_id: EMISOR,
  emisor: {
    nombre: "Mariana Solís Vargas",
    tipo_identificacion: "01",
    numero_identificacion: "100000042",
    correo: "mariana@ejemplo.test",
    codigo_postal: "10101",
    otras_senas: "Dirección inventada",
    actividad_economica: "6201.0",
    sucursal: "001",
    terminal: "00001",
    ambiente: "simulado",
  },
  cliente: {
    id: "bbbbbbbb-0000-4000-8000-000000000001",
    nombre: "Northfield Ejemplo LLC",
    tipo_identificacion: "05",
    numero_identificacion: "US000000042",
    correo: "pagos@northfield-ejemplo.test",
    otras_senas: null,
  },
  // Como las devuelve la base. Los números no son seguidos: uno se borró por fuera de la app.
  lineas: [
    {
      numero: 1,
      codigo_cabys: "8314300000000",
      detalle: "Desarrollo de software",
      unidad_medida: "h",
      cantidad: "40.000",
      precio_unitario: "45.00000",
      codigo_tarifa: "10",
    },
    {
      numero: 3,
      codigo_cabys: "8313100000100",
      detalle: "Consultoría mensual en software",
      unidad_medida: "Sp",
      cantidad: "2.125",
      precio_unitario: "1234.56789",
      codigo_tarifa: "10",
    },
  ],
};

const CAMBIO: TipoDeCambio = {
  dia: "2026-12-29",
  venta: monto("445.67"),
  compra: monto("439.93"),
  fuente: "hacienda",
};

const con = (cambios: {
  emisor?: Partial<BorradorGuardado["emisor"]>;
  cliente?: Partial<BorradorGuardado["cliente"]>;
  linea?: Partial<BorradorGuardado["lineas"][number]>;
}): BorradorGuardado => ({
  ...BORRADOR,
  emisor: { ...BORRADOR.emisor, ...cambios.emisor },
  cliente: { ...BORRADOR.cliente, ...cambios.cliente },
  lineas: [{ ...BORRADOR.lineas[0], ...cambios.linea }, BORRADOR.lineas[1]],
});

const guardado = (factura: BorradorGuardado | FacturaEmitida | null) =>
  dobles.leerFactura.mockResolvedValue({ ok: true, factura });

/** La huella que mostró la vista previa de ese borrador. */
async function huellaDe(borrador = BORRADOR) {
  const preparacion = await prepararEmision(SESION, borrador, AHORA);
  if (!preparacion.ok) throw new Error(preparacion.falta);
  return preparacion.huella;
}

let registro: ReturnType<typeof vi.spyOn>;
const registrados = () =>
  registro.mock.calls.map(([linea]: unknown[]) => JSON.parse(String(linea)));

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: AHORA, toFake: ["Date"] });
  registro = vi.spyOn(console, "error").mockImplementation(() => {});
  dobles.tipoDeCambioDelDia.mockResolvedValue({
    ok: true,
    tipoDeCambio: CAMBIO,
  });
  dobles.vigenciaDeLaLlave.mockResolvedValue("vigente");
  dobles.crearClienteDeServicio.mockReturnValue({ rpc: dobles.rpc });
  dobles.rpc.mockResolvedValue({ error: null });
  dobles.obtenerXmlFirmado.mockResolvedValue({ ok: true, firmado: {} });
  guardado(BORRADOR);
});

afterEach(() => {
  vi.useRealTimers();
  registro.mockRestore();
});

describe("preparar una emisión", () => {
  it("calcula los montos de lo guardado y dice con qué tipo de cambio", async () => {
    const preparacion = await prepararEmision(SESION, BORRADOR, AHORA);

    expect(preparacion.ok).toBe(true);
    // 40 × 45 = 1800, y 2,125 × 1234,56789 = 2623,45677.
    expect(preparacion.montos?.resumen.totalComprobante).toBe(
      monto("4423.45677"),
    );
    expect(preparacion.tipoDeCambio).toEqual(CAMBIO);
    expect(dobles.tipoDeCambioDelDia).toHaveBeenCalledWith(SESION, AHORA);
  });

  it.each([
    ["el código postal", { emisor: { codigo_postal: null } }, "direccion"],
    ["la dirección exacta", { emisor: { otras_senas: null } }, "direccion"],
    // Un emisor guardado antes de que el formulario las rechazara.
    ["una sucursal en cero", { emisor: { sucursal: "000" } }, "emisor"],
    ["un cliente sin correo", { cliente: { correo: "" } }, "cliente"],
    [
      "un cliente local",
      {
        cliente: {
          tipo_identificacion: "01",
          numero_identificacion: "100000042",
        },
      },
      "cliente",
    ],
    [
      "un código CAByS de bien",
      { linea: { codigo_cabys: "4781400000000" } },
      "lineas",
    ],
    ["una cantidad en cero", { linea: { cantidad: "0.000" } }, "lineas"],
    [
      "un total que pasa del tope",
      { linea: { cantidad: "9999999999" } },
      "lineas",
    ],
  ])("con %s no se puede emitir", async (_caso, cambios, falta) => {
    expect(await prepararEmision(SESION, con(cambios), AHORA)).toMatchObject({
      ok: false,
      falta,
    });
  });

  it("un borrador sin líneas no se puede emitir", async () => {
    expect(
      await prepararEmision(SESION, { ...BORRADOR, lineas: [] }, AHORA),
    ).toMatchObject({ ok: false, falta: "lineas", montos: null });
  });

  // Con «sin-respuesta» la pantalla pide escribirlo. Si lo que falló es la base, puede
  // haber uno guardado y pedirlo a mano lo reemplazaría.
  it.each([
    ["sin-respuesta", "tipo-de-cambio"],
    ["error-de-lectura", "lectura"],
  ])("sin tipo de cambio por «%s», falta «%s»", async (motivo, falta) => {
    dobles.tipoDeCambioDelDia.mockResolvedValue({ ok: false, motivo });

    const preparacion = await prepararEmision(SESION, BORRADOR, AHORA);

    expect(preparacion).toMatchObject({ ok: false, falta, tipoDeCambio: null });
    // Los montos en dólares se muestran igual.
    expect(preparacion.montos).not.toBeNull();
  });
});

describe("emitir un borrador", () => {
  it("manda a la base los montos que calcula el servidor, con un solo reloj", async () => {
    expect(await emitirBorrador(SESION, ID, await huellaDe())).toEqual({
      ok: true,
    });

    expect(dobles.rpc).toHaveBeenCalledExactlyOnceWith("emitir_comprobante", {
      p_comprobante_id: ID,
      p_emisor_id: EMISOR,
      p_fecha_emision: AHORA.toISOString(),
      p_tipo_cambio: 445.67,
      p_codigo_seguridad: expect.stringMatching(/^\d{8}$/),
      p_lineas: [
        {
          numero: 1,
          monto_total: "1800.00000",
          sub_total: "1800.00000",
          tarifa: "0.00000",
          impuesto: "0.00000",
          monto_total_linea: "1800.00000",
        },
        {
          numero: 3,
          monto_total: "2623.45677",
          sub_total: "2623.45677",
          tarifa: "0.00000",
          impuesto: "0.00000",
          monto_total_linea: "2623.45677",
        },
      ],
      p_total_serv_exentos: 4423.45677,
      p_total_exento: 4423.45677,
      p_total_venta: 4423.45677,
      p_total_venta_neta: 4423.45677,
      p_total_impuesto: 0,
      p_total_comprobante: 4423.45677,
    });
    expect(dobles.tipoDeCambioDelDia).toHaveBeenLastCalledWith(SESION, AHORA);
    expect(dobles.vigenciaDeLaLlave).toHaveBeenCalledWith(
      { id: EMISOR, ambiente: "simulado" },
      AHORA,
    );
    // La firma es del trabajo `enviar`: acá haría esperar a la persona.
    expect(dobles.obtenerXmlFirmado).not.toHaveBeenCalled();
  });

  // El segundo clic, u otra pestaña con la vista previa abierta.
  it("si ya está emitida, no hace nada y no es un error", async () => {
    const huella = await huellaDe();
    guardado({ estado: "en_cola", id: ID } as FacturaEmitida);

    expect(await emitirBorrador(SESION, ID, huella)).toEqual({ ok: true });
    expect(dobles.rpc).not.toHaveBeenCalled();
    expect(dobles.obtenerXmlFirmado).not.toHaveBeenCalled();
  });

  // La persona aprobó lo que vio. Si otra cosa quedó guardada, no aprobó eso.
  it.each([
    ["el cliente", { cliente: { nombre: "Otro Ejemplo LLC" } }],
    ["el correo del cliente", { cliente: { correo: "otro@ejemplo.test" } }],
    ["un precio", { linea: { precio_unitario: "46.00000" } }],
    ["un detalle", { linea: { detalle: "Otro servicio" } }],
    ["la dirección del emisor", { emisor: { otras_senas: "Otra dirección" } }],
    ["el ambiente", { emisor: { ambiente: "pruebas" } }],
  ])(
    "si cambió %s después de la vista previa, no emite",
    async (_caso, cambios) => {
      const huella = await huellaDe();
      guardado(con(cambios));

      expect(await emitirBorrador(SESION, ID, huella)).toEqual({
        ok: false,
        motivo: "cambio",
      });
      expect(dobles.rpc).not.toHaveBeenCalled();
    },
  );

  it.each<[string, Partial<TipoDeCambio>]>([
    ["el tipo de cambio", { venta: monto("446.01") }],
    ["el día, pasada la medianoche", { dia: "2026-12-30" }],
    ["de dónde salió", { fuente: "manual" }],
  ])("si cambió %s, no emite", async (_caso, cambios) => {
    const huella = await huellaDe();
    dobles.tipoDeCambioDelDia.mockResolvedValue({
      ok: true,
      tipoDeCambio: { ...CAMBIO, ...cambios },
    });

    expect(await emitirBorrador(SESION, ID, huella)).toEqual({
      ok: false,
      motivo: "cambio",
    });
    expect(dobles.rpc).not.toHaveBeenCalled();
  });

  it("sin la dirección del emisor, no emite", async () => {
    const huella = await huellaDe();
    guardado(con({ emisor: { codigo_postal: null, otras_senas: null } }));

    expect(await emitirBorrador(SESION, ID, huella)).toEqual({
      ok: false,
      motivo: "direccion",
    });
    expect(dobles.rpc).not.toHaveBeenCalled();
  });

  // Emitida sin llave, la factura tendría número y no tendría XML.
  it.each(["sin-llave", "llave-vencida"])(
    "con «%s» no emite",
    async (llave) => {
      dobles.vigenciaDeLaLlave.mockResolvedValue(llave);

      expect(await emitirBorrador(SESION, ID, await huellaDe())).toEqual({
        ok: false,
        motivo: llave,
      });
      expect(dobles.rpc).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["no existe para quien la pide", { ok: true, factura: null }, "no-existe"],
    ["no se pudo leer", { ok: false }, "falla"],
  ])("si la factura %s, no emite", async (_caso, lectura, motivo) => {
    dobles.leerFactura.mockResolvedValue(lectura);

    expect(await emitirBorrador(SESION, ID, "huella")).toEqual({
      ok: false,
      motivo,
    });
    expect(dobles.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["P0002", "no-existe"],
    ["23514", "cambio"],
    ["08006", "falla"],
  ])(
    "si la base contesta %s, el motivo es «%s» y no firma",
    async (code, motivo) => {
      dobles.rpc.mockResolvedValue({
        error: { code, message: "Detalle interno" },
      });

      expect(await emitirBorrador(SESION, ID, await huellaDe())).toEqual({
        ok: false,
        motivo,
      });
      expect(dobles.obtenerXmlFirmado).not.toHaveBeenCalled();
      // La línea completa: sin el mensaje que devolvió la base.
      expect(registrados()).toEqual([
        {
          nivel: "error",
          mensaje: "No se pudo emitir el comprobante",
          codigo: code,
          comprobante: ID,
        },
      ]);
    },
  );

  it("si falta la llave de servicio, lo dice como una falla", async () => {
    dobles.crearClienteDeServicio.mockImplementation(() => {
      throw new Error("Falta la variable de entorno SUPABASE_SECRET_KEY.");
    });

    expect(await emitirBorrador(SESION, ID, await huellaDe())).toEqual({
      ok: false,
      motivo: "falla",
    });
    expect(registrados()).toHaveLength(1);
  });
});

// «Firmar ahora», para una factura emitida que el trabajo `enviar` no llegó a firmar.
describe("firmar una factura emitida", () => {
  it("la firma", async () => {
    expect(await firmarEmitida(ID)).toEqual({ ok: true });
    expect(dobles.obtenerXmlFirmado).toHaveBeenCalledExactlyOnceWith(ID);
    expect(registrados()).toEqual([]);
  });

  it.each([
    [
      "contesta que no",
      () => ({ ok: false, motivo: "llave-invalida" }),
      "llave-invalida",
    ],
    [
      "lanza un error",
      () => {
        throw new Error("Storage no contestó");
      },
      "falla",
    ],
  ])(
    "si la firma %s, dice por qué y lo registra",
    async (_caso, firma, codigo) => {
      dobles.obtenerXmlFirmado.mockImplementation(async () => firma());

      expect(await firmarEmitida(ID)).toEqual({ ok: false, motivo: codigo });
      expect(registrados()).toEqual([
        {
          nivel: "error",
          mensaje: "No se pudo firmar el comprobante",
          codigo,
          comprobante: ID,
        },
      ]);
    },
  );
});

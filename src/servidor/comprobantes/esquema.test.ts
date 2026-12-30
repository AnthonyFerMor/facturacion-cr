import { describe, expect, it } from "vitest";

import {
  revisarBorrador,
  valoresDelFormulario,
  type ValoresDeLaLinea,
  type ValoresDelBorrador,
} from "./esquema";

const CLIENTE = "bbbbbbbb-0000-4000-8000-000000000001";

const LINEA: ValoresDeLaLinea = {
  clave: "1",
  codigo_cabys: "8314300000000",
  detalle: "Desarrollo de software",
  unidad_medida: "h",
  cantidad: "40",
  precio_unitario: "45,50",
  codigo_tarifa: "10",
};

const borrador = (
  linea: Partial<ValoresDeLaLinea> = {},
): ValoresDelBorrador => ({
  cliente_id: CLIENTE,
  lineas: [{ ...LINEA, ...linea }],
});

const errorDe = (valores: ValoresDelBorrador) => {
  const revision = revisarBorrador(valores);
  return revision.ok ? null : revision.errores;
};

describe("revisión de un borrador", () => {
  it("acepta un borrador completo y deja los números en texto y con punto", () => {
    expect(revisarBorrador(borrador({ cantidad: "1,5" }))).toEqual({
      ok: true,
      borrador: {
        cliente_id: CLIENTE,
        lineas: [
          {
            codigo_cabys: "8314300000000",
            detalle: "Desarrollo de software",
            unidad_medida: "h",
            cantidad: "1.5",
            precio_unitario: "45.50",
            codigo_tarifa: "10",
          },
        ],
      },
    });
  });

  // Al emitir se revisa lo que hay en la base, que escribe todos los decimales.
  it("acepta los números como los devuelve la base", () => {
    expect(
      errorDe(borrador({ cantidad: "40.000", precio_unitario: "45.50000" })),
    ).toBeNull();
  });

  it("pide un cliente", () => {
    expect(errorDe({ ...borrador(), cliente_id: "" })).toEqual({
      cliente_id: "Elija un cliente",
    });
  });

  // Una línea nueva todavía no copió nada: son tres datos vacíos y un solo campo que
  // corregir.
  it("sin servicio, el error va una vez y en su lista", () => {
    expect(
      errorDe(borrador({ codigo_cabys: "", detalle: "", unidad_medida: "" })),
    ).toEqual({ "servicio-1": "Elija un servicio" });
  });

  // Con un código de bien, la factura de exportación pediría la partida arancelaria
  // (decisión 0013). El formulario no lo ofrece, pero la acción se puede llamar sin él.
  it.each([
    ["un código CAByS de bien", { codigo_cabys: "4781400000000" }],
    ["una unidad que no es de servicios", { unidad_medida: "Kg" }],
    ["un detalle de más de 200 caracteres", { detalle: "x".repeat(201) }],
  ])("rechaza %s", (_caso, cambio) => {
    expect(errorDe(borrador(cambio))).toEqual({
      "servicio-1": "Elija un servicio",
    });
  });

  it.each([
    ["", "Escriba la cantidad"],
    ["cuarenta", "Escriba la cantidad con números, como 40 o 1,5"],
    ["-1", "Escriba la cantidad con números, como 40 o 1,5"],
    ["1.000,5", "Escriba la cantidad con números, como 40 o 1,5"],
    ["1,2345", "La cantidad admite hasta 10 enteros y 3 decimales"],
    ["12345678901", "La cantidad admite hasta 10 enteros y 3 decimales"],
    ["0", "La cantidad tiene que ser mayor que cero"],
    ["0,000", "La cantidad tiene que ser mayor que cero"],
  ])("con la cantidad «%s» dice «%s»", (cantidad, mensaje) => {
    expect(errorDe(borrador({ cantidad }))).toEqual({ "cantidad-1": mensaje });
  });

  it.each([
    ["", "Escriba el precio"],
    ["0,00", "El precio tiene que ser mayor que cero"],
    ["45,123456", "El precio admite hasta 10 enteros y 5 decimales"],
  ])("con el precio «%s» dice «%s»", (precio_unitario, mensaje) => {
    expect(errorDe(borrador({ precio_unitario }))).toEqual({
      "precio_unitario-1": mensaje,
    });
  });

  // Con otra tarifa, el resumen daría por exento un monto que no lo es (decisión 0016).
  it("rechaza una tarifa que no está en la lista", () => {
    expect(errorDe(borrador({ codigo_tarifa: "08" }))).toEqual({
      codigo_tarifa: "Elija la tarifa",
    });
  });

  // El foco va al primer control con error: tiene que ser el de la línea que está mal.
  it("con dos líneas, el error lleva la clave de la suya", () => {
    expect(
      errorDe({
        cliente_id: CLIENTE,
        lineas: [
          LINEA,
          { ...LINEA, clave: "7", cantidad: "", precio_unitario: "x" },
        ],
      }),
    ).toEqual({
      "cantidad-7": "Escriba la cantidad",
      "precio_unitario-7":
        "Escriba el precio con números y sin separador de miles, como 45 o 45,50",
    });
  });

  it("pide al menos una línea y como mucho mil", () => {
    expect(errorDe({ cliente_id: CLIENTE, lineas: [] })).toEqual({
      lineas: "La factura necesita al menos una línea",
    });
    expect(
      errorDe({ cliente_id: CLIENTE, lineas: Array(1000).fill(LINEA) }),
    ).toBeNull();
    expect(
      errorDe({ cliente_id: CLIENTE, lineas: Array(1001).fill(LINEA) }),
    ).toEqual({ lineas: "La factura admite hasta 1000 líneas" });
  });

  // Sin esto, el borrador se guarda y después no hay cómo emitirlo.
  it("no deja pasar un total que la app no puede calcular", () => {
    expect(
      errorDe(borrador({ cantidad: "2", precio_unitario: "5000000000" })),
    ).toMatchObject({
      "precio_unitario-1":
        "El total de la línea tiene que ser menor que USD 10 000 000 000",
    });

    const mitad = { ...LINEA, cantidad: "1", precio_unitario: "5000000000" };
    expect(errorDe({ cliente_id: CLIENTE, lineas: [mitad, mitad] })).toEqual({
      lineas:
        "El total de la factura tiene que ser menor que USD 10 000 000 000",
    });
  });
});

describe("lectura del formulario", () => {
  function formulario(campos: [string, string][]) {
    const datos = new FormData();
    for (const [nombre, valor] of campos) {
      datos.append(nombre, valor);
    }
    return datos;
  }

  // La clave de una línea no dice su lugar: al quitar la 1 y agregar otra queda 3 y 4.
  it("lee las líneas en el orden en que llegan, cada una con la tarifa de la factura", () => {
    const valores = valoresDelFormulario(
      formulario([
        ["cliente_id", ` ${CLIENTE} `],
        ["codigo_tarifa", "10"],
        ["linea", "3"],
        ["codigo_cabys-3", "8314300000000"],
        ["detalle-3", "Desarrollo de software"],
        ["unidad_medida-3", "h"],
        ["cantidad-3", " 40 "],
        ["precio_unitario-3", "45,50"],
        ["linea", "2"],
        ["cantidad-2", "1"],
      ]),
    );

    expect(valores).toEqual({
      cliente_id: CLIENTE,
      lineas: [
        { ...LINEA, clave: "3" },
        {
          clave: "2",
          codigo_tarifa: "10",
          codigo_cabys: "",
          detalle: "",
          unidad_medida: "",
          cantidad: "1",
          precio_unitario: "",
        },
      ],
    });
  });

  it("un formulario vacío no tiene líneas", () => {
    expect(valoresDelFormulario(new FormData())).toEqual({
      cliente_id: "",
      lineas: [],
    });
  });
});

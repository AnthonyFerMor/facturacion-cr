import { describe, expect, it } from "vitest";

import {
  EMISOR_NUEVO,
  revisarEmisor,
  valoresDelFormulario,
  type ValoresDelEmisor,
} from "./esquema";

const VALIDO: ValoresDelEmisor = {
  tipo_identificacion: "01",
  numero_identificacion: "100000042",
  nombre: "Mariana Solís Vargas",
  correo: "mariana@ejemplo.test",
  codigo_postal: "11501",
  otras_senas: "Calle inventada, casa 42",
  actividad_economica: "6201.0",
  sucursal: "001",
  terminal: "00001",
  ambiente: "simulado",
};

// Estos datos van al XML de cada comprobante. Un dato que no cumple el XSD o el
// Anexo hace que Hacienda rechace la factura, así que no se guarda.
describe("revisión de los datos del emisor", () => {
  it("acepta un emisor completo y lo devuelve igual", () => {
    expect(revisarEmisor(VALIDO)).toEqual({ ok: true, emisor: VALIDO });
  });

  it("acepta el ambiente de pruebas de Hacienda", () => {
    const enPruebas = { ...VALIDO, ambiente: "pruebas" };

    expect(revisarEmisor(enPruebas)).toEqual({ ok: true, emisor: enPruebas });
  });

  it.each([
    ["nombre", "Ana", "el XSD pide 5 caracteres o más"],
    ["nombre", "x".repeat(101), "el XSD admite hasta 100"],
    ["correo", "mariana", "no es un correo"],
    ["correo", `${"a".repeat(150)}@ejemplo.test`, "el XSD admite hasta 160"],
    ["codigo_postal", "1150", "son 5 dígitos"],
    ["codigo_postal", "81501", "las provincias van del 1 al 7"],
    ["codigo_postal", "10001", "ningún cantón es el 00"],
    ["codigo_postal", "11500", "ningún distrito es el 00"],
    ["codigo_postal", "", "el XSD pide provincia, cantón y distrito"],
    ["otras_senas", "Casa", "el XSD pide 5 caracteres o más"],
    ["otras_senas", "x".repeat(251), "el XSD admite hasta 250"],
    ["actividad_economica", "6201", "el código tiene 6 caracteres"],
    ["actividad_economica", "6201.00", "el código tiene 6 caracteres"],
    ["actividad_economica", "62 1.0", "el código no lleva espacios"],
    ["sucursal", "1", "son 3 dígitos"],
    ["sucursal", "0A1", "son solo dígitos"],
    ["terminal", "0001", "son 5 dígitos"],
    ["sucursal", "000", "con ella no se arma el consecutivo"],
    ["terminal", "00000", "con ella no se arma el consecutivo"],
    ["tipo_identificacion", "05", "un emisor no es extranjero no domiciliado"],
    ["ambiente", "produccion", "la versión 1 no emite comprobantes reales"],
    ["ambiente", "", "el formulario no mandó el campo"],
  ])("marca el error en %s cuando vale «%s»: %s", (campo, valor) => {
    const revision = revisarEmisor({ ...VALIDO, [campo]: valor });

    expect(revision.ok).toBe(false);
    expect(revision.ok ? [] : Object.keys(revision.errores)).toEqual([campo]);
  });

  it("revisa el número con la regla del tipo elegido", () => {
    const fisicaComoJuridica = revisarEmisor({
      ...VALIDO,
      tipo_identificacion: "02",
    });

    expect(fisicaComoJuridica).toEqual({
      ok: false,
      errores: {
        numero_identificacion: "Revise el número: son 10 dígitos, sin guiones",
      },
    });
  });

  it("devuelve un error por cada campo que falla", () => {
    const revision = revisarEmisor({ ...VALIDO, nombre: "", sucursal: "" });

    expect(revision.ok ? [] : Object.keys(revision.errores).sort()).toEqual([
      "nombre",
      "sucursal",
    ]);
  });
});

// En el modo simulado nada llega a Hacienda: salir de ahí lo decide la persona.
it("un emisor nuevo empieza en el modo simulado", () => {
  expect(EMISOR_NUEVO.ambiente).toBe("simulado");
});

describe("lectura del formulario del emisor", () => {
  it("quita los espacios a los lados y deja vacío lo que no vino", () => {
    const datos = new FormData();
    datos.set("numero_identificacion", " 100000042 ");
    datos.set("nombre", "  Mariana Solís Vargas");

    expect(valoresDelFormulario(datos)).toEqual({
      tipo_identificacion: "",
      numero_identificacion: "100000042",
      nombre: "Mariana Solís Vargas",
      correo: "",
      codigo_postal: "",
      otras_senas: "",
      actividad_economica: "",
      sucursal: "",
      terminal: "",
      ambiente: "",
    });
  });
});

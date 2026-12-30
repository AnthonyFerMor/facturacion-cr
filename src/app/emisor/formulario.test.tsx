import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { ConsultaDeActividades } from "@/hacienda/api-publica";
import { EMISOR_NUEVO, type ValoresDelEmisor } from "@/servidor/emisor/esquema";

import {
  ActividadesDeHacienda,
  conElNombreDeHacienda,
  FormularioEmisor,
  ResultadoDeLaConsulta,
  type Respuesta,
} from "./formulario";

// Una respuesta de Hacienda vale solo para la identificación que la pidió. Hacienda
// puede tardar hasta 5 segundos: si en ese rato se corrige el número, la respuesta
// del anterior mostraría actividades y un nombre de otra persona, y elegir una
// actividad guardaría su código junto al número nuevo, que sale en cada factura.

// Las acciones corren en el servidor y estas pruebas no las llaman.
vi.mock("@/servidor/emisor/acciones", () => ({
  buscarActividades: vi.fn(),
  guardarEmisor: vi.fn(),
}));

const FISICA = "01";
const JURIDICA = "02";
const CONSULTADO = "100000042";
const CORREGIDO = "100000043";
const NOMBRE = "Mariana Solís Vargas";
const CODIGO = "6201.0";
const DESCRIPCION = "Actividades de programación informática";
const INSCRITA = `Inscrita en Hacienda como ${NOMBRE}.`;
const NO_INSCRITA = "Hacienda no tiene inscrita esa identificación.";
const SIN_RESPUESTA = "Hacienda no respondió.";

const CON_ACTIVIDADES: ConsultaDeActividades = {
  ok: true,
  nombre: NOMBRE,
  actividades: [{ codigo: CODIGO, descripcion: DESCRIPCION, principal: true }],
};

function respuestaDe(
  consulta: ConsultaDeActividades = CON_ACTIVIDADES,
): Respuesta {
  return { tipo: FISICA, numero: CONSULTADO, consulta };
}

function escrito(numero: string, tipo = FISICA, nombre = ""): ValoresDelEmisor {
  return {
    ...EMISOR_NUEVO,
    tipo_identificacion: tipo,
    numero_identificacion: numero,
    nombre,
  };
}

/** El mensaje de la consulta y las actividades, como salen en el formulario. */
function renderizar(respuesta: Respuesta | null, valores: ValoresDelEmisor) {
  return renderToStaticMarkup(
    <>
      <ResultadoDeLaConsulta respuesta={respuesta} valores={valores} />
      <ActividadesDeHacienda
        respuesta={respuesta}
        valores={valores}
        alElegir={() => {}}
      />
    </>,
  );
}

describe("consulta de actividades del emisor", () => {
  it.each([
    ["otro número", escrito(CORREGIDO)],
    ["otro tipo", escrito(CONSULTADO, JURIDICA)],
  ])(
    "una respuesta que llega después de escribir %s no muestra mensaje ni actividades",
    (_, valores) => {
      expect(renderizar(respuestaDe(), valores)).toBe("");
    },
  );

  it("con la respuesta de la identificación escrita, muestra el nombre y las actividades", () => {
    // El número se manda sin espacios a los lados: con ellos sigue siendo el mismo.
    const html = renderizar(respuestaDe(), escrito(` ${CONSULTADO} `));

    expect(html).toContain(INSCRITA);
    expect(html).toContain("Elija la actividad más abajo.");
    expect(html).toContain(CODIGO);
    expect(html).toContain(DESCRIPCION);
    expect(html).toContain("Principal");
  });

  it.each([
    ["no-inscrita", NO_INSCRITA],
    ["sin-respuesta", SIN_RESPUESTA],
  ] as const)(
    "si la respuesta de la identificación escrita es %s, lo dice y no muestra actividades",
    (motivo, mensaje) => {
      const html = renderizar(
        respuestaDe({ ok: false, motivo }),
        escrito(CONSULTADO),
      );

      expect(html).toContain(mensaje);
      expect(html).not.toContain("<button");
    },
  );
});

describe("nombre que devuelve Hacienda", () => {
  it("llena «Nombre» vacío si la respuesta es de la identificación escrita", () => {
    const valores = conElNombreDeHacienda(escrito(CONSULTADO), respuestaDe());

    expect(valores.nombre).toBe(NOMBRE);
  });

  it.each([
    ["otro número", escrito(CORREGIDO)],
    ["otro tipo", escrito(CONSULTADO, JURIDICA)],
  ])(
    "no llena «Nombre» si ya está escrito %s cuando llega la respuesta",
    (_, valores) => {
      expect(conElNombreDeHacienda(valores, respuestaDe())).toBe(valores);
    },
  );

  it("no reemplaza un nombre ya escrito", () => {
    const valores = escrito(CONSULTADO, FISICA, "Mariana Solís");

    expect(conElNombreDeHacienda(valores, respuestaDe())).toBe(valores);
  });
});

// Con «pruebas» guardado, abrir en el modo simulado haría que cualquier otro cambio
// devolviera el emisor a simulado sin que nadie lo pidiera.
describe("ambiente del emisor", () => {
  it.each([
    ["simulado", "Modo simulado"],
    ["pruebas", "Ambiente de pruebas de Hacienda"],
  ])("con «%s» guardado, abre con «%s» elegido", (ambiente, nombre) => {
    const html = renderToStaticMarkup(
      <FormularioEmisor inicial={{ ...EMISOR_NUEVO, ambiente }} />,
    );

    expect(html).toContain(
      `<option value="${ambiente}" selected="">${nombre}</option>`,
    );
  });

  it("no avisa de las credenciales mientras el ambiente no cambie", () => {
    const html = renderToStaticMarkup(
      <FormularioEmisor inicial={EMISOR_NUEVO} />,
    );

    expect(html).not.toContain("Cada ambiente lleva sus propias credenciales");
  });
});

// Sin dirección no se emite (decisión 0020), y un emisor guardado antes de esa regla no la
// tiene. Esta es la pantalla donde se completa.
describe("aviso de que falta la dirección", () => {
  const FALTA = "Falta la dirección";
  const GUARDADO: ValoresDelEmisor = {
    ...EMISOR_NUEVO,
    numero_identificacion: CONSULTADO,
    nombre: NOMBRE,
    codigo_postal: "11501",
    otras_senas: "Calle inventada, casa 42",
  };
  const abrir = (inicial: ValoresDelEmisor) =>
    renderToStaticMarkup(<FormularioEmisor inicial={inicial} />);

  it.each([
    ["el código postal", { codigo_postal: "" }],
    ["las otras señas", { otras_senas: "" }],
  ])("sale arriba si falta %s, con el botón que lleva a ella", (...caso) => {
    const [, cambio] = caso;
    const html = abrir({ ...GUARDADO, ...cambio });

    expect(html).toContain(FALTA);
    expect(html).toContain("sin ella no se puede emitir");
    expect(html).toContain(">Completar la dirección</button>");
    expect(html.indexOf(FALTA)).toBeLessThan(html.indexOf("Identificación"));
  });

  it("no sale con la dirección completa", () => {
    expect(abrir(GUARDADO)).not.toContain(FALTA);
  });

  it("no sale en un emisor nuevo, que tiene todo por llenar", () => {
    expect(abrir(EMISOR_NUEVO)).not.toContain(FALTA);
  });
});

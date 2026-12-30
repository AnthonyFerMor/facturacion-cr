import { describe, expect, it } from "vitest";

import { revisarServicio, SERVICIO_NUEVO } from "@/servidor/servicios/esquema";

import { avisoDelPrecio, precioConMoneda, precioParaEditar } from "./precio";

// Intl separa los miles con un espacio que no corta la línea.
const conEspacios = (texto: string) => texto.replace(/\s/g, " ");

describe("precio en la lista de servicios", () => {
  it("muestra el código de la moneda y dos decimales", () => {
    expect(conEspacios(precioConMoneda(1200, "USD"))).toBe("USD 1 200,00");
    expect(conEspacios(precioConMoneda(45.5, "CRC"))).toBe("CRC 45,50");
  });

  it("no esconde los decimales que pasan de dos", () => {
    expect(conEspacios(precioConMoneda(0.12345, "USD"))).toBe("USD 0,12345");
  });
});

describe("precio en el formulario de un servicio", () => {
  it("se escribe con coma decimal y sin separador de miles", () => {
    expect(precioParaEditar(1200)).toBe("1200,00");
    expect(precioParaEditar(45.125)).toBe("45,125");
  });

  // Lo que muestra el formulario al editar tiene que poder guardarse de nuevo
  // sin que cambie el precio.
  it.each([45.5, 0.00001, 9999999999.99999])(
    "%s vuelve igual después de pasar por el formulario",
    (precio) => {
      const revision = revisarServicio({
        ...SERVICIO_NUEVO,
        codigo_cabys: "8314300000000",
        descripcion_cabys: "Servicios de diseño y desarrollo de software",
        detalle: "Desarrollo de software",
        precio_unitario: precioParaEditar(precio),
      });

      expect(revision.ok && revision.servicio.precio_unitario).toBe(precio);
    },
  );
});

describe("aviso de un precio que se puede leer de dos maneras", () => {
  it("lo muestra con su moneda, como queda en la lista", () => {
    expect(conEspacios(avisoDelPrecio("1,200", "USD"))).toBe(
      "Se va a guardar como USD 1,20. Si quiso decir 1 200, escriba 1200.",
    );
    expect(conEspacios(avisoDelPrecio("45,125", "CRC"))).toBe(
      "Se va a guardar como CRC 45,125. Si quiso decir 45 125, escriba 45125.",
    );
  });

  // Lo que el formulario pone solo, al editar o al elegir un servicio, no puede abrir con
  // un aviso si no hay duda.
  it.each([1200, 45.5, 45, 1200.125])(
    "%s escrito por el formulario no avisa",
    (precio) => {
      expect(avisoDelPrecio(precioParaEditar(precio), "USD")).toBe("");
    },
  );
});

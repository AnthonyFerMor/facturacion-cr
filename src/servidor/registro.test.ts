import { afterEach, describe, expect, it, vi } from "vitest";

import {
  codigoDeLectura,
  ocultarSecretos,
  registrarError,
  registrarInfo,
} from "./registro";

afterEach(() => {
  vi.restoreAllMocks();
});

// Un secreto en un log queda en la plataforma y lo lee cualquiera con acceso al panel.
describe("datos que llegan a los logs", () => {
  it("muestra los campos que sirven para seguir una falla", () => {
    const datos = {
      codigo: "23505",
      comprobante: "c1",
      trabajo: "t1",
      tipo: "enviar",
      intento: 2,
    };

    expect(ocultarSecretos(datos)).toEqual(datos);
  });

  it.each(["usuario", "contrasena", "llave", "pin"])(
    "oculta la credencial «%s»",
    (campo) => {
      expect(ocultarSecretos({ [campo]: "valor-secreto" })).toEqual({
        [campo]: "[oculto]",
      });
    },
  );

  it("oculta un campo que nadie permitió", () => {
    expect(ocultarSecretos({ campoNuevo: "valor-secreto" })).toEqual({
      campoNuevo: "[oculto]",
    });
  });

  it.each([
    ["un objeto", { pin: "valor-secreto" }],
    ["una lista", ["valor-secreto"]],
    ["un error", new Error("valor-secreto")],
    ["un archivo", Buffer.from("valor-secreto")],
  ])("oculta %s aunque venga en un campo permitido", (_nombre, valor) => {
    expect(ocultarSecretos({ codigo: valor })).toEqual({ codigo: "[oculto]" });
  });
});

describe("registro de una falla", () => {
  it("escribe una línea de JSON sin los secretos", () => {
    const salida = vi.spyOn(console, "error").mockImplementation(() => {});

    registrarError("No se guardó", { codigo: "23505", pin: "valor-secreto" });

    expect(salida).toHaveBeenCalledOnce();
    const linea = String(salida.mock.calls[0][0]);
    expect(linea).not.toContain("\n");
    expect(JSON.parse(linea)).toEqual({
      nivel: "error",
      mensaje: "No se guardó",
      codigo: "23505",
      pin: "[oculto]",
    });
  });

  it("no deja que un dato cambie el nivel ni el mensaje", () => {
    const salida = vi.spyOn(console, "error").mockImplementation(() => {});

    registrarError("No se guardó", { nivel: "info", mensaje: "otro" });

    expect(JSON.parse(String(salida.mock.calls[0][0]))).toEqual({
      nivel: "error",
      mensaje: "No se guardó",
    });
  });
});

describe("registro de algo que salió bien", () => {
  // Va por la salida normal: el panel separa las fallas por la otra.
  it("escribe una línea de JSON con su nivel, también sin los secretos", () => {
    const salida = vi.spyOn(console, "info").mockImplementation(() => {});

    registrarInfo("Se envió", { trabajo: "t1", pin: "valor-secreto" });

    expect(salida).toHaveBeenCalledOnce();
    expect(JSON.parse(String(salida.mock.calls[0][0]))).toEqual({
      nivel: "info",
      mensaje: "Se envió",
      trabajo: "t1",
      pin: "[oculto]",
    });
  });
});

// Los errores son los que devuelve @supabase/supabase-js en cada caso.
describe("código de una lectura que falló", () => {
  it.each([
    ["el de Postgres, si viene", { code: "42501" }, 403, "42501"],
    [
      "«sin-respuesta», si la base no contesta",
      { code: "" },
      0,
      "sin-respuesta",
    ],
    ["el estado HTTP, si el error llegó sin cuerpo", {}, 403, "http-403"],
  ])("es %s", (_caso, error, estadoHttp, codigo) => {
    expect(codigoDeLectura(error, estadoHttp)).toBe(codigo);
  });
});

import { describe, expect, it } from "vitest";

import { revisarCredenciales, TAMANO_MAXIMO_DE_LA_LLAVE } from "./esquema";

function formulario(cambios: Record<string, string | File | null> = {}) {
  const valores: Record<string, string | File | null> = {
    usuario: "cpf-01-0000-0000@ejemplo.test",
    contrasena: "contraseña inventada",
    llave: new File([new Uint8Array(2500)], "prueba.p12"),
    pin: "4821",
    ...cambios,
  };
  const datos = new FormData();
  for (const [campo, valor] of Object.entries(valores)) {
    if (valor !== null) {
      datos.set(campo, valor);
    }
  }
  return datos;
}

function errores(datos: FormData) {
  const revision = revisarCredenciales(datos);
  return revision.ok ? {} : revision.errores;
}

// La misma revisión corre en el navegador y en el servidor: lo que deja pasar llega a
// la llave y al PIN, que solo se abren en el servidor.
describe("revisión de las credenciales", () => {
  it("acepta los cuatro datos", () => {
    expect(revisarCredenciales(formulario()).ok).toBe(true);
  });

  it("pide cada dato que falta", () => {
    const datos = formulario({
      usuario: "",
      contrasena: "",
      llave: null,
      pin: "",
    });

    expect(Object.keys(errores(datos)).sort()).toEqual([
      "contrasena",
      "llave",
      "pin",
      "usuario",
    ]);
  });

  it("toma un archivo vacío como si no se hubiera elegido", () => {
    // Así llega el campo de archivo cuando nadie eligió uno.
    const datos = formulario({ llave: new File([], "") });

    expect(errores(datos)).toEqual({
      llave: "Elija el archivo .p12 de la llave",
    });
  });

  it("rechaza una llave más grande que el máximo", () => {
    const grande = new File(
      [new Uint8Array(TAMANO_MAXIMO_DE_LA_LLAVE + 1)],
      "grande.p12",
    );

    expect(errores(formulario({ llave: grande })).llave).toMatch(/64 KB/);
  });

  it.each(["123", "12345", "abcd", "12 4"])("rechaza el PIN «%s»", (pin) => {
    expect(errores(formulario({ pin }))).toEqual({
      pin: "El PIN son 4 dígitos",
    });
  });

  it("no le quita los espacios a la contraseña", () => {
    const revision = revisarCredenciales(formulario({ contrasena: " clave " }));

    expect(revision.ok && revision.credenciales.contrasena).toBe(" clave ");
  });

  it("le quita los espacios al usuario y al PIN", () => {
    const revision = revisarCredenciales(
      formulario({ usuario: " usuario@ejemplo.test ", pin: " 4821 " }),
    );

    expect(revision.ok && revision.credenciales.usuario).toBe(
      "usuario@ejemplo.test",
    );
    expect(revision.ok && revision.credenciales.pin).toBe("4821");
  });
});

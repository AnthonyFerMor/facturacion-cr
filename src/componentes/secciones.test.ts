import { describe, expect, it } from "vitest";

import { seccionDe } from "./secciones";

// La sección marcada le dice a quien usa la app dónde está. Si una pantalla de alta
// o de edición no marcara su sección, la barra diría que no está en ninguna.
describe("seccionDe", () => {
  it("marca la sección de su propia lista", () => {
    expect(seccionDe("/facturas")).toBe("/facturas");
    expect(seccionDe("/clientes")).toBe("/clientes");
    expect(seccionDe("/servicios")).toBe("/servicios");
    expect(seccionDe("/emisor")).toBe("/emisor");
  });

  it("marca la sección también en el alta y en la edición", () => {
    expect(seccionDe("/facturas/nueva")).toBe("/facturas");
    expect(
      seccionDe("/facturas/3f1c2a9e-0d4b-4c8e-9a51-6b7d2e0f8c13/editar"),
    ).toBe("/facturas");
    expect(seccionDe("/clientes/nuevo")).toBe("/clientes");
    expect(seccionDe("/servicios/3f1c2a9e-0d4b-4c8e-9a51-6b7d2e0f8c13")).toBe(
      "/servicios",
    );
  });

  it("marca Emisor en las credenciales de Hacienda, que son del emisor", () => {
    expect(seccionDe("/credenciales")).toBe("/emisor");
    expect(seccionDe("/credenciales-viejas")).toBeUndefined();
  });

  it("deja el inicio solo para la raíz", () => {
    expect(seccionDe("/")).toBe("/");
    expect(seccionDe("/emisor")).not.toBe("/");
  });

  // Un prefijo de texto no alcanza: /clientes-viejos no es una pantalla de Clientes.
  it("no confunde una ruta que solo empieza con el mismo texto", () => {
    expect(seccionDe("/clientes-viejos")).toBeUndefined();
  });

  it("no marca nada fuera de las secciones", () => {
    expect(seccionDe("/entrar")).toBeUndefined();
  });
});

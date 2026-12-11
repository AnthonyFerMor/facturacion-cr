import { redirect } from "next/navigation";
import { describe, expect, it } from "vitest";

import { sinRespuesta } from "./sin-respuesta";

// Un error que sale de la consulta llega al límite de error y borra lo escrito en
// el formulario. La redirección de Next.js es la excepción: si se queda acá, a quien
// perdió la sesión se le dice que Hacienda no respondió, y no es lo que pasó.

/** El error con el que Next.js avisa de una redirección. */
function errorDeRedireccion(): unknown {
  try {
    redirect("/entrar");
  } catch (error) {
    return error;
  }
}

describe("consulta a Hacienda que se rechaza", () => {
  it("si se cortó la conexión, vale como una consulta sin respuesta", async () => {
    const consulta = Promise.reject(new TypeError("Failed to fetch"));

    await expect(consulta.catch(sinRespuesta)).resolves.toEqual({
      ok: false,
      motivo: "sin-respuesta",
    });
  });

  it("si la sesión venció, deja pasar la redirección", async () => {
    const redireccion = errorDeRedireccion();

    await expect(Promise.reject(redireccion).catch(sinRespuesta)).rejects.toBe(
      redireccion,
    );
  });
});

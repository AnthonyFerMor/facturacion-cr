import { z } from "zod";

import { erroresPorCampo } from "../formulario";

export type CampoDeCredenciales = "usuario" | "contrasena" | "llave" | "pin";
export type ErroresDeCredenciales = Partial<
  Record<CampoDeCredenciales, string>
>;

/**
 * El tamaño máximo de la llave. Una llave RSA con su certificado pesa pocos KB (la
 * de prueba, unos 2,5 KB). El límite queda debajo del 1 MB que Next.js acepta en el
 * cuerpo de una acción del servidor, así que un archivo de más recibe este mensaje
 * y no un error de Next.js.
 */
export const TAMANO_MAXIMO_DE_LA_LLAVE = 64 * 1024;

const MENSAJE_SIN_LLAVE = "Elija el archivo .p12 de la llave";

// El PIN de las llaves de pruebas de Hacienda tiene cuatro dígitos.
const esquemaCredenciales = z.object({
  usuario: z.string().trim().min(1, "Escriba el usuario que le dio Hacienda"),
  // La contraseña va tal cual: un espacio al principio o al final es parte de ella.
  contrasena: z.string().min(1, "Escriba la contraseña"),
  llave: z
    .file(MENSAJE_SIN_LLAVE)
    .min(1, MENSAJE_SIN_LLAVE)
    .max(
      TAMANO_MAXIMO_DE_LA_LLAVE,
      "El archivo pesa más de 64 KB: revise que sea la llave .p12",
    ),
  pin: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "El PIN son 4 dígitos"),
});

export type Credenciales = z.infer<typeof esquemaCredenciales>;

export type RevisionDeCredenciales =
  | { ok: true; credenciales: Credenciales }
  | { ok: false; errores: ErroresDeCredenciales };

/**
 * Revisa lo que llegó del formulario. La usan el formulario, antes de enviar, y la
 * acción del servidor, antes de abrir la llave: las dos pasan por el mismo esquema.
 */
export function revisarCredenciales(datos: FormData): RevisionDeCredenciales {
  const resultado = esquemaCredenciales.safeParse({
    usuario: datos.get("usuario") ?? "",
    contrasena: datos.get("contrasena") ?? "",
    llave: datos.get("llave"),
    pin: datos.get("pin") ?? "",
  });
  return resultado.success
    ? { ok: true, credenciales: resultado.data }
    : { ok: false, errores: erroresPorCampo(resultado.error) };
}

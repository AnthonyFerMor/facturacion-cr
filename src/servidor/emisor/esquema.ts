import { z } from "zod";

import { esAmbiente } from "@/dominio/ambientes";
import {
  numeroDeIdentificacionValido,
  tipoDeIdentificacion,
} from "@/dominio/identificacion";

import { erroresPorCampo, valoresDe } from "../formulario";

/** Los campos del formulario del emisor, con el nombre de su columna. */
export const CAMPOS_DEL_EMISOR = [
  "tipo_identificacion",
  "numero_identificacion",
  "nombre",
  "correo",
  "codigo_postal",
  "otras_senas",
  "actividad_economica",
  "sucursal",
  "terminal",
  "ambiente",
] as const;

export type CampoDelEmisor = (typeof CAMPOS_DEL_EMISOR)[number];
export type ValoresDelEmisor = Record<CampoDelEmisor, string>;
export type ErroresDelEmisor = Partial<Record<CampoDelEmisor, string>>;

/**
 * Un emisor sin datos: la sucursal y la terminal de quien no tiene sucursales, y el
 * modo simulado, que no envía nada a Hacienda.
 */
export const EMISOR_NUEVO: ValoresDelEmisor = {
  tipo_identificacion: "01",
  numero_identificacion: "",
  nombre: "",
  correo: "",
  codigo_postal: "",
  otras_senas: "",
  actividad_economica: "",
  sucursal: "001",
  terminal: "00001",
  ambiente: "simulado",
};

/**
 * Le falta la dirección, que se agregó después que los demás datos. Sin ella una factura no
 * se emite (decisión 0020).
 */
export function sinDireccion(emisor: {
  codigo_postal: string | null;
  otras_senas: string | null;
}): boolean {
  return !emisor.codigo_postal || !emisor.otras_senas;
}

// Los largos salen del XSD de la versión 4.4: Nombre de 5 a 100 caracteres,
// CorreoElectronico hasta 160, OtrasSenas de 5 a 250 y CodigoActividadEmisor de 6. La
// sucursal y la terminal son los primeros 3 y 5 dígitos del consecutivo.
const esquemaEmisor = z
  .object({
    tipo_identificacion: z.string(),
    numero_identificacion: z.string(),
    nombre: z
      .string()
      .min(5, "Escriba el nombre completo, de 5 caracteres o más")
      .max(100, "El nombre admite hasta 100 caracteres"),
    correo: z
      .email("Escriba un correo válido, como nombre@ejemplo.com")
      .max(160, "El correo admite hasta 160 caracteres"),
    // Trae los tres códigos que pide el XML: provincia, cantón y distrito (decisión 0020).
    codigo_postal: z
      .string()
      .regex(
        /^[1-7](?!00)\d{2}(?!00)\d{2}$/,
        "El código postal son 5 dígitos, como 10101",
      ),
    otras_senas: z
      .string()
      .min(5, "Escriba la dirección, de 5 caracteres o más")
      .max(250, "La dirección admite hasta 250 caracteres"),
    actividad_economica: z
      .string()
      .regex(
        /^\S{6}$/,
        "El código de actividad tiene 6 caracteres, como 6201.0",
      ),
    // Con una de las dos en cero no se puede armar el consecutivo (`dominio/clave.ts`).
    sucursal: z
      .string()
      .regex(/^(?!000)\d{3}$/, "La sucursal son 3 dígitos, desde 001"),
    terminal: z
      .string()
      .regex(/^(?!00000)\d{5}$/, "La terminal son 5 dígitos, desde 00001"),
    ambiente: z.string().refine(esAmbiente, "Elija un ambiente de la lista"),
  })
  .superRefine((emisor, contexto) => {
    const tipo = tipoDeIdentificacion(emisor.tipo_identificacion);
    if (!tipo) {
      contexto.addIssue({
        code: "custom",
        path: ["tipo_identificacion"],
        message: "Elija el tipo de identificación",
      });
      return;
    }
    const error = errorDelNumero(tipo.codigo, emisor.numero_identificacion);
    if (error) {
      contexto.addIssue({
        code: "custom",
        path: ["numero_identificacion"],
        message: error,
      });
    }
  });

/** El error del número de identificación para su tipo, o `undefined` si cumple. */
export function errorDelNumero(
  codigoDeTipo: string,
  numero: string,
): string | undefined {
  if (numeroDeIdentificacionValido(codigoDeTipo, numero)) {
    return undefined;
  }
  return `Revise el número: son ${tipoDeIdentificacion(codigoDeTipo)?.formato}`;
}

export type Emisor = z.infer<typeof esquemaEmisor>;

export type RevisionDelEmisor =
  { ok: true; emisor: Emisor } | { ok: false; errores: ErroresDelEmisor };

/**
 * Revisa los datos del emisor. La usan el formulario, antes de enviar, y la
 * acción del servidor, antes de guardar: las dos pasan por el mismo esquema.
 */
export function revisarEmisor(valores: ValoresDelEmisor): RevisionDelEmisor {
  const resultado = esquemaEmisor.safeParse(valores);
  return resultado.success
    ? { ok: true, emisor: resultado.data }
    : { ok: false, errores: erroresPorCampo(resultado.error) };
}

/** Lee del formulario los campos del emisor, sin espacios a los lados. */
export function valoresDelFormulario(datos: FormData): ValoresDelEmisor {
  return valoresDe(datos, CAMPOS_DEL_EMISOR);
}

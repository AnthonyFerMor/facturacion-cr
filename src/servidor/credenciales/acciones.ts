"use server";

import { esAmbiente } from "@/dominio/ambientes";
import { revisarLlave, type MotivoDeLlaveInvalida } from "@/hacienda/llave";
import type { ResultadoDeConexion } from "@/hacienda/pasarela";
import { crearPasarelaSdk } from "@/hacienda/pasarela-sdk";

import { registrarError } from "../registro";
import { clienteConSesion } from "../supabase/cliente";
import { abrirUsuario, guardarCifradas } from "./cifradas";
import { revisarCredenciales, type ErroresDeCredenciales } from "./esquema";

export type EstadoDeCredenciales = {
  /** Se guardaron cifradas. Lleva el vencimiento del certificado, en ISO 8601. */
  guardada?: { venceEn: string };
  /** Errores que van junto a su campo. */
  errores?: ErroresDeCredenciales;
  /** Un error que no es de ningún campo. */
  error?: string;
};

// Ningún mensaje repite lo que dijo el lector de la llave: puede traer detalles internos.
const ERRORES_DE_LA_LLAVE: Record<
  MotivoDeLlaveInvalida,
  ErroresDeCredenciales
> = {
  pin: { pin: "El PIN no abre esta llave. Revise el PIN o el archivo" },
  "no-es-llave": {
    llave: "El archivo no es una llave .p12 que se pueda leer",
  },
  "llave-corta": {
    llave: "La llave tiene menos de 2048 bits y no sirve para firmar",
  },
  "fuera-de-vigencia": {
    llave: "El certificado de la llave está vencido o todavía no rige",
  },
};

const NO_SE_GUARDARON = {
  error: "No se pudieron guardar las credenciales. Intente de nuevo.",
};

/**
 * Revisa las credenciales de Hacienda del emisor del usuario y las guarda cifradas.
 * La llave y el PIN se abren solo acá y no vuelven al navegador.
 */
export async function guardarCredenciales(
  _anterior: EstadoDeCredenciales,
  datos: FormData,
): Promise<EstadoDeCredenciales> {
  // La sesión va primero: sin ella nadie llega a abrir un archivo en el servidor.
  const { supabase } = await clienteConSesion();

  const revision = revisarCredenciales(datos);
  if (!revision.ok) {
    return { errores: revision.errores };
  }

  // Esta lectura es la comprobación de que el emisor es del usuario: el emisor sale
  // de la sesión, nunca del formulario, y RLS solo deja ver el propio.
  const { data: emisor, error } = await supabase
    .from("emisores")
    .select("id, ambiente")
    .maybeSingle();
  if (error) {
    registrarError("No se pudo leer el emisor", { codigo: error.code });
    return NO_SE_GUARDARON;
  }
  if (!emisor) {
    return {
      error: "Antes de cargar las credenciales, complete los datos del emisor.",
    };
  }
  if (!esAmbiente(emisor.ambiente)) {
    registrarError("El emisor tiene un ambiente desconocido");
    return NO_SE_GUARDARON;
  }
  // Si el ambiente cambió con la pantalla abierta, guardar reemplazaría las
  // credenciales de un ambiente que la persona no está viendo.
  if (datos.get("ambiente") !== emisor.ambiente) {
    return {
      error:
        "El ambiente del emisor cambió desde que abrió esta pantalla. Recárguela y vuelva a cargar las credenciales.",
    };
  }

  const { usuario, contrasena, llave, pin } = revision.credenciales;
  const archivo = Buffer.from(await llave.arrayBuffer());
  const resultado = await revisarLlave(archivo, pin);
  if (!resultado.ok) {
    return { errores: ERRORES_DE_LA_LLAVE[resultado.motivo] };
  }

  try {
    const guardado = await guardarCifradas(
      { id: emisor.id, ambiente: emisor.ambiente },
      {
        usuario,
        contrasena,
        llave: archivo,
        pin,
        certificadoVenceEn: resultado.venceEn,
      },
    );
    if (!guardado.ok) {
      registrarError("No se pudieron guardar las credenciales", {
        codigo: guardado.codigo,
      });
      return NO_SE_GUARDARON;
    }
  } catch {
    // Lanza solo si falta configuración del servidor: la llave maestra o la llave de
    // servicio. El registro guarda un texto fijo y no el mensaje del error.
    registrarError("No se pudieron cifrar ni guardar las credenciales", {
      codigo: "configuracion",
    });
    return NO_SE_GUARDARON;
  }
  return { guardada: { venceEn: resultado.venceEn.toISOString() } };
}

export type EstadoDeLaConexion = {
  respuesta?: { tono: "ok" | "mal" | "espera" | "neutro"; texto: string };
};

const NO_SE_PROBO: EstadoDeLaConexion = {
  respuesta: {
    tono: "mal",
    texto: "No se pudo probar la conexión. Intente de nuevo en un momento.",
  },
};

const LO_QUE_CONTESTO: Record<
  "aceptadas" | Extract<ResultadoDeConexion, { ok: false }>["motivo"],
  EstadoDeLaConexion
> = {
  aceptadas: {
    respuesta: {
      tono: "ok",
      texto: "Hacienda aceptó el usuario y la contraseña.",
    },
  },
  "credenciales-rechazadas": {
    respuesta: {
      tono: "mal",
      texto: "Hacienda rechazó el usuario o la contraseña. Cárguelos de nuevo.",
    },
  },
  "sin-respuesta": {
    respuesta: {
      tono: "espera",
      texto: "Hacienda no respondió. Intente de nuevo en un momento.",
    },
  },
};

/**
 * Comprueba que Hacienda acepte el usuario y la contraseña guardados para el ambiente del
 * emisor. No envía ningún comprobante. En el modo simulado no hay a quién preguntarle.
 */
export async function probarConexion(): Promise<EstadoDeLaConexion> {
  const { supabase } = await clienteConSesion();
  // Igual que al guardar: el emisor sale de la sesión y RLS solo deja ver el propio.
  const { data: emisor, error } = await supabase
    .from("emisores")
    .select("id, ambiente")
    .maybeSingle();
  if (error || !emisor || !esAmbiente(emisor.ambiente)) {
    registrarError("No se pudo leer el emisor", { codigo: error?.code });
    return NO_SE_PROBO;
  }
  if (emisor.ambiente === "simulado") {
    return {
      respuesta: {
        tono: "neutro",
        texto:
          "En el modo simulado no hay conexión con Hacienda y el usuario y la contraseña no se comprueban. Para probarlos, elija el ambiente de pruebas en los datos del emisor.",
      },
    };
  }
  try {
    const credenciales = await abrirUsuario({
      id: emisor.id,
      ambiente: emisor.ambiente,
    });
    if (!credenciales) {
      return {
        respuesta: {
          tono: "espera",
          texto: "Todavía no cargó las credenciales de este ambiente.",
        },
      };
    }
    const resultado = await crearPasarelaSdk(credenciales).probarConexion();
    return LO_QUE_CONTESTO[resultado.ok ? "aceptadas" : resultado.motivo];
  } catch {
    registrarError("No se pudo probar la conexión", {
      codigo: "configuracion",
    });
    return NO_SE_PROBO;
  }
}

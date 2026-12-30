// Guarda las credenciales de Hacienda de un emisor, cifradas, y las abre para firmar y
// enviar (decisión 0005). La tabla no tiene permisos ni políticas para usuarios: se
// escribe y se lee con la llave de servicio, que salta RLS.

import type { Ambiente } from "@/dominio/ambientes";
import type { LlaveAbierta } from "@/hacienda/firma";
import type { CredencialesDeHacienda } from "@/hacienda/pasarela-sdk";

import { type Contexto, cifrar, descifrar } from "../cifrado";
import { crearClienteDeServicio } from "../supabase/servicio";

/** Un emisor leído con la sesión de su dueño: RLS solo devuelve el propio. */
export type EmisorPropio = { id: string; ambiente: Ambiente };

export type CredencialesAbiertas = {
  usuario: string;
  contrasena: string;
  /** El archivo .p12 completo. */
  llave: Buffer;
  pin: string;
  certificadoVenceEn: Date;
};

export type Guardado = { ok: true } | { ok: false; codigo: string };

/**
 * Cifra los cuatro datos, cada uno ligado a su emisor, su ambiente y su campo, y los
 * guarda en la fila de ese emisor y ese ambiente; si ya había credenciales, las
 * reemplaza. Esta función no comprueba de quién es el emisor: tiene que venir de una
 * lectura hecha con la sesión del usuario. Si la llave maestra no está configurada,
 * lanza el error de `cifrar`.
 */
export async function guardarCifradas(
  emisor: EmisorPropio,
  credenciales: CredencialesAbiertas,
): Promise<Guardado> {
  const cifrado = (valor: Buffer, campo: Contexto["campo"]) =>
    cifrar(valor, { emisor: emisor.id, ambiente: emisor.ambiente, campo });

  const { error } = await crearClienteDeServicio()
    .from("credenciales_hacienda")
    .upsert(
      {
        emisor_id: emisor.id,
        ambiente: emisor.ambiente,
        usuario: cifrado(Buffer.from(credenciales.usuario, "utf8"), "usuario"),
        contrasena: cifrado(
          Buffer.from(credenciales.contrasena, "utf8"),
          "contrasena",
        ),
        llave: cifrado(credenciales.llave, "llave"),
        pin: cifrado(Buffer.from(credenciales.pin, "utf8"), "pin"),
        certificado_vence_en: credenciales.certificadoVenceEn.toISOString(),
      },
      { onConflict: "emisor_id,ambiente" },
    );
  return error ? { ok: false, codigo: error.code } : { ok: true };
}

/**
 * Lee las credenciales de un emisor en un ambiente y devuelve con qué descifrar cada una,
 * o `null` si no las cargó. No comprueba de quién es el emisor: eso ya lo hizo quien pide
 * firmar o enviar. Una falla de la base o del descifrado se lanza, sin ningún dato en el
 * mensaje.
 */
async function leerCifradas(emisor: EmisorPropio) {
  const { data, error } = await crearClienteDeServicio()
    .from("credenciales_hacienda")
    .select("usuario, contrasena, llave, pin")
    .eq("emisor_id", emisor.id)
    .eq("ambiente", emisor.ambiente)
    .maybeSingle();
  if (error) {
    throw new Error(
      `No se pudieron leer las credenciales del emisor: ${error.code}`,
    );
  }
  if (!data) {
    return null;
  }
  return (campo: Contexto["campo"]): Buffer => {
    const resultado = descifrar(data[campo], {
      emisor: emisor.id,
      ambiente: emisor.ambiente,
      campo,
    });
    if (!resultado.ok) {
      throw new Error(`No se pudo descifrar ${campo}: ${resultado.motivo}`);
    }
    return resultado.valor;
  };
}

/** La llave y el PIN de un emisor, descifrados en memoria, o `null` si no los cargó. */
export async function abrirLlave(
  emisor: EmisorPropio,
): Promise<LlaveAbierta | null> {
  const abierto = await leerCifradas(emisor);
  return (
    abierto && {
      llave: abierto("llave"),
      pin: abierto("pin").toString("utf8"),
    }
  );
}

/** El usuario y la contraseña de un emisor, o `null` si no los cargó. */
export async function abrirUsuario(
  emisor: EmisorPropio,
): Promise<CredencialesDeHacienda | null> {
  const abierto = await leerCifradas(emisor);
  return (
    abierto && {
      usuario: abierto("usuario").toString("utf8"),
      contrasena: abierto("contrasena").toString("utf8"),
    }
  );
}

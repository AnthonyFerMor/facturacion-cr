// Guarda las credenciales de Hacienda de un emisor, cifradas (decisión 0005). La
// tabla no tiene permisos ni políticas para usuarios: se escribe con la llave de
// servicio, que salta RLS.

import { type Contexto, cifrar } from "../cifrado";
import { crearClienteDeServicio } from "../supabase/servicio";

export type Ambiente = Contexto["ambiente"];

const AMBIENTES: readonly string[] = [
  "simulado",
  "pruebas",
] satisfies Ambiente[];

/** La columna `ambiente` es texto: la base la limita con un check, el tipo no. */
export function esAmbiente(valor: string): valor is Ambiente {
  return AMBIENTES.includes(valor);
}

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

import {
  type AuthError,
  isAuthRetryableFetchError,
} from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";

import { registrarError } from "@/servidor/registro";
import { crearClienteSupabase } from "@/servidor/supabase/cliente";

const DEMASIADOS_PEDIDOS = 429;

/**
 * Supabase Auth no llegó a comprobar el enlace: no contestó, falló o frenó el pedido
 * por límite. El enlace puede seguir sirviendo.
 */
function quedoSinComprobar(error: AuthError): boolean {
  return (
    isAuthRetryableFetchError(error) || error.status === DEMASIADOS_PEDIDOS
  );
}

/** Canjea el token del enlace del correo por una sesión. */
export async function GET(solicitud: NextRequest) {
  const token = solicitud.nextUrl.searchParams.get("token_hash");
  const tipo = solicitud.nextUrl.searchParams.get("type");

  if (token && tipo === "email") {
    const supabase = await crearClienteSupabase();
    const { error } = await supabase.auth.verifyOtp({
      type: "email",
      token_hash: token,
    });
    if (!error) {
      return NextResponse.redirect(new URL("/", solicitud.url));
    }
    if (quedoSinComprobar(error)) {
      registrarError("No se pudo comprobar el enlace de entrada", {
        codigo: error.code || error.name,
      });
      return NextResponse.redirect(
        new URL("/entrar?error=sin-comprobar", solicitud.url),
      );
    }
  }

  return NextResponse.redirect(new URL("/entrar?error=enlace", solicitud.url));
}

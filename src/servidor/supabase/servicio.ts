import { createClient } from "@supabase/supabase-js";

import { llaveDeServicio, SUPABASE_URL } from "../entorno";
import type { Database } from "./tipos";

/**
 * Cliente de Supabase con la llave de servicio. No lleva sesión y salta las políticas
 * RLS: es para el trabajo del servidor que no actúa en nombre de un usuario, como
 * el procesador de trabajos. Nunca se usa para atender lo que pide una pantalla.
 */
export function crearClienteDeServicio() {
  return createClient<Database>(SUPABASE_URL, llaveDeServicio(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
